import prisma from "@/lib/prisma";
import { normalizePhone } from "@/lib/phone";
import { maskEmailAddress } from "@/lib/email";
import { getSettingNumber, SETTING_KEYS } from "@/lib/settings";
import { type MemberSegment } from "@prisma/client";
import { z } from "zod";

const MEMBER_SEGMENT_VALUES = [
  "MAHASISWA",
  "PELAJAR",
  "PEKERJA",
  "UMUM",
] as const satisfies readonly MemberSegment[];

const OnboardingInputSchema = z.object({
  brandId: z.string().trim().min(1, "Brand wajib dipilih"),
  email: z
    .string()
    .trim()
    .min(1, "Email Google tidak ditemukan")
    .email("Format email tidak valid")
    .transform((v) => v.toLowerCase()),
  name: z.string().trim().min(2, "Nama minimal 2 karakter"),
  phone: z
    .string()
    .trim()
    .min(1, "Nomor WhatsApp wajib diisi")
    .refine(
      (v) => v.replace(/\D/g, "").length >= 8,
      "Nomor WhatsApp minimal 8 digit"
    ),
  segment: z.enum(MEMBER_SEGMENT_VALUES, {
    message:
      "Kategori status wajib dipilih (Mahasiswa, Pelajar, Pekerja, atau Umum)",
  }),
  branchId: z.string().trim().optional(),
  acceptedTerms: z.literal(true, {
    message:
      "Anda wajib menyetujui Syarat & Ketentuan Program Poin serta Kebijakan Privasi",
  }),
  waOptIn: z.boolean().default(false),
});

export interface CompleteMemberOnboardingInput {
  brandId: string;
  email: string;
  name: string;
  phone: string;
  segment: MemberSegment | string;
  branchId?: string;
  acceptedTerms: boolean;
  waOptIn?: boolean;
}

export type CompleteMemberOnboardingResult =
  | {
      success: true;
      alreadyRegistered?: boolean;
      member: {
        id: string;
        code: string;
        name: string;
        brandId: string;
        branchId: string;
      };
      bonusPoints: number;
    }
  | {
      success: false;
      error: string;
    };

/**
 * Ambil data Brand dan daftar Outlet aktif untuk halaman Lengkapi Profil Member
 */
export async function getOnboardingBrandAndBranches(brandId: string) {
  return prisma.brand.findUnique({
    where: { id: brandId },
    select: {
      id: true,
      slug: true,
      name: true,
      logoUrl: true,
      primaryColor: true,
      isActive: true,
      branches: {
        where: { isActive: true },
        orderBy: { name: "asc" },
        select: {
          id: true,
          slug: true,
          name: true,
        },
      },
    },
  });
}

function buildPhoneConflictError(existingEmail: string | null): string {
  if (existingEmail) {
    const masked = maskEmailAddress(existingEmail);
    return `Nomor WA ini sudah terdaftar dengan akun lain (${masked}). Silakan masuk dengan akun Google tersebut, atau hubungi kasir/Store Manager jika ingin memindahkan nomor WA.`;
  }
  return "Nomor WA ini sudah terdaftar dengan akun lain. Silakan hubungi kasir/Store Manager jika ingin memindahkan nomor WA.";
}

/**
 * Selesaikan onboarding member baru via Google OAuth:
 * validasi input, cek bentrok nomor WA per Brand, buat Member + PointLedger BONUS dalam satu transaksi.
 */
export async function completeMemberOnboarding(
  input: CompleteMemberOnboardingInput
): Promise<CompleteMemberOnboardingResult> {
  const parsed = OnboardingInputSchema.safeParse({
    ...input,
    waOptIn: input.waOptIn ?? false,
  });

  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0].message,
    };
  }

  const { brandId, email, name, segment, branchId, waOptIn } = parsed.data;
  const phone = normalizePhone(parsed.data.phone);
  if (phone.length < 8) {
    return {
      success: false,
      error: "Nomor WhatsApp minimal 8 digit",
    };
  }

  const brand = await getOnboardingBrandAndBranches(brandId);
  if (!brand || !brand.isActive) {
    return {
      success: false,
      error: "Brand tidak ditemukan atau sedang tidak aktif",
    };
  }

  if (brand.branches.length === 0) {
    return {
      success: false,
      error: "Outlet aktif tidak ditemukan untuk brand ini",
    };
  }

  let targetBranch = brand.branches[0];
  if (brand.branches.length === 1) {
    if (branchId && branchId !== targetBranch.id) {
      return {
        success: false,
        error: "Outlet yang dipilih tidak valid untuk brand ini",
      };
    }
  } else {
    if (!branchId) {
      return {
        success: false,
        error: "Pilih outlet asal pendaftaran",
      };
    }
    const matched = brand.branches.find((b) => b.id === branchId);
    if (!matched) {
      return {
        success: false,
        error: "Outlet yang dipilih tidak valid atau tidak aktif",
      };
    }
    targetBranch = matched;
  }

  // Idempotensi jika email sudah terdaftar pada Brand yang sama (mis. double-submit)
  const existingByEmail = await prisma.member.findUnique({
    where: { brandId_email: { brandId, email } },
    select: {
      id: true,
      code: true,
      name: true,
      brandId: true,
      branchId: true,
      isActive: true,
    },
  });

  if (existingByEmail) {
    if (!existingByEmail.isActive) {
      return {
        success: false,
        error:
          "Akun member Anda sedang dinonaktifkan. Hubungi kasir atau Store Manager.",
      };
    }
    return {
      success: true,
      alreadyRegistered: true,
      member: {
        id: existingByEmail.id,
        code: existingByEmail.code,
        name: existingByEmail.name,
        brandId: existingByEmail.brandId,
        branchId: existingByEmail.branchId,
      },
      bonusPoints: 0,
    };
  }

  // Tolak jika nomor WA sudah terdaftar atas akun lain di Brand yang sama (tanpa merge/overwrite)
  const existingByPhone = await prisma.member.findUnique({
    where: { brandId_phone: { brandId, phone } },
    select: { id: true, email: true },
  });

  if (existingByPhone) {
    return {
      success: false,
      error: buildPhoneConflictError(existingByPhone.email),
    };
  }

  const signupBonus = await getSettingNumber(
    SETTING_KEYS.SIGNUP_BONUS,
    brandId
  ).catch(() => 10);

  let attempts = 0;
  while (attempts < 5) {
    attempts++;
    const members = await prisma.member.findMany({
      where: { brandId, code: { startsWith: "MBR-" } },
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
      const now = new Date();
      const member = await prisma.$transaction(async (tx) => {
        const created = await tx.member.create({
          data: {
            brandId,
            branchId: targetBranch.id,
            code,
            name,
            phone,
            email,
            pinHash: null,
            source: "SELF",
            segment,
            isActive: true,
            waOptIn,
            waOptInAt: waOptIn ? now : null,
            termsAcceptedAt: now,
          },
        });

        if (signupBonus > 0) {
          await tx.pointLedger.create({
            data: {
              brandId,
              branchId: targetBranch.id,
              memberId: created.id,
              points: signupBonus,
              type: "BONUS",
              note: `Bonus pendaftaran mandiri (${signupBonus} poin)`,
            },
          });
        }

        return created;
      });

      return {
        success: true,
        member: {
          id: member.id,
          code: member.code,
          name: member.name,
          brandId: member.brandId,
          branchId: member.branchId,
        },
        bonusPoints: signupBonus,
      };
    } catch (err: unknown) {
      const error = err as { code?: string; meta?: { target?: string[] } };
      if (error?.code === "P2002") {
        const target = error.meta?.target ?? [];
        if (target.includes("phone")) {
          const racePhone = await prisma.member.findUnique({
            where: { brandId_phone: { brandId, phone } },
            select: { email: true },
          });
          return {
            success: false,
            error: buildPhoneConflictError(racePhone?.email ?? null),
          };
        }
        if (target.includes("email")) {
          const raceEmail = await prisma.member.findUnique({
            where: { brandId_email: { brandId, email } },
            select: {
              id: true,
              code: true,
              name: true,
              brandId: true,
              branchId: true,
              isActive: true,
            },
          });
          if (raceEmail?.isActive) {
            return {
              success: true,
              alreadyRegistered: true,
              member: {
                id: raceEmail.id,
                code: raceEmail.code,
                name: raceEmail.name,
                brandId: raceEmail.brandId,
                branchId: raceEmail.branchId,
              },
              bonusPoints: 0,
            };
          }
        }
        if (attempts < 5) continue;
      }
      throw err;
    }
  }

  return {
    success: false,
    error: "Gagal menyimpan profil member. Silakan coba lagi.",
  };
}
