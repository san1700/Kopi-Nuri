import prisma from "@/lib/prisma";
import { recordAuditLog } from "@/lib/audit";

export interface ExecuteAdjustParams {
  memberId: string;
  points: number;
  reason: string;
  actorId: string;
  actorBranchId?: string | null;
}

/**
 * Logika Inti Koreksi Poin (ADJUST) oleh GM atau SM
 * 1. Alasan wajib (minimal 3 karakter)
 * 2. Tidak boleh 0
 * 3. SM hanya boleh mengoreksi member outletnya sendiri
 * 4. Jika pengurangan, pastikan saldo tidak menjadi negatif
 * 5. Catat ke PointLedger tipe ADJUST dan AuditLog dalam 1 transaksi
 */
export async function executeAdjustPoints(params: ExecuteAdjustParams) {
  const { memberId, points, reason, actorId, actorBranchId } = params;

  if (points === 0) {
    throw new Error("Nilai penyesuaian poin tidak boleh 0");
  }

  const cleanReason = reason.trim();
  if (!cleanReason || cleanReason.length < 3) {
    throw new Error("Alasan koreksi wajib diisi (minimal 3 karakter)");
  }

  return await prisma.$transaction(async (tx) => {
    // Kunci baris member untuk mencegah race condition saldo negatif
    await tx.$executeRaw`SELECT id FROM "Member" WHERE id = ${memberId} FOR UPDATE`;

    const [actor, member] = await Promise.all([
      tx.user.findUnique({
        where: { id: actorId },
        select: {
          id: true,
          role: true,
          isActive: true,
          brandId: true,
          branchId: true,
        },
      }),
      tx.member.findUnique({
        where: { id: memberId },
        select: {
          id: true,
          name: true,
          code: true,
          brandId: true,
          branchId: true,
          isActive: true,
        },
      }),
    ]);

    if (!actor || !actor.isActive || actor.role !== "SM") {
      throw new Error(
        "Akses ditolak: koreksi poin hanya diperbolehkan untuk Store Manager (SM) outlet yang aktif"
      );
    }

    if (!actor.branchId) {
      throw new Error("Akses ditolak: akun SM tidak terikat ke outlet");
    }

    if (!member) {
      throw new Error("Member tidak ditemukan");
    }

    if (
      member.branchId !== actor.branchId ||
      (actorBranchId && member.branchId !== actorBranchId)
    ) {
      throw new Error(
        "Akses ditolak: Anda hanya dapat mengoreksi poin member outlet sendiri"
      );
    }

    const balanceAgg = await tx.pointLedger.aggregate({
      where: { memberId },
      _sum: { points: true },
    });
    const currentBalance = balanceAgg._sum.points ?? 0;

    if (points < 0 && currentBalance + points < 0) {
      throw new Error(
        `Pengurangan poin ditolak: Saldo saat ini (${currentBalance} poin) tidak mencukupi untuk pengurangan ${Math.abs(
          points
        )} poin.`
      );
    }

    const now = new Date();
    const newBalance = currentBalance + points;

    const [entry] = await Promise.all([
      tx.pointLedger.create({
        data: {
          brandId: member.brandId,
          branchId: member.branchId,
          memberId,
          points,
          type: "ADJUST",
          note: `[Koreksi] ${cleanReason}`,
          createdById: actorId,
          createdAt: now,
        },
      }),
      recordAuditLog(
        {
          brandId: member.brandId,
          branchId: member.branchId,
          actorId,
          action: "POINT_ADJUST",
          targetType: "Member",
          targetId: member.id,
          reason: cleanReason,
          metadata: {
            memberCode: member.code,
            memberName: member.name,
            pointsDelta: points,
            previousBalance: currentBalance,
            newBalance,
          },
        },
        tx
      ),
    ]);

    return {
      success: true,
      entry,
      newBalance,
    };
  }, { maxWait: 10000, timeout: 20000 });
}
