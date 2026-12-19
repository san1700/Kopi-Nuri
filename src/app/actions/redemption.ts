"use server";

import { revalidatePath } from "next/cache";
import { requireOutletOperator } from "@/lib/auth-guard";
import { RewardCategory, Shift } from "@prisma/client";
import {
  executeRedeemReward,
  executeCancelRedemption,
  executeValidateVoucher,
  getVoucherDetailByCode,
  generateVoucherQrDataUrl,
} from "@/lib/redemption";

export { generateVoucherQrDataUrl };

export interface RedeemRewardParams {
  memberId: string;
  rewardId: string;
  shift?: Shift;
  bundleSelections?: Array<{
    slot: RewardCategory;
    rewardId: string;
  }>;
}

/**
 * Penukaran Reward di Kasir (hanya SM atau CASHIER, terikat ke brand & outlet; GM ditolak)
 */
export async function redeemReward(params: RedeemRewardParams) {
  const user = await requireOutletOperator();

  const result = await executeRedeemReward({
    memberId: params.memberId,
    rewardId: params.rewardId,
    actorId: user.id,
    actorBranchId: user.branchId,
    shift: params.shift,
    bundleSelections: params.bundleSelections,
  });

  revalidatePath("/kasir/tukar");
  revalidatePath("/admin/riwayat");
  revalidatePath("/admin/reward");
  revalidatePath("/admin/stok-merch");
  revalidatePath("/admin/laporan");

  return {
    success: true,
    voucherCode: result.redemption.voucherCode,
    rewardName: result.redemption.reward.name,
    pointsSpent: result.redemption.pointsSpent,
    status: result.redemption.status,
    items: result.redemption.items.map((it) => ({
      slot: it.slot,
      name: it.reward.name,
    })),
    newBalance: result.newBalance,
    qrDataUrl: result.qrDataUrl,
    redemptionId: result.redemption.id,
    createdAt: result.redemption.createdAt,
  };
}

/**
 * Pembatalan Penukaran Reward oleh Kasir atau SM (outlet sendiri) — Alasan Wajib + AuditLog (GM ditolak)
 */
export async function cancelRedemption(params: {
  redemptionId: string;
  reason: string;
}) {
  const user = await requireOutletOperator();

  const result = await executeCancelRedemption({
    redemptionId: params.redemptionId,
    actorId: user.id,
    reason: params.reason,
    actorBranchId: user.branchId,
  });

  revalidatePath("/kasir/voucher");
  revalidatePath("/kasir/tukar");
  revalidatePath("/kasir/riwayat");
  revalidatePath("/admin/riwayat");
  revalidatePath("/admin/reward");
  revalidatePath("/admin/stok-merch");
  revalidatePath("/admin/audit");
  revalidatePath("/admin/laporan");
  revalidatePath("/member/voucher");
  revalidatePath("/member/riwayat");

  return result;
}

/**
 * Cari Voucher Berdasarkan Kode untuk Validasi Kasir (hanya SM atau CASHIER; GM ditolak)
 */
export async function getVoucherDetail(voucherCode: string) {
  const user = await requireOutletOperator();
  return await getVoucherDetailByCode(voucherCode, {
    brandId: user.brandId,
    branchId: user.branchId,
  });
}

/**
 * Validasi dan ACC Voucher oleh Kasir/SM menjadi USED (hanya SM atau CASHIER; GM ditolak)
 */
export async function validateAndUseVoucher(
  input: string | { voucherCode: string; shift?: Shift }
) {
  const user = await requireOutletOperator();
  const voucherCode = typeof input === "string" ? input : input.voucherCode;
  const shift = typeof input === "string" ? undefined : input.shift;

  const result = await executeValidateVoucher({
    voucherCode,
    actorId: user.id,
    actorBrandId: user.brandId,
    actorBranchId: user.branchId,
    shift,
  });

  revalidatePath("/kasir/voucher");
  revalidatePath("/kasir/tukar");
  revalidatePath("/kasir/riwayat");
  revalidatePath("/admin/riwayat");
  revalidatePath("/admin/stok-merch");
  revalidatePath("/admin/laporan");
  revalidatePath("/member/voucher");
  revalidatePath("/member/riwayat");

  return result;
}
