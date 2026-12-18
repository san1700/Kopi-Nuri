"use server";

import prisma from "@/lib/prisma";
import {
  requireStaff,
  requireManager,
  requireSM,
  requireGM,
  resolveBranchScope,
} from "@/lib/auth-guard";
import { recordAuditLog } from "@/lib/audit";
import {
  createRewardForActor,
  listRewardsForStaff,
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

  let targetBranchId = resolveBranchScope(user, requestedBranchId);
  if (!targetBranchId) {
    const pilotBranch = await prisma.branch.findFirst({
      where: { isActive: true },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    });
    targetBranchId = pilotBranch?.id;
  }
  if (!targetBranchId) throw new Error("Outlet tidak ditemukan");

  const branch = await prisma.branch.findUnique({
    where: { id: targetBranchId },
    include: { brand: { select: { id: true, name: true } } },
  });
  if (!branch) throw new Error("Outlet tidak ditemukan");

  const [merchRewards, stocks, branches] = await Promise.all([
    prisma.reward.findMany({
      where: { brandId: branch.brandId, kind: "MERCH" },
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        description: true,
        pointsCost: true,
        stock: true,
        isActive: true,
      },
    }),
    prisma.branchRewardStock.findMany({
      where: { branchId: branch.id },
      select: { rewardId: true, stock: true, updatedAt: true },
    }),
    user.role === "GM"
      ? prisma.branch.findMany({
          orderBy: [{ isActive: "desc" }, { name: "asc" }],
          select: { id: true, name: true, brandId: true, isActive: true },
        })
      : Promise.resolve([]),
  ]);

  const stockMap = new Map(stocks.map((s) => [s.rewardId, s]));

  return {
    role: user.role,
    branch: {
      id: branch.id,
      name: branch.name,
      brandId: branch.brandId,
      brandName: branch.brand.name,
    },
    branches,
    items: merchRewards.map((r) => {
      const override = stockMap.get(r.id);
      return {
        rewardId: r.id,
        name: r.name,
        description: r.description,
        pointsCost: r.pointsCost,
        isActive: r.isActive,
        outletStock: override ? override.stock : r.stock ?? 0,
        hasOverride: Boolean(override),
        updatedAt: override?.updatedAt ?? null,
      };
    }),
  };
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
  const stockNum = Number(input.stock);
  if (!Number.isInteger(stockNum) || stockNum < 0) {
    throw new Error("Stok harus berupa bilangan bulat >= 0");
  }

  const targetBranchId = resolveBranchScope(user, input.branchId);
  if (!targetBranchId) throw new Error("Outlet tidak ditemukan");

  const [branch, reward] = await Promise.all([
    prisma.branch.findUnique({
      where: { id: targetBranchId },
      select: { id: true, name: true, brandId: true },
    }),
    prisma.reward.findUnique({
      where: { id: input.rewardId },
      select: { id: true, name: true, brandId: true, kind: true },
    }),
  ]);

  if (!branch) throw new Error("Outlet tidak ditemukan");
  if (!reward || reward.kind !== "MERCH") {
    throw new Error("Merchandise tidak ditemukan");
  }
  if (reward.brandId !== branch.brandId) {
    throw new Error("Merchandise bukan milik brand outlet tersebut");
  }

  const saved = await prisma.$transaction(async (tx) => {
    const row = await tx.branchRewardStock.upsert({
      where: {
        branchId_rewardId: { branchId: branch.id, rewardId: reward.id },
      },
      update: { stock: stockNum },
      create: { branchId: branch.id, rewardId: reward.id, stock: stockNum },
    });

    await recordAuditLog(
      {
        brandId: branch.brandId,
        branchId: branch.id,
        actorId: user.id,
        action: "MERCH_STOCK_UPDATE",
        targetType: "BranchRewardStock",
        targetId: row.id,
        reason: `Update stok "${reward.name}" di ${branch.name} menjadi ${stockNum}`,
        metadata: { rewardId: reward.id, rewardName: reward.name, stock: stockNum },
      },
      tx
    );

    return row;
  });

  revalidatePath("/admin/stok-merch");
  revalidatePath("/kasir/tukar");
  return { success: true, stock: saved.stock };
}
