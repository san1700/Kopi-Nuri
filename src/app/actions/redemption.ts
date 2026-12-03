"use server";

import { auth } from "@/lib/auth";
import { revalidatePath } from "next/cache";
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
 * Penukaran Reward di Kasir (Server Action)
 * Dilindungi autentikasi session Kasir/Admin
 */
export async function redeemReward(params: RedeemRewardParams) {
  const session = await auth();
  const user = session?.user as { id: string; role: string } | undefined;
  if (!user || (user.role !== "ADMIN" && user.role !== "CASHIER")) {
    throw new Error("Akses ditolak: Anda harus login sebagai Kasir atau Admin");
  }

  const result = await executeRedeemReward({
    memberId: params.memberId,
    rewardId: params.rewardId,
    actorId: user.id,
    shift: params.shift,
    bundleSelections: params.bundleSelections,
  });

  revalidatePath("/kasir/tukar");
  revalidatePath("/kasir/voucher");
  revalidatePath("/admin/riwayat");
  revalidatePath("/admin/reward");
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
 * Pembatalan Penukaran Reward oleh ADMIN (Alasan Wajib)
 */
export async function cancelRedemption(params: {
  redemptionId: string;
  reason: string;
}) {
  const session = await auth();
  const user = session?.user as { id: string; role: string } | undefined;
  if (!user || user.role !== "ADMIN") {
    throw new Error("Akses ditolak: Hanya ADMIN yang dapat membatalkan penukaran");
  }

  const result = await executeCancelRedemption({
    redemptionId: params.redemptionId,
    actorId: user.id,
    reason: params.reason,
  });

  revalidatePath("/kasir/tukar");
  revalidatePath("/kasir/voucher");
  revalidatePath("/admin/riwayat");
  revalidatePath("/admin/reward");
  revalidatePath("/admin/laporan");

  return result;
}

/**
 * Cari Voucher Berdasarkan Kode untuk Validasi Kasir
 */
export async function getVoucherDetail(voucherCode: string) {
  return await getVoucherDetailByCode(voucherCode);
}

/**
 * Validasi dan Tandai Voucher Sudah Dipakai (Kasir)
 */
export async function validateAndUseVoucher(voucherCode: string) {
  const session = await auth();
  const user = session?.user as { id: string; role: string } | undefined;
  if (!user || (user.role !== "ADMIN" && user.role !== "CASHIER")) {
    throw new Error("Akses ditolak: Anda harus login sebagai Kasir atau Admin");
  }

  const result = await executeValidateVoucher({
    voucherCode,
    actorId: user.id,
  });

  revalidatePath("/kasir/voucher");
  revalidatePath("/admin/riwayat");

  return {
    success: true,
    voucher: result.voucher,
  };
}
