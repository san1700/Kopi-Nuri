"use server";

import prisma from "@/lib/prisma";
import {
  requireStaff,
  requireManager,
  requireSM,
  requireGM,
} from "@/lib/auth-guard";
import { recordAuditLog } from "@/lib/audit";
import {
  createRewardForActor,
  getOutletMerchStocksForStaff,
  listRewardsForStaff,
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

  const reward = await prisma.reward.findUnique({
    where: { id },
    select: { isActive: true, brandId: true, name: true },
  });

  if (!reward) throw new Error("Reward tidak ditemukan");

  const updated = await prisma.reward.update({
    where: { id },
    data: { isActive: !reward.isActive },
  });

  await recordAuditLog({
    brandId: reward.brandId,
    actorId: user.id,
    action: "REWARD_TOGGLE",
    targetType: "Reward",
    targetId: updated.id,
    reason: `${updated.isActive ? "Aktifkan" : "Nonaktifkan"} reward "${reward.name}"`,
  });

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

  const reward = await prisma.reward.findUnique({
    where: { id },
    select: { id: true, brandId: true, name: true },
  });
  if (!reward) throw new Error("Reward tidak ditemukan");

  const [redemptionsCount, bundleItemsCount] = await Promise.all([
    prisma.redemption.count({ where: { rewardId: id } }),
    prisma.redemptionItem.count({ where: { rewardId: id } }),
  ]);

  if (redemptionsCount + bundleItemsCount > 0) {
    throw new Error(
      `Reward tidak dapat dihapus permanen karena sudah memiliki ${
        redemptionsCount + bundleItemsCount
      } riwayat penukaran. Silakan nonaktifkan reward ini.`
    );
  }

  await prisma.branchRewardStock.deleteMany({ where: { rewardId: id } });
  await prisma.reward.delete({ where: { id } });

  await recordAuditLog({
    brandId: reward.brandId,
    actorId: user.id,
    action: "REWARD_DELETE",
    targetType: "Reward",
    targetId: id,
    reason: `Hapus reward "${reward.name}"`,
  });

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
