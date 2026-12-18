"use server";

import prisma from "@/lib/prisma";
import { getSettingNumber, SETTING_KEYS } from "@/lib/settings";
import { getMemberBalance, getMemberLevelInfo } from "@/lib/points";
import { generateMemberQrDataUrl } from "@/lib/qr";
import { updateMemberProfileForMember } from "@/lib/member-service";
import { LedgerType, RewardCategory } from "@prisma/client";
import { z } from "zod";
import {
  createMemberVoucher,
  cancelMemberVoucher,
  generateVoucherQrDataUrl,
} from "@/lib/redemption";
import {
  setMemberSession,
  getMemberSession,
  getMemberAuthSession,
  clearMemberSession,
} from "@/lib/member-auth";
import {
  completeMemberOnboarding,
  getOnboardingBrandAndBranches,
} from "@/lib/member-onboarding";
import { revalidatePath } from "next/cache";

/**
 * Daftar brand & outlet aktif yang boleh tampil di Portal Member (fase pilot: hanya Kopi Nuri Concat)
 */
export async function getActivePortalBrands() {
  const brands = await prisma.brand.findMany({
    where: { isActive: true },
    orderBy: { name: "asc" },
    select: {
      id: true,
      slug: true,
      name: true,
      logoUrl: true,
      primaryColor: true,
      branches: {
        where: { isActive: true },
        orderBy: { name: "asc" },
        select: { id: true, slug: true, name: true },
      },
    },
  });
  return brands;
}

export async function logoutMember() {
  await clearMemberSession();
}

/**
 * Ambil data beranda member (termasuk branding Brand-nya)
 */
export async function getMemberHome() {
  const session = await getMemberSession();
  if (!session)
    return { success: false, error: "Tidak terautentikasi", data: null };

  const member = await prisma.member.findUnique({
    where: { id: session.memberId },
    select: {
      id: true,
      brandId: true,
      branchId: true,
      code: true,
      name: true,
      phone: true,
      email: true,
      segment: true,
      isActive: true,
      waOptIn: true,
      source: true,
      createdAt: true,
      brand: {
        select: {
          id: true,
          slug: true,
          name: true,
          logoUrl: true,
          primaryColor: true,
        },
      },
      branch: {
        select: { id: true, name: true },
      },
    },
  });

  if (!member || !member.isActive) {
    await clearMemberSession();
    return {
      success: false,
      error: "Data member tidak ditemukan atau dinonaktifkan",
      data: null,
    };
  }

  const [balance, levelInfo, qrDataUrl] = await Promise.all([
    getMemberBalance(member.id),
    getMemberLevelInfo(member.id, member.brandId),
    generateMemberQrDataUrl(member.code),
  ]);

  const recentLedger = await prisma.pointLedger.findMany({
    where: { memberId: member.id },
    orderBy: { createdAt: "desc" },
    take: 3,
    select: {
      id: true,
      type: true,
      points: true,
      note: true,
      createdAt: true,
    },
  });

  return {
    success: true,
    data: {
      brand: member.brand,
      branch: member.branch,
      member: {
        id: member.id,
        memberCode: member.code,
        name: member.name,
        phone: member.phone,
        email: member.email,
        segment: member.segment,
        isActive: member.isActive,
        waOptIn: member.waOptIn,
        source: member.source,
        createdAt: member.createdAt,
      },
      balance,
      levelInfo,
      qrDataUrl,
      recentLedger,
    },
  };
}

export async function getMemberLedger(
  params: { page?: number; pageSize?: number; limit?: number; type?: string } = {}
) {
  const session = await getMemberSession();
  if (!session)
    return { success: false, error: "Tidak terautentikasi", data: null };

  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(50, params.pageSize ?? params.limit ?? 20);
  const skip = (page - 1) * pageSize;

  const validTypes: LedgerType[] = ["EARN", "BONUS", "REDEEM", "ADJUST"];
  const ledgerType =
    params.type && validTypes.includes(params.type as LedgerType)
      ? (params.type as LedgerType)
      : undefined;

  const whereClause = {
    memberId: session.memberId,
    ...(ledgerType ? { type: ledgerType } : {}),
  };

  const [totalCount, entries] = await Promise.all([
    prisma.pointLedger.count({ where: whereClause }),
    prisma.pointLedger.findMany({
      where: whereClause,
      orderBy: { createdAt: "desc" },
      skip,
      take: pageSize,
      select: {
        id: true,
        type: true,
        points: true,
        note: true,
        createdAt: true,
        redemption: {
          select: {
            voucherCode: true,
            status: true,
            reward: { select: { name: true, kind: true } },
            items: {
              select: {
                slot: true,
                reward: { select: { name: true } },
              },
            },
          },
        },
      },
    }),
  ]);

  return {
    success: true,
    data: {
      entries,
      totalCount,
      totalPages: Math.ceil(totalCount / pageSize),
      currentPage: page,
      hasMore: page * pageSize < totalCount,
    },
  };
}

const CreateMemberVoucherSchema = z.object({
  rewardId: z.string().trim().min(1, "Reward wajib dipilih"),
  bundleSelections: z
    .array(
      z.object({
        slot: z.enum(["DRINK", "FOOD", "SNACK", "MERCH"]),
        rewardId: z.string().trim().min(1, "Item pilihan paket tidak valid"),
      })
    )
    .optional(),
});

const CancelMemberVoucherSchema = z.object({
  redemptionId: z.string().trim().min(1, "ID voucher tidak valid"),
});

export async function getMemberVouchers() {
  const session = await getMemberSession();
  if (!session)
    return { success: false, error: "Tidak terautentikasi", data: null };

  const [vouchers, balance, brand] = await Promise.all([
    prisma.redemption.findMany({
      where: { memberId: session.memberId },
      orderBy: { createdAt: "desc" },
      include: {
        reward: {
          select: { name: true, pointsCost: true, kind: true },
        },
        branch: {
          select: { name: true },
        },
        items: {
          include: {
            reward: { select: { name: true } },
          },
        },
      },
    }),
    getMemberBalance(session.memberId),
    prisma.brand.findUnique({
      where: { id: session.brandId },
      select: { id: true, name: true, slug: true, logoUrl: true, primaryColor: true },
    }),
  ]);

  const qrUrls = await Promise.all(
    vouchers.map((v) =>
      v.status === "UNUSED"
        ? generateVoucherQrDataUrl(v.voucherCode)
        : Promise.resolve(null)
    )
  );

  return {
    success: true,
    balance,
    brand,
    data: vouchers.map((v, idx) => ({
      id: v.id,
      voucherCode: v.voucherCode,
      status: v.status,
      pointsSpent: v.pointsSpent,
      usedAt: v.usedAt,
      cancelledAt: v.cancelledAt,
      cancelReason: v.cancelReason,
      createdAt: v.createdAt,
      branchName: v.branch.name,
      qrDataUrl: qrUrls[idx],
      reward: {
        name: v.reward.name,
        pointCost: v.reward.pointsCost,
        kind: v.reward.kind,
      },
      items: v.items.map((it) => ({
        slot: it.slot,
        name: it.reward.name,
      })),
    })),
  };
}

/**
 * Member membuat Voucher UNUSED secara mandiri dari katalog Reward
 */
export async function createMemberVoucherAction(input: {
  rewardId: string;
  bundleSelections?: Array<{ slot: RewardCategory; rewardId: string }>;
}) {
  const session = await getMemberSession();
  if (!session) {
    return { success: false as const, error: "Sesi tidak valid. Silakan masuk ulang." };
  }

  const parsed = CreateMemberVoucherSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false as const,
      error: parsed.error.issues[0]?.message || "Data pilihan reward tidak valid",
    };
  }

  try {
    const result = await createMemberVoucher({
      memberId: session.memberId,
      rewardId: parsed.data.rewardId,
      bundleSelections: parsed.data.bundleSelections,
    });

    revalidatePath("/member/beranda");
    revalidatePath("/member/reward");
    revalidatePath("/member/voucher");
    revalidatePath("/member/riwayat");

    return {
      success: true as const,
      data: {
        id: result.redemption.id,
        voucherCode: result.redemption.voucherCode,
        rewardName: result.redemption.reward.name,
        pointsSpent: result.redemption.pointsSpent,
        status: result.redemption.status,
        items: result.redemption.items.map((it) => ({
          slot: it.slot,
          name: it.reward.name,
        })),
        createdAt: result.redemption.createdAt,
        newBalance: result.newBalance,
        qrDataUrl: result.qrDataUrl,
      },
    };
  } catch (err: unknown) {
    return {
      success: false as const,
      error: err instanceof Error ? err.message : "Gagal membuat voucher",
    };
  }
}

/**
 * Member membatalkan Voucher berstatus UNUSED sebelum di-ACC kasir
 */
export async function cancelMemberVoucherAction(input: { redemptionId: string }) {
  const session = await getMemberSession();
  if (!session) {
    return { success: false as const, error: "Sesi tidak valid. Silakan masuk ulang." };
  }

  const parsed = CancelMemberVoucherSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false as const,
      error: parsed.error.issues[0]?.message || "ID voucher tidak valid",
    };
  }

  try {
    const result = await cancelMemberVoucher({
      memberId: session.memberId,
      redemptionId: parsed.data.redemptionId,
    });

    revalidatePath("/member/beranda");
    revalidatePath("/member/reward");
    revalidatePath("/member/voucher");
    revalidatePath("/member/riwayat");

    return {
      success: true as const,
      data: {
        redemptionId: result.redemption.id,
        newBalance: result.newBalance,
      },
    };
  } catch (err: unknown) {
    return {
      success: false as const,
      error: err instanceof Error ? err.message : "Gagal membatalkan voucher",
    };
  }
}

/**
 * Ambil katalog reward aktif sesuai Brand tempat member terdaftar
 */
export async function getMemberRewardCatalog() {
  const session = await getMemberSession();
  if (!session) return { success: false, data: null };

  const [rewards, branchStocks, balance, redeemMinPoints, brand, branch, unusedVoucherCount] =
    await Promise.all([
      prisma.reward.findMany({
        where: { brandId: session.brandId, isActive: true },
        orderBy: [{ kind: "asc" }, { pointsCost: "asc" }, { name: "asc" }],
        select: {
          id: true,
          name: true,
          description: true,
          pointsCost: true,
          stock: true,
          category: true,
          kind: true,
          isBundleOption: true,
          isRedeemableAlone: true,
        },
      }),
      prisma.branchRewardStock.findMany({
        where: { branchId: session.branchId },
        select: { rewardId: true, stock: true },
      }),
      getMemberBalance(session.memberId),
      getSettingNumber(SETTING_KEYS.REDEEM_MIN_POINTS, session.brandId).catch(
        () => 100
      ),
      prisma.brand.findUnique({
        where: { id: session.brandId },
        select: { id: true, name: true, slug: true, logoUrl: true, primaryColor: true },
      }),
      prisma.branch.findUnique({
        where: { id: session.branchId },
        select: { id: true, name: true },
      }),
      prisma.redemption.count({
        where: { memberId: session.memberId, status: "UNUSED" },
      }),
    ]);

  const outletStockMap = new Map(branchStocks.map((s) => [s.rewardId, s.stock]));

  return {
    success: true,
    data: {
      brand,
      branchName: branch?.name ?? null,
      unusedVoucherCount,
      rewards: rewards.map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description,
        pointCost: r.pointsCost,
        stock:
          r.kind === "MERCH" && outletStockMap.has(r.id)
            ? outletStockMap.get(r.id)!
            : r.stock,
        category: r.category,
        kind: r.kind,
        isBundleOption: r.isBundleOption,
        isRedeemableAlone: r.isRedeemableAlone,
      })),
      balance,
      redeemMinPoints,
    },
  };
}

export async function pollMemberBalance() {
  const session = await getMemberSession();
  if (!session) return { success: false, balance: 0 };

  const balance = await getMemberBalance(session.memberId);
  return { success: true, balance, memberId: session.memberId };
}

export async function updateMemberProfile(formData: FormData) {
  const session = await getMemberSession();
  if (!session) return { success: false, error: "Tidak terautentikasi" };

  const name = (formData.get("name") as string) ?? "";
  const phone = (formData.get("phone") as string) ?? "";
  const segment = (formData.get("segment") as string) ?? "";
  const waOptIn = formData.get("waOptIn") === "true";

  // Email Google selalu dikunci dan diabaikan di sisi server
  const result = await updateMemberProfileForMember(session.memberId, {
    name,
    phone,
    segment,
    waOptIn,
  });

  if (!result.success) {
    return result;
  }

  revalidatePath("/member");
  revalidatePath("/member/profil");
  return { success: true };
}

/**
 * Ambil konteks onboarding untuk sesi member Google yang belum melengkapi profil
 */
export async function getOnboardingContext() {
  const session = await getMemberAuthSession();
  if (!session || session.status !== "onboarding") {
    return { success: false as const, error: "Sesi onboarding tidak ditemukan" };
  }

  const brand = await getOnboardingBrandAndBranches(session.brandId);
  if (!brand || !brand.isActive || brand.branches.length === 0) {
    return {
      success: false as const,
      error: "Brand atau outlet aktif tidak ditemukan",
    };
  }

  return {
    success: true as const,
    data: {
      email: session.email,
      name: session.name,
      brand: {
        id: brand.id,
        slug: brand.slug,
        name: brand.name,
        logoUrl: brand.logoUrl,
        primaryColor: brand.primaryColor,
      },
      branches: brand.branches,
    },
  };
}

/**
 * Selesaikan onboarding member baru via Google OAuth tanpa OTP
 */
export async function completeGoogleMemberOnboarding(formData: FormData) {
  const session = await getMemberAuthSession();
  if (!session || session.status !== "onboarding") {
    return {
      success: false as const,
      error: "Sesi pendaftaran Google tidak valid atau sudah kedaluwarsa. Silakan masuk ulang dengan Google.",
    };
  }

  const result = await completeMemberOnboarding({
    brandId: session.brandId,
    email: session.email,
    name: (formData.get("name") as string) ?? "",
    phone: (formData.get("phone") as string) ?? "",
    segment: (formData.get("segment") as string) ?? "",
    branchId: ((formData.get("branchId") as string) || "").trim() || undefined,
    acceptedTerms: formData.get("acceptedTerms") === "true",
    waOptIn: formData.get("waOptIn") === "true",
  });

  if (!result.success) {
    return result;
  }

  await setMemberSession({
    status: "active",
    memberId: result.member.id,
    memberCode: result.member.code,
    brandId: result.member.brandId,
    branchId: result.member.branchId,
  });

  revalidatePath("/member");
  return result;
}
