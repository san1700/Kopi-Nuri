import { z } from "zod";
import prisma from "@/lib/prisma";
import { recordAuditLog } from "@/lib/audit";

export const STAFF_ACTIVITY_COUNT_SELECT = {
  transactions: true,
  ledgerEntries: true,
  validatedVouchers: true,
  cancelledVouchers: true,
  voidedTransactions: true,
  auditLogs: true,
} as const;

export interface StaffActivityCounts {
  transactions: number;
  ledgerEntries: number;
  validatedVouchers: number;
  cancelledVouchers: number;
  voidedTransactions: number;
  auditLogs: number;
}

export function hasStaffActivity(counts: StaffActivityCounts): boolean {
  return (
    counts.transactions +
      counts.ledgerEntries +
      counts.validatedVouchers +
      counts.cancelledVouchers +
      counts.voidedTransactions +
      counts.auditLogs >
    0
  );
}

const DeleteUnusedStaffSchema = z.object({
  actorId: z.string().trim().min(1, "ID pelaku wajib diisi"),
  targetStaffId: z.string().trim().min(1, "ID staf target wajib diisi"),
});

export interface DeleteUnusedStaffParams {
  actorId: string;
  targetStaffId: string;
}

/**
 * Hapus permanen akun Staff (SM atau CASHIER) yang nonaktif dan belum memiliki riwayat aktivitas.
 */
export async function deleteUnusedStaff(params: DeleteUnusedStaffParams) {
  const parsed = DeleteUnusedStaffSchema.safeParse(params);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0].message);
  }

  const { actorId, targetStaffId } = parsed.data;

  return prisma.$transaction(
    async (tx) => {
      const [actor, target] = await Promise.all([
        tx.user.findUnique({
          where: { id: actorId },
          select: { id: true, role: true, isActive: true },
        }),
        tx.user.findUnique({
          where: { id: targetStaffId },
          select: {
            id: true,
            name: true,
            username: true,
            role: true,
            isActive: true,
            brandId: true,
            branchId: true,
            _count: { select: STAFF_ACTIVITY_COUNT_SELECT },
          },
        }),
      ]);

      if (!actor || !actor.isActive) {
        throw new Error("Akun pelaku tidak ditemukan atau tidak aktif");
      }

      if (actor.role !== "GM") {
        throw new Error("Akses ditolak: hanya GM yang dapat menghapus akun staf");
      }

      if (targetStaffId === actor.id) {
        throw new Error("Tidak dapat menghapus akun sendiri");
      }

      if (!target) {
        throw new Error("Akun staf tidak ditemukan");
      }

      if (target.role !== "SM" && target.role !== "CASHIER") {
        throw new Error("Akun GM tidak dapat dihapus");
      }

      if (target.isActive) {
        throw new Error("Akun staf harus berstatus nonaktif sebelum dihapus");
      }

      if (hasStaffActivity(target._count)) {
        throw new Error(
          "Akun staf sudah memiliki riwayat transaksi atau audit sehingga tidak dapat dihapus permanen"
        );
      }

      const deleted = await tx.user.deleteMany({
        where: {
          id: target.id,
          isActive: false,
          role: { in: ["SM", "CASHIER"] },
        },
      });
      if (deleted.count !== 1) {
        throw new Error("Akun staf sudah berubah status atau telah dihapus");
      }

      await recordAuditLog(
        {
          actorId: actor.id,
          brandId: target.brandId,
          branchId: target.branchId,
          action: "STAFF_DELETE",
          targetType: "User",
          targetId: target.id,
          reason: `Hapus permanen akun ${target.role} "${target.username}"`,
          metadata: {
            username: target.username,
            role: target.role,
            name: target.name,
          },
        },
        tx
      );

      return {
        success: true as const,
        deleted: {
          id: target.id,
          name: target.name,
          username: target.username,
          role: target.role,
        },
      };
    },
    { maxWait: 10000, timeout: 15000 }
  );
}
