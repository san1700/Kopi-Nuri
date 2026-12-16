import prisma from "@/lib/prisma";
import { recordAuditLog } from "@/lib/audit";

export const USER_ACTIVITY_COUNT_SELECT = {
  transactions: true,
  ledgerEntries: true,
  validatedVouchers: true,
  cancelledVouchers: true,
  voidedTransactions: true,
  auditLogs: true,
} as const;

export interface UserActivityCounts {
  transactions: number;
  ledgerEntries: number;
  validatedVouchers: number;
  cancelledVouchers: number;
  voidedTransactions: number;
  auditLogs: number;
}

export function countUserActivity(counts: UserActivityCounts): number {
  return (
    counts.transactions +
    counts.ledgerEntries +
    counts.validatedVouchers +
    counts.cancelledVouchers +
    counts.voidedTransactions +
    counts.auditLogs
  );
}

export function hasUserActivity(counts: UserActivityCounts): boolean {
  return countUserActivity(counts) > 0;
}

export interface DeleteUnusedStaffParams {
  actorId: string;
  targetUserId: string;
}

/**
 * Hapus permanen akun Staff (SM atau CASHIER) yang nonaktif dan belum memiliki riwayat aktivitas.
 */
export async function deleteUnusedStaff(params: DeleteUnusedStaffParams) {
  const actorId = params.actorId?.trim();
  const targetUserId = params.targetUserId?.trim();

  if (!actorId) {
    throw new Error("ID pelaku wajib diisi");
  }
  if (!targetUserId) {
    throw new Error("ID staf target wajib diisi");
  }

  return prisma.$transaction(
    async (tx) => {
      const [actor, target] = await Promise.all([
        tx.user.findUnique({
          where: { id: actorId },
          select: { id: true, role: true, isActive: true },
        }),
        tx.user.findUnique({
          where: { id: targetUserId },
          select: {
            id: true,
            name: true,
            username: true,
            role: true,
            isActive: true,
            brandId: true,
            branchId: true,
            _count: { select: USER_ACTIVITY_COUNT_SELECT },
          },
        }),
      ]);

      if (!actor || !actor.isActive) {
        throw new Error("Akun pelaku tidak ditemukan atau tidak aktif");
      }

      if (actor.role !== "GM") {
        throw new Error("Akses ditolak: hanya GM yang dapat menghapus akun staf");
      }

      if (targetUserId === actor.id) {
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

      if (hasUserActivity(target._count)) {
        throw new Error(
          "Akun staf sudah memiliki riwayat transaksi atau audit sehingga tidak dapat dihapus permanen"
        );
      }

      await tx.user.delete({
        where: { id: target.id },
      });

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
