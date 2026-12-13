"use server";

import prisma from "@/lib/prisma";
import { getSettingNumber, SETTING_KEYS } from "@/lib/settings";
import { getMemberBalance, getMemberLevelInfo } from "@/lib/points";
import { generateMemberQrDataUrl } from "@/lib/qr";
import { LedgerType } from "@prisma/client";
import {
  setMemberSession,
  getMemberSession,
  getMemberAuthSession,
  clearMemberSession,
  hashPin,
  verifyPin,
} from "@/lib/member-auth";
import {
  completeMemberOnboarding,
  getOnboardingBrandAndBranches,
} from "@/lib/member-onboarding";
import { revalidatePath } from "next/cache";
import { z } from "zod";

const EmailSchema = z
  .string()
  .trim()
  .min(1, "Alamat email wajib diisi")
  .email("Format email tidak valid");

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
      error: "Akun tidak ditemukan atau dinonaktifkan",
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

export async function getMemberVouchers() {
  const session = await getMemberSession();
  if (!session)
    return { success: false, error: "Tidak terautentikasi", data: null };

  const vouchers = await prisma.redemption.findMany({
    where: { memberId: session.memberId },
    orderBy: { createdAt: "desc" },
    include: {
      reward: {
        select: { name: true, pointsCost: true, kind: true },
      },
      items: {
        include: {
          reward: { select: { name: true } },
        },
      },
    },
  });

  return {
    success: true,
    data: vouchers.map((v) => ({
      id: v.id,
      voucherCode: v.voucherCode,
      status: v.status,
      usedAt: v.usedAt,
      cancelledAt: v.cancelledAt,
      cancelReason: v.cancelReason,
      createdAt: v.createdAt,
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
 * Ambil katalog reward aktif sesuai Brand tempat member terdaftar
 */
export async function getMemberRewardCatalog() {
  const session = await getMemberSession();
  if (!session) return { success: false, data: null };

  const [rewards, branchStocks, balance, redeemMinPoints, brand] =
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
    ]);

  const outletStockMap = new Map(branchStocks.map((s) => [s.rewardId, s.stock]));

  return {
    success: true,
    data: {
      brand,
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

  const name = (formData.get("name") as string)?.trim();
  const email = (formData.get("email") as string)?.trim();
  const waOptIn = formData.get("waOptIn") === "true";

  if (!name || name.length < 2) {
    return { success: false, error: "Nama minimal 2 karakter" };
  }

  const parsedEmail = EmailSchema.safeParse(email || "");
  if (!parsedEmail.success) {
    return { success: false, error: parsedEmail.error.issues[0].message };
  }

  const current = await prisma.member.findUnique({
    where: { id: session.memberId },
    select: { waOptIn: true },
  });

  const now = new Date();
  await prisma.member.update({
    where: { id: session.memberId },
    data: {
      name,
      email: parsedEmail.data.toLowerCase(),
      waOptIn,
      waOptInAt: waOptIn && !current?.waOptIn ? now : undefined,
    },
  });

  revalidatePath("/member");
  return { success: true };
}

export async function changeMemberPin(formData: FormData) {
  const session = await getMemberSession();
  if (!session) return { success: false, error: "Tidak terautentikasi" };

  const currentPin =
    (formData.get("currentPin") as string) ||
    (formData.get("oldPin") as string);
  const newPin = formData.get("newPin") as string;

  if (!currentPin || !newPin) {
    return { success: false, error: "Kata sandi lama dan baru wajib diisi" };
  }

  if (newPin.length < 6 || newPin.length > 64 || /\s/.test(newPin)) {
    return {
      success: false,
      error: "Kata sandi baru minimal 6 karakter (huruf/angka, tanpa spasi)",
    };
  }

  const member = await prisma.member.findUnique({
    where: { id: session.memberId },
    select: { pinHash: true },
  });

  if (!member?.pinHash) {
    return { success: false, error: "Akun tidak memiliki kata sandi" };
  }

  const isCurrentValid = await verifyPin(currentPin, member.pinHash);
  if (!isCurrentValid) {
    return { success: false, error: "Kata sandi lama tidak sesuai" };
  }

  const newPinHash = await hashPin(newPin);
  await prisma.member.update({
    where: { id: session.memberId },
    data: { pinHash: newPinHash },
  });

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
