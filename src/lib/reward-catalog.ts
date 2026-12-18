import prisma from "@/lib/prisma";
import { recordAuditLog } from "@/lib/audit";
import type { StaffRole } from "@/types/next-auth";
import {
  RewardFormData,
  RewardSchema,
  RewardTierFilter,
  filterRewardsByPointTier,
} from "@/lib/reward-tiers";

export * from "@/lib/reward-tiers";

export interface RewardActorScope {
  role: StaffRole;
  brandId: string | null;
  branchId: string | null;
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

  return prisma.$transaction(async (tx) => {
    const created = await tx.reward.create({
      data: {
        brandId,
        name: validated.name,
        description: validated.description || null,
        pointsCost: validated.pointsCost,
        stock: validated.stock ?? null,
        category:
          validated.category ?? (validated.kind === "MERCH" ? "MERCH" : null),
        kind: validated.kind,
        isBundleOption:
          validated.kind === "SINGLE" ? validated.isBundleOption : false,
        isRedeemableAlone:
          validated.kind === "SINGLE" ? validated.isRedeemableAlone : true,
        isActive: validated.isActive,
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

  return prisma.$transaction(async (tx) => {
    const row = await tx.reward.update({
      where: { id },
      data: {
        ...(validated.brandId ? { brandId: validated.brandId } : {}),
        name: validated.name,
        description: validated.description || null,
        pointsCost: validated.pointsCost,
        stock: validated.stock ?? null,
        category:
          validated.category ?? (validated.kind === "MERCH" ? "MERCH" : null),
        kind: validated.kind,
        isBundleOption:
          validated.kind === "SINGLE" ? validated.isBundleOption : false,
        isRedeemableAlone:
          validated.kind === "SINGLE" ? validated.isRedeemableAlone : true,
        isActive: validated.isActive,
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
          isBundleOption: row.isBundleOption,
        },
      },
      tx
    );

    return row;
  });
}
