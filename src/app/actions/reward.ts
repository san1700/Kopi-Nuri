"use server";

import prisma from "@/lib/prisma";
import {
  requireStaff,
  requireManager,
  requireSM,
  requireGM,
} from "@/lib/auth-guard";
import {
  createRewardForActor,
  deleteRewardForActor,
  getOutletMerchStocksForStaff,
  listRewardsForStaff,
  toggleRewardActiveForActor,
  updateOutletMerchStockForActor,
  updateRewardForActor,
  type RewardFormData,
  type RewardTierFilter,
} from "@/lib/reward-catalog";
import { revalidatePath } from "next/cache";

export type { RewardFormData };

/**
 * Ambil daftar reward:
 * - SM / CASHIER: otomatis ter-scope ke brand outlet mereka (plus stok merch outlet jika ada)
 * - GM: boleh memilih brandId tertentu atau "ALL" (Semua Brand)
 */
export async function getRewardsList(
  onlyActive = false,
  requestedBrandId?: string,
  pointTier: RewardTierFilter = "ALL"
) {
  const user = await requireStaff();
  return listRewardsForStaff(user, {
    onlyActive,
    requestedBrandId,
    pointTier,
  });
}

/**
 * Ambil daftar Brand untuk halaman katalog reward GM
 */
export async function getBrandsForCatalog() {
  await requireGM();
  return prisma.brand.findMany({
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
    select: { id: true, slug: true, name: true, isActive: true },
  });
}

/**
 * Buat Reward Baru (KHUSUS GM, per Brand)
 */
export async function createReward(data: RewardFormData) {
  const user = await requireGM();
  const reward = await createRewardForActor(user.id, data);

  revalidatePath("/admin/reward");
  revalidatePath("/admin/stok-merch");
  revalidatePath("/kasir/tukar");
  revalidatePath("/member/reward");
  return { success: true, reward };
}

/**
 * Update Reward (KHUSUS GM)
 */
export async function updateReward(id: string, data: RewardFormData) {
  const user = await requireGM();
  const updated = await updateRewardForActor(user.id, id, data);

  revalidatePath("/admin/reward");
  revalidatePath("/admin/stok-merch");
  revalidatePath("/kasir/tukar");
  revalidatePath("/member/reward");
  return { success: true, reward: updated };
}

/**
 * Toggle Status Aktif / Nonaktif Reward (KHUSUS GM)
 */
export async function toggleRewardActive(id: string) {
  const user = await requireGM();
  const updated = await toggleRewardActiveForActor(user.id, id);

  revalidatePath("/admin/reward");
  revalidatePath("/admin/stok-merch");
  revalidatePath("/kasir/tukar");
  revalidatePath("/member/reward");
  return { success: true, isActive: updated.isActive };
}

/**
 * Hapus Reward (KHUSUS GM)
 */
export async function deleteReward(id: string) {
  const user = await requireGM();
  await deleteRewardForActor(user.id, id);

  revalidatePath("/admin/reward");
  revalidatePath("/admin/stok-merch");
  revalidatePath("/kasir/tukar");
  revalidatePath("/member/reward");
  return { success: true };
}

/**
 * Ambil stok merchandise outlet (SM melihat outlet sendiri, GM bisa pilih outlet)
 */
export async function getOutletMerchStocks(requestedBranchId?: string) {
  const user = await requireManager();
  return getOutletMerchStocksForStaff(user, requestedBranchId);
}

/**
 * Perbarui stok merchandise outlet (hanya SM untuk outletnya sendiri; GM bersifat lihat saja)
 */
export async function updateOutletMerchStock(input: {
  rewardId: string;
  branchId?: string;
  stock: number;
}) {
  const user = await requireSM();
  const result = await updateOutletMerchStockForActor(user, input);

  revalidatePath("/admin/stok-merch");
  revalidatePath("/kasir/tukar");
  revalidatePath("/member/reward");
  return result;
}
