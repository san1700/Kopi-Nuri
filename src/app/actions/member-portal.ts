"use server";

import prisma from "@/lib/prisma";
import { normalizePhone } from "@/lib/phone";
import { getSettingNumber, SETTING_KEYS } from "@/lib/settings";
import { getMemberBalance, getMemberLevelInfo } from "@/lib/points";
import { generateMemberQrDataUrl } from "@/lib/qr";
import { sendTemplate } from "@/lib/whatsapp";
import { LedgerType, type MemberSegment } from "@prisma/client";
import {
  setMemberSession,
  getMemberSession,
  clearMemberSession,
  hashPin,
  verifyPin,
  checkRateLimit,
  recordFailedAttempt,
  clearLoginAttempts,
  generateOtp,
  verifyOtp,
} from "@/lib/member-auth";
import { revalidatePath } from "next/cache";
import { z } from "zod";

const MEMBER_SEGMENT_VALUES = [
  "MAHASISWA",
  "PELAJAR",
  "PEKERJA",
  "UMUM",
] as const satisfies readonly MemberSegment[];

const MemberSegmentSchema = z.enum(MEMBER_SEGMENT_VALUES, {
  message:
    "Kategori status wajib dipilih (Mahasiswa, Pelajar, Pekerja, atau Umum)",
});

const RegisterSchema = z.object({
  name: z.string().trim().min(2, "Nama minimal 2 karakter"),
  phone: z.string().trim().min(8, "Nomor HP minimal 8 digit"),
  email: z
    .string()
    .trim()
    .email("Format email tidak valid")
    .optional()
    .or(z.literal("")),
  pin: z
    .string()
    .min(6, "Kata sandi minimal 6 karakter")
    .max(64, "Kata sandi maksimal 64 karakter")
    .refine((val) => !/\s/.test(val), "Kata sandi tidak boleh mengandung spasi"),
  segment: MemberSegmentSchema,
  waOptIn: z.boolean().default(false),
  brandId: z.string().optional(),
  branchId: z.string().optional(),
});

async function resolveTargetBrandAndOutlet(input?: {
  brandId?: string;
  brandSlug?: string;
  branchId?: string;
}) {
  if (input?.branchId) {
    const branch = await prisma.branch.findUnique({
      where: { id: input.branchId },
      include: { brand: true },
    });
    if (branch) {
      return { brand: branch.brand, branch };
    }
  }

  if (input?.brandId) {
    const brand = await prisma.brand.findUnique({
      where: { id: input.brandId },
    });
    if (brand) {
      const branch = await prisma.branch.findFirst({
        where: { brandId: brand.id },
        orderBy: [{ isActive: "desc" }, { createdAt: "asc" }],
      });
      if (branch) return { brand, branch };
    }
  }

  if (input?.brandSlug) {
    const brand = await prisma.brand.findUnique({
      where: { slug: input.brandSlug },
    });
    if (brand) {
      const branch = await prisma.branch.findFirst({
        where: { brandId: brand.id },
        orderBy: [{ isActive: "desc" }, { createdAt: "asc" }],
      });
      if (branch) return { brand, branch };
    }
  }

  // Default pilot: Kopi Nuri Indonesia -> Kopi Nuri Concat
  const pilotBranch = await prisma.branch.findFirst({
    where: { isActive: true },
    orderBy: { createdAt: "asc" },
    include: { brand: true },
  });
  if (!pilotBranch) {
    throw new Error("Outlet aktif tidak ditemukan");
  }
  return { brand: pilotBranch.brand, branch: pilotBranch };
}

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

/**
 * Langkah 1 registrasi: validasi data dan kirim OTP (scoped ke brand)
 */
export async function requestMemberOtp(formData: FormData) {
  const rawData = {
    name: formData.get("name") as string,
    phone: formData.get("phone") as string,
    email: formData.get("email") as string,
    pin: formData.get("pin") as string,
    segment: formData.get("segment") as string,
    waOptIn: formData.get("waOptIn") === "true",
    brandId: (formData.get("brandId") as string) || undefined,
    branchId: (formData.get("branchId") as string) || undefined,
  };

  const validated = RegisterSchema.safeParse(rawData);
  if (!validated.success) {
    return {
      success: false,
      error: validated.error.issues[0].message,
    };
  }

  const { brand, branch } = await resolveTargetBrandAndOutlet({
    brandId: validated.data.brandId,
    branchId: validated.data.branchId,
  });

  const phone = normalizePhone(validated.data.phone);

  // Cek keunikan nomor HP per Brand
  const existing = await prisma.member.findUnique({
    where: { brandId_phone: { brandId: brand.id, phone } },
  });
  if (existing) {
    return {
      success: false,
      error: `Nomor HP ${phone} sudah terdaftar di ${brand.name}. Silakan login.`,
    };
  }

  const otpResult = await generateOtp(phone, brand.id);
  if (!otpResult.ok) {
    return {
      success: false,
      error: otpResult.error,
    };
  }

  // Opsional kirim OTP via WAGateway jika WA_SEND_OTP="true" dan mode live
  const shouldSendRealOtp =
    process.env.WA_SEND_OTP === "true" &&
    process.env.WA_DRY_RUN === "false" &&
    !brand.waDryRun;

  if (shouldSendRealOtp) {
    await sendTemplate(phone, "member_otp", [otpResult.otp], {
      brandId: brand.id,
      brandSlug: brand.slug,
      provider: brand.waProvider,
      baseUrl: brand.waBaseUrl,
      deviceId: brand.waDeviceId,
      dryRun: brand.waDryRun,
      customBody: `Kode OTP pendaftaran member ${brand.name} Anda adalah *${otpResult.otp}*. Berlaku 5 menit. Jangan bagikan kode ini kepada siapa pun.`,
    });
  }

  return {
    success: true,
    phone,
    brandId: brand.id,
    branchId: branch.id,
    simulatedOtp: shouldSendRealOtp ? undefined : otpResult.otp,
    message: `Kode OTP telah dikirim ke ${phone}`,
  };
}

/**
 * Langkah 2 registrasi: verifikasi OTP dan buat akun member (terikat Brand + Outlet)
 */
export async function verifyOtpAndRegister(formData: FormData) {
  const phone = normalizePhone((formData.get("phone") as string) || "");
  const otp = formData.get("otp") as string;
  const name = formData.get("name") as string;
  const email = formData.get("email") as string;
  const pin = formData.get("pin") as string;
  const rawSegment = formData.get("segment") as string;
  const waOptIn = formData.get("waOptIn") === "true";
  const reqBrandId = (formData.get("brandId") as string) || undefined;
  const reqBranchId = (formData.get("branchId") as string) || undefined;

  if (!phone || !otp || !name || !pin) {
    return { success: false, error: "Data tidak lengkap" };
  }

  if (pin.length < 6 || pin.length > 64 || /\s/.test(pin)) {
    return {
      success: false,
      error: "Kata sandi minimal 6 karakter dan tanpa spasi",
    };
  }

  const parsedSegment = MemberSegmentSchema.safeParse(rawSegment);
  if (!parsedSegment.success) {
    return {
      success: false,
      error: "Kategori status wajib dipilih (Mahasiswa, Pelajar, Pekerja, atau Umum)",
    };
  }

  const { brand, branch } = await resolveTargetBrandAndOutlet({
    brandId: reqBrandId,
    branchId: reqBranchId,
  });

  const otpCheck = await verifyOtp(phone, otp, brand.id);
  if (!otpCheck.valid) {
    return {
      success: false,
      error:
        otpCheck.error ||
        "Kode OTP tidak valid atau sudah kadaluarsa. Silakan minta kode baru.",
    };
  }

  const existing = await prisma.member.findUnique({
    where: { brandId_phone: { brandId: brand.id, phone } },
  });
  if (existing) {
    return {
      success: false,
      error: `Nomor HP ${phone} sudah terdaftar di ${brand.name}.`,
    };
  }

  const signupBonus = await getSettingNumber(
    SETTING_KEYS.SIGNUP_BONUS,
    brand.id
  ).catch(() => 10);

  let attempts = 0;
  while (attempts < 5) {
    attempts++;
    const members = await prisma.member.findMany({
      where: { brandId: brand.id, code: { startsWith: "MBR-" } },
      select: { code: true },
    });
    let maxNum = 0;
    for (const m of members) {
      const match = /^MBR-(\d+)$/.exec(m.code);
      if (match) {
        const n = parseInt(match[1], 10);
        if (n > maxNum) maxNum = n;
      }
    }
    const code = `MBR-${String(maxNum + 1).padStart(6, "0")}`;

    try {
      const pinHash = await hashPin(pin);
      const now = new Date();

      const member = await prisma.$transaction(async (tx) => {
        const m = await tx.member.create({
          data: {
            brandId: brand.id,
            branchId: branch.id,
            code,
            name: name.trim(),
            phone,
            email: email?.trim() || null,
            pinHash,
            source: "SELF",
            segment: parsedSegment.data,
            isActive: true,
            waOptIn,
            waOptInAt: waOptIn ? now : null,
          },
        });

        if (signupBonus > 0) {
          await tx.pointLedger.create({
            data: {
              brandId: brand.id,
              branchId: branch.id,
              memberId: m.id,
              points: signupBonus,
              type: "BONUS",
              note: `Bonus pendaftaran mandiri (${signupBonus} poin)`,
            },
          });
        }

        return m;
      });

      await setMemberSession({
        memberId: member.id,
        memberCode: member.code,
        brandId: brand.id,
        branchId: branch.id,
      });

      return {
        success: true,
        member: {
          id: member.id,
          code: member.code,
          name: member.name,
          brandId: brand.id,
          branchId: branch.id,
        },
        bonusPoints: signupBonus,
      };
    } catch (err: unknown) {
      const error = err as { code?: string };
      if (error?.code === "P2002" && attempts < 5) continue;
      throw err;
    }
  }

  return { success: false, error: "Gagal membuat akun. Silakan coba lagi." };
}

/**
 * Login member dengan HP + PIN per Brand
 */
export async function loginMember(formData: FormData) {
  const rawPhone = formData.get("phone") as string;
  const pin = formData.get("pin") as string;
  const reqBrandId = (formData.get("brandId") as string) || undefined;
  const reqBrandSlug = (formData.get("brandSlug") as string) || undefined;

  if (!rawPhone || !pin) {
    return { success: false, error: "Nomor HP dan kata sandi wajib diisi" };
  }

  const { brand } = await resolveTargetBrandAndOutlet({
    brandId: reqBrandId,
    brandSlug: reqBrandSlug,
  });

  const phone = normalizePhone(rawPhone);

  const rateCheck = await checkRateLimit(phone, brand.id);
  if (!rateCheck.allowed) {
    const remainingMin = Math.ceil((rateCheck.remainingMs ?? 0) / 60000);
    return {
      success: false,
      error: `Terlalu banyak percobaan. Coba lagi dalam ${remainingMin} menit.`,
    };
  }

  const member = await prisma.member.findUnique({
    where: { brandId_phone: { brandId: brand.id, phone } },
  });

  if (!member || !member.isActive) {
    await recordFailedAttempt(phone, brand.id);
    return {
      success: false,
      error: "Nomor HP tidak terdaftar atau akun dinonaktifkan.",
    };
  }

  if (!member.pinHash) {
    return {
      success: false,
      error: "Akun ini belum memiliki kata sandi. Hubungi kasir.",
    };
  }

  const pinValid = await verifyPin(pin, member.pinHash);
  if (!pinValid) {
    await recordFailedAttempt(phone, brand.id);
    return {
      success: false,
      error: "Kata sandi salah. Periksa kembali kata sandi Anda.",
    };
  }

  await clearLoginAttempts(phone, brand.id);
  await setMemberSession({
    memberId: member.id,
    memberCode: member.code,
    brandId: member.brandId,
    branchId: member.branchId,
  });

  return {
    success: true,
    member: { id: member.id, code: member.code, name: member.name },
  };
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

  const current = await prisma.member.findUnique({
    where: { id: session.memberId },
    select: { waOptIn: true },
  });

  const now = new Date();
  await prisma.member.update({
    where: { id: session.memberId },
    data: {
      name,
      email: email || null,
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
