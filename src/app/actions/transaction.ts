"use server";

import prisma from "@/lib/prisma";
import { requireOutletOperator, requireSM, resolveBrandScope } from "@/lib/auth-guard";
import {
  calcEarnedPoints,
  createTransaction,
  executeVoidTransaction,
  getMemberBalance,
  getMemberLevelInfo,
  LevelInfo,
} from "@/lib/points";
import { safeMessage } from "@/lib/bulk";
import { normalizePhone } from "@/lib/phone";
import { getMemberTodayRedemptionStatus } from "@/lib/redemption";
import { Shift } from "@prisma/client";
import { revalidatePath } from "next/cache";

export interface CashierMemberProfile {
  id: string;
  brandId: string;
  branchId: string;
  code: string;
  name: string;
  phone: string;
  isActive: boolean;
  balance: number;
  levelInfo: LevelInfo;
  todayRedemption?: {
    todayCount: number;
    dailyLimit: number;
    limitReached: boolean;
  };
  /** Voucher yang belum dipakai, terbaru dulu (maksimal 3) */
  readyVouchers: Array<{ voucherCode: string; rewardName: string }>;
}

/**
 * Cari member berdasarkan QR scan (kode) atau manual input (kode/HP)
 * - Scoped ke brand staf yang sedang login (atau brand aktif jika GM)
 */
export async function findMemberForCashier(
  query: string,
  requestedBrandId?: string
): Promise<{ success: boolean; member?: CashierMemberProfile; error?: string }> {
  let user;
  try {
    user = await requireOutletOperator();
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Akses ditolak",
    };
  }

  const trimmed = query.trim();
  if (!trimmed) {
    return { success: false, error: "Harap masukkan kode member atau nomor HP" };
  }

  const scopedBrandId = resolveBrandScope(user, requestedBrandId);
  let targetBrandId = scopedBrandId;
  if (!targetBrandId) {
    const pilotBranch = await prisma.branch.findFirst({
      where: { isActive: true },
      orderBy: { createdAt: "asc" },
      select: { brandId: true },
    });
    targetBrandId = pilotBranch?.brandId;
  }

  const upperCode = trimmed.toUpperCase();
  const digitsOnly = trimmed.replace(/\D/g, "");

  const member = await prisma.member.findFirst({
    where: {
      ...(targetBrandId ? { brandId: targetBrandId } : {}),
      OR: [
        { code: upperCode },
        ...(digitsOnly.length >= 8
          ? [{ phone: normalizePhone(trimmed) }, { phone: digitsOnly }]
          : []),
      ],
    },
  });

  if (!member) {
    return {
      success: false,
      error: `Member dengan identitas "${trimmed}" tidak ditemukan`,
    };
  }

  if (!member.isActive) {
    return {
      success: false,
      error: `Member ${member.name} (${member.code}) berstatus NONAKTIF. Transaksi tidak dapat diproses.`,
    };
  }

  const [balance, levelInfo, todayRedemption, vouchers] = await Promise.all([
    getMemberBalance(member.id),
    getMemberLevelInfo(member.id, member.brandId),
    getMemberTodayRedemptionStatus(member.id, member.brandId),
    prisma.redemption.findMany({
      where: { memberId: member.id, status: "UNUSED" },
      orderBy: { createdAt: "desc" },
      take: 3,
      select: { voucherCode: true, reward: { select: { name: true } } },
    }),
  ]);

  return {
    success: true,
    member: {
      id: member.id,
      brandId: member.brandId,
      branchId: member.branchId,
      code: member.code,
      name: member.name,
      phone: member.phone,
      isActive: member.isActive,
      balance,
      levelInfo,
      todayRedemption,
      readyVouchers: vouchers.map((v) => ({
        voucherCode: v.voucherCode,
        rewardName: v.reward.name,
      })),
    },
  };
}

/**
 * Preview perolehan poin dari nominal belanja secara server-side (per brand staf)
 */
export async function previewEarnedPoints(
  amount: number,
  brandId?: string
): Promise<number> {
  const user = await requireOutletOperator();
  const targetBrandId = resolveBrandScope(user, brandId);
  if (!targetBrandId) return 0;
  return await calcEarnedPoints(amount, targetBrandId);
}

export interface SubmitTransactionInput {
  memberId: string;
  amount: number;
  shift: Shift;
  idempotencyKey: string;
  branchId?: string;
}

/**
 * Simpan transaksi kasir (hanya SM atau CASHIER, terikat ke outlet & brand sendiri; GM ditolak)
 */
export async function submitCashierTransaction(input: SubmitTransactionInput) {
  const user = await requireOutletOperator();

  if (input.branchId && input.branchId !== user.branchId) {
    throw new Error("Akses ditolak: tidak dapat mencatat transaksi untuk outlet lain");
  }

  const result = await createTransaction({
    memberId: input.memberId,
    amount: input.amount,
    cashierId: user.id,
    shift: input.shift,
    branchId: user.branchId,
    idempotencyKey: input.idempotencyKey,
  });

  revalidatePath("/kasir");
  revalidatePath("/admin/riwayat");
  revalidatePath("/admin");

  return {
    success: true,
    transactionId: result.transaction.id,
    pointsEarned: result.pointsEarned,
  };
}

/**
 * Void transaksi belanja (khusus SM untuk outlet sendiri, dengan alasan wajib)
 */
export async function voidTransaction(input: {
  transactionId: string;
  reason: string;
}) {
  const user = await requireSM();
  let res;
  try {
    res = await executeVoidTransaction({
      transactionId: input.transactionId,
      reason: input.reason,
      actorId: user.id,
    });
  } catch (err: unknown) {
    // Dikembalikan, bukan dilempar: pesan error yang dilempar disembunyikan Next di produksi
    return { success: false as const, error: safeMessage(err, "Gagal membatalkan transaksi") };
  }

  revalidatePath("/admin");
  revalidatePath("/admin/laporan");
  revalidatePath("/admin/riwayat");
  revalidatePath("/admin/audit");
  revalidatePath("/kasir/riwayat");

  return { success: true as const, ...res };
}
