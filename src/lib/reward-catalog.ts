import prisma from "@/lib/prisma";
import { recordAuditLog } from "@/lib/audit";
import { resolveBranchScope } from "@/lib/staff-scope";
import type { StaffRole } from "@/types/next-auth";
import {
  RewardFormData,
  RewardSchema,
  RewardTierFilter,
  filterRewardsByPointTier,
  groupMerchItemsByType,
} from "@/lib/reward-tiers";

export * from "@/lib/reward-tiers";

export interface RewardActorScope {
  role: StaffRole;
  brandId: string | null;
  branchId: string | null;
}

export interface StaffMerchActor extends RewardActorScope {
  id: string;
}

function normalizeRewardFields(validated: RewardFormData) {
  const isMerch = validated.kind === "MERCH" || validated.category === "MERCH";
  const category =
    validated.kind === "BUNDLE"
      ? null
      : validated.category ?? (validated.kind === "MERCH" ? "MERCH" : null);

  return {
    name: validated.name,
    description: validated.description || null,
    pointsCost: validated.pointsCost,
    stock: validated.stock ?? null,
    category,
    kind: validated.kind,
    merchType: isMerch ? (validated.merchType ?? null) : null,
    isBundleOption:
      validated.kind === "SINGLE" ? validated.isBundleOption : false,
    isRedeemableAlone:
      validated.kind === "SINGLE" ? validated.isRedeemableAlone : true,
    isActive: validated.isActive,
  };
}

export async function listRewardsForStaff(
  user: RewardActorScope,
  options: {
    onlyActive?: boolean;
    requestedBrandId?: string;
    pointTier?: RewardTierFilter;
  } = {}
) {
  const { onlyActive = false, requestedBrandId, pointTier = "ALL" } = options;

  let targetBrandId: string | undefined;
  if (user.role === "GM") {
    targetBrandId =
      requestedBrandId && requestedBrandId !== "ALL"
        ? requestedBrandId
        : undefined;

    if (!targetBrandId && onlyActive && requestedBrandId !== "ALL") {
      const pilotBranch = await prisma.branch.findFirst({
        where: { isActive: true },
        orderBy: { createdAt: "asc" },
        select: { brandId: true },
      });
      targetBrandId = pilotBranch?.brandId;
    }
  } else {
    if (!user.brandId) {
      throw new Error("Akses ditolak: Akun belum terikat ke brand");
    }
    targetBrandId = user.brandId;
  }

  const where = {
    ...(onlyActive ? { isActive: true } : {}),
    ...(targetBrandId ? { brandId: targetBrandId } : {}),
  };

  const [rewards, branchStocks] = await Promise.all([
    prisma.reward.findMany({
      where,
      orderBy: [
        { isActive: "desc" },
        { pointsCost: "asc" },
        { kind: "asc" },
        { name: "asc" },
      ],
      include: {
        brand: { select: { id: true, name: true, slug: true } },
        _count: {
          select: {
            redemptions: true,
            bundleSelections: true,
          },
        },
      },
    }),
    user.branchId
      ? prisma.branchRewardStock.findMany({
          where: { branchId: user.branchId },
          select: { rewardId: true, stock: true },
        })
      : Promise.resolve([]),
  ]);

  const outletStockMap = new Map(branchStocks.map((s) => [s.rewardId, s.stock]));

  const mapped = rewards.map((r) => ({
    ...r,
    stock:
      r.kind === "MERCH" && outletStockMap.has(r.id)
        ? outletStockMap.get(r.id)!
        : r.stock,
    redemptionCount: r._count.redemptions + r._count.bundleSelections,
  }));

  return filterRewardsByPointTier(mapped, pointTier);
}

async function assertGmActor(actorId: string) {
  const actor = await prisma.user.findUnique({
    where: { id: actorId },
    select: { id: true, role: true, isActive: true },
  });
  if (!actor || !actor.isActive) {
    throw new Error("Akun pelaku tidak ditemukan atau tidak aktif");
  }
  if (actor.role !== "GM") {
    throw new Error("Akses ditolak: hanya GM yang dapat mengelola katalog reward");
  }
  return actor;
}

export async function createRewardForActor(actorId: string, data: RewardFormData) {
  await assertGmActor(actorId);
  const validated = RewardSchema.parse(data);

  if (validated.brandId === "ALL") {
    throw new Error("Brand spesifik wajib dipilih untuk membuat reward baru");
  }

  let brandId = validated.brandId;
  if (!brandId) {
    const kopiNuri = await prisma.brand.findUnique({
      where: { slug: "kopi-nuri-indonesia" },
      select: { id: true },
    });
    brandId = kopiNuri?.id;
  } else {
    const brandExists = await prisma.brand.findUnique({
      where: { id: brandId },
      select: { id: true },
    });
    if (!brandExists) {
      throw new Error("Brand tidak ditemukan");
    }
  }
  if (!brandId) throw new Error("Brand tidak ditemukan");

  const fields = normalizeRewardFields(validated);

  return prisma.$transaction(async (tx) => {
    const created = await tx.reward.create({
      data: {
        brandId,
        ...fields,
      },
    });

    await recordAuditLog(
      {
        brandId,
        actorId,
        action: "REWARD_CREATE",
        targetType: "Reward",
        targetId: created.id,
        reason: `Tambah reward "${created.name}"`,
        metadata: {
          pointsCost: created.pointsCost,
          kind: created.kind,
          merchType: created.merchType,
          isBundleOption: created.isBundleOption,
        },
      },
      tx
    );

    return created;
  });
}

export async function updateRewardForActor(
  actorId: string,
  id: string,
  data: RewardFormData
) {
  await assertGmActor(actorId);
  const validated = RewardSchema.parse(data);

  if (validated.brandId === "ALL") {
    throw new Error("Brand tidak valid untuk pembaruan reward");
  }

  const existing = await prisma.reward.findUnique({
    where: { id },
    select: { id: true, brandId: true, name: true },
  });
  if (!existing) throw new Error("Reward tidak ditemukan");

  if (validated.brandId && validated.brandId !== existing.brandId) {
    const brandExists = await prisma.brand.findUnique({
      where: { id: validated.brandId },
      select: { id: true },
    });
    if (!brandExists) {
      throw new Error("Brand tidak ditemukan");
    }
  }

  const fields = normalizeRewardFields(validated);

  return prisma.$transaction(async (tx) => {
    const row = await tx.reward.update({
      where: { id },
      data: {
        ...(validated.brandId ? { brandId: validated.brandId } : {}),
        ...fields,
      },
    });

    await recordAuditLog(
      {
        brandId: row.brandId,
        actorId,
        action: "REWARD_UPDATE",
        targetType: "Reward",
        targetId: row.id,
        reason: `Perbarui reward "${row.name}"`,
        metadata: {
          pointsCost: row.pointsCost,
          kind: row.kind,
          merchType: row.merchType,
          isBundleOption: row.isBundleOption,
        },
      },
      tx
    );

    return row;
  });
}

export async function toggleRewardActiveForActor(actorId: string, id: string) {
  await assertGmActor(actorId);

  return prisma.$transaction(async (tx) => {
    const reward = await tx.reward.findUnique({
      where: { id },
      select: { isActive: true, brandId: true, name: true },
    });
    if (!reward) throw new Error("Reward tidak ditemukan");

    const updated = await tx.reward.update({
      where: { id },
      data: { isActive: !reward.isActive },
    });

    await recordAuditLog(
      {
        brandId: reward.brandId,
        actorId,
        action: "REWARD_TOGGLE",
        targetType: "Reward",
        targetId: updated.id,
        reason: `${updated.isActive ? "Aktifkan" : "Nonaktifkan"} reward "${reward.name}"`,
      },
      tx
    );

    return updated;
  });
}

export async function deleteRewardForActor(actorId: string, id: string) {
  await assertGmActor(actorId);

  return prisma.$transaction(async (tx) => {
    const reward = await tx.reward.findUnique({
      where: { id },
      select: { id: true, brandId: true, name: true },
    });
    if (!reward) throw new Error("Reward tidak ditemukan");

    const [redemptionsCount, bundleItemsCount] = await Promise.all([
      tx.redemption.count({ where: { rewardId: id } }),
      tx.redemptionItem.count({ where: { rewardId: id } }),
    ]);

    if (redemptionsCount + bundleItemsCount > 0) {
      throw new Error(
        `Reward tidak dapat dihapus permanen karena sudah memiliki ${
          redemptionsCount + bundleItemsCount
        } riwayat penukaran. Silakan nonaktifkan reward ini.`
      );
    }

    await tx.branchRewardStock.deleteMany({ where: { rewardId: id } });
    await tx.reward.delete({ where: { id } });

    await recordAuditLog(
      {
        brandId: reward.brandId,
        actorId,
        action: "REWARD_DELETE",
        targetType: "Reward",
        targetId: id,
        reason: `Hapus reward "${reward.name}"`,
      },
      tx
    );
  });
}

/**
 * Ambil stok merchandise outlet beserta pengelompokan 3 jenis (Kaos, Topi, Tumbler)
 */
export async function getOutletMerchStocksForStaff(
  user: RewardActorScope,
  requestedBranchId?: string
) {
  if (user.role !== "GM" && user.role !== "SM") {
    throw new Error("Akses ditolak: hanya GM atau SM yang diizinkan");
  }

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

  const [merchRewards, stocks, waiting, branches] = await Promise.all([
    prisma.reward.findMany({
      where: { brandId: branch.brandId, kind: "MERCH" },
      orderBy: [{ isActive: "desc" }, { pointsCost: "asc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        description: true,
        pointsCost: true,
        stock: true,
        merchType: true,
        isActive: true,
      },
    }),
    prisma.branchRewardStock.findMany({
      where: { branchId: branch.id },
      select: { rewardId: true, stock: true, updatedAt: true },
    }),
    prisma.redemption.groupBy({
      by: ["rewardId"],
      where: {
        branchId: branch.id,
        status: "UNUSED",
        reward: { kind: "MERCH" },
        member: { isActive: true },
      },
      _count: true,
    }),
    user.role === "GM"
      ? prisma.branch.findMany({
          orderBy: [{ isActive: "desc" }, { name: "asc" }],
          select: { id: true, name: true, brandId: true, isActive: true },
        })
      : Promise.resolve([]),
  ]);

  const waitingMap = new Map(waiting.map((w) => [w.rewardId, w._count]));
  const stockMap = new Map(stocks.map((s) => [s.rewardId, s]));

  const items = merchRewards.map((r) => {
    const override = stockMap.get(r.id);
    return {
      rewardId: r.id,
      name: r.name,
      description: r.description,
      pointsCost: r.pointsCost,
      merchType: r.merchType,
      isActive: r.isActive,
      outletStock: override ? override.stock : r.stock ?? 0,
      hasOverride: Boolean(override),
      waitingVouchers: waitingMap.get(r.id) ?? 0,
      updatedAt: override?.updatedAt ?? null,
    };
  });

  const { groups, uncategorized } = groupMerchItemsByType(items);

  return {
    role: user.role,
    branch: {
      id: branch.id,
      name: branch.name,
      brandId: branch.brandId,
      brandName: branch.brand.name,
    },
    branches,
    items,
    groups,
    uncategorized,
  };
}

/**
 * Perbarui stok merchandise outlet (hanya SM untuk outletnya sendiri; GM bersifat lihat saja)
 */
export async function updateOutletMerchStockForActor(
  user: StaffMerchActor,
  input: {
    rewardId: string;
    branchId?: string;
    stock: number;
    /** Bila diisi, simpan ditolak jika stok sudah berubah sejak dibaca. */
    expectedStock?: number;
  }
) {
  if (user.role !== "SM") {
    throw new Error(
      "Akses ditolak: hanya Store Manager (SM) yang dapat mengubah stok outlet"
    );
  }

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
      select: {
        id: true,
        name: true,
        brandId: true,
        kind: true,
        merchType: true,
        stock: true,
      },
    }),
  ]);

  if (!branch) throw new Error("Outlet tidak ditemukan");
  if (!reward || reward.kind !== "MERCH") {
    throw new Error("Merchandise tidak ditemukan");
  }
  if (reward.brandId !== branch.brandId) {
    throw new Error("Merchandise bukan milik brand outlet tersebut");
  }

  const dbActor = await prisma.user.findUnique({
    where: { id: user.id },
    select: { id: true, role: true, branchId: true, brandId: true, isActive: true },
  });
  if (!dbActor || !dbActor.isActive || dbActor.role !== "SM" || !dbActor.branchId) {
    throw new Error(
      "Akses ditolak: akun Store Manager (SM) tidak aktif atau belum terikat ke outlet"
    );
  }

  const saved = await prisma.$transaction(async (tx) => {
    const key = { branchId: branch.id, rewardId: reward.id };
    if (input.expectedStock !== undefined) {
      // Kunci baris supaya ACC voucher yang bersamaan tidak tertimpa angka lama
      await tx.$executeRaw`SELECT id FROM "BranchRewardStock" WHERE "branchId" = ${branch.id} AND "rewardId" = ${reward.id} FOR UPDATE`;
      const current = await tx.branchRewardStock.findUnique({
        where: { branchId_rewardId: key },
        select: { stock: true },
      });
      const currentStock = current?.stock ?? reward.stock ?? 0;
      if (currentStock !== input.expectedStock) {
        throw new Error(`Stok sudah berubah menjadi ${currentStock}. Periksa lagi, lalu simpan ulang.`);
      }
    }

    const row = await tx.branchRewardStock.upsert({
      where: {
        branchId_rewardId: key,
      },
      update: { stock: stockNum },
      create: { ...key, stock: stockNum },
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
        metadata: {
          rewardId: reward.id,
          rewardName: reward.name,
          merchType: reward.merchType,
          stock: stockNum,
        },
      },
      tx
    );

    return row;
  });

  return { success: true, stock: saved.stock };
}
