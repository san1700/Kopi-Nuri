import prisma from "@/lib/prisma";
import { normalizePhone } from "@/lib/phone";
import type { AuthenticatedStaff } from "@/lib/auth-guard";
import { getSettingNumber, SETTING_KEYS } from "@/lib/settings";
import {
  getMemberBalance,
  getMemberLevelInfo,
  getTopMembersByBrand,
} from "@/lib/points";
import { generateMemberQrDataUrl } from "@/lib/qr";
import { type MemberSegment } from "@prisma/client";
import { z } from "zod";

export const MEMBER_SEGMENT_VALUES = [
  "MAHASISWA",
  "PELAJAR",
  "PEKERJA",
  "UMUM",
] as const satisfies readonly MemberSegment[];

export const MemberSegmentSchema = z.enum(MEMBER_SEGMENT_VALUES, {
  message:
    "Kategori status wajib dipilih (Mahasiswa, Pelajar, Pekerja, atau Umum)",
});

export const UpdateMemberProfileSchema = z.object({
  name: z.string().trim().min(2, "Nama minimal 2 karakter"),
  phone: z
    .string()
    .trim()
    .min(1, "Nomor WhatsApp wajib diisi")
    .transform((v) => normalizePhone(v))
    .refine((v) => v.length >= 8, "Nomor WhatsApp minimal 8 digit"),
  segment: MemberSegmentSchema,
  waOptIn: z.boolean(),
});

export interface UpdateMemberProfileInput {
  name: string;
  phone: string;
  segment: MemberSegment | string;
  waOptIn: boolean;
}

/**
 * Perbarui profil member (email Google selalu dikunci / diabaikan dari input klien).
 */
export async function updateMemberProfileForMember(
  memberId: string,
  input: UpdateMemberProfileInput
): Promise<{ success: true } | { success: false; error: string }> {
  const parsed = UpdateMemberProfileSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0].message,
    };
  }

  const { name, phone: normalizedPhone, segment, waOptIn } = parsed.data;

  const current = await prisma.member.findUnique({
    where: { id: memberId },
    select: { id: true, brandId: true, waOptIn: true, isActive: true },
  });
  if (!current || !current.isActive) {
    return {
      success: false,
      error: "Akun member tidak ditemukan atau sedang dinonaktifkan",
    };
  }

  // Cek keunikan nomor HP per Brand (kecuali member ini sendiri)
  const phoneConflict = await prisma.member.findFirst({
    where: {
      brandId: current.brandId,
      phone: normalizedPhone,
      NOT: { id: memberId },
    },
    select: { id: true },
  });
  if (phoneConflict) {
    return {
      success: false,
      error: `Nomor WhatsApp ${normalizedPhone} sudah terdaftar di brand ini. Gunakan nomor lain.`,
    };
  }

  const now = new Date();
  await prisma.member.update({
    where: { id: memberId },
    data: {
      name,
      phone: normalizedPhone,
      segment,
      waOptIn,
      waOptInAt: waOptIn && !current.waOptIn ? now : undefined,
    },
  });

  return { success: true };
}

export const MemberSchema = z.object({
  name: z.string().trim().min(2, "Nama minimal 2 karakter"),
  phone: z.string().trim().min(8, "Nomor HP minimal 8 digit"),
  email: z
    .string()
    .trim()
    .min(1, "Email Google wajib diisi")
    .email("Format email tidak valid"),
  waOptIn: z.boolean().default(false),
  branchId: z.string().optional(),
});

export type MemberFormData = z.infer<typeof MemberSchema>;

function parseMemberFormData(data: MemberFormData): MemberFormData {
  const parsed = MemberSchema.safeParse(data);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0].message);
  }
  return parsed.data;
}

export interface MemberCodeReader {
  findMany(args: {
    where: {
      brandId: string;
      code: { startsWith: string };
    };
    select: { code: true };
  }): PromiseLike<Array<{ code: string }>>;
}

/**
 * Generate kode member berurutan per brand: MBR-000001
 */
export async function getNextMemberCode(
  brandId: string,
  memberReader: MemberCodeReader = prisma.member
): Promise<string> {
  const members = await memberReader.findMany({
    where: {
      brandId,
      code: { startsWith: "MBR-" },
    },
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
  return `MBR-${String(maxNum + 1).padStart(6, "0")}`;
}

export interface CreateMemberWithBonusParams {
  brandId: string;
  branchId: string;
  name: string;
  phone: string;
  email: string;
  source: "SM" | "SELF";
  segment?: MemberSegment;
  pinHash?: string | null;
  waOptIn: boolean;
  waOptInAt?: Date | null;
  termsAcceptedAt?: Date | null;
  signupBonus: number;
  bonusNote: string;
  createdById?: string;
  maxAttempts?: number;
}

/**
 * Buat member baru beserta bonus poin pendaftaran dalam satu transaksi atomik
 * dengan retry otomatis jika terjadi bentrok kode MBR-XXXXXX (P2002).
 */
export async function createMemberWithBonus(
  params: CreateMemberWithBonusParams
) {
  const maxAttempts = params.maxAttempts ?? 5;
  let attempts = 0;

  while (attempts < maxAttempts) {
    attempts++;
    const code = await getNextMemberCode(params.brandId);

    try {
      return await prisma.$transaction(async (tx) => {
        const created = await tx.member.create({
          data: {
            brandId: params.brandId,
            branchId: params.branchId,
            code,
            name: params.name,
            phone: params.phone,
            email: params.email,
            source: params.source,
            ...(params.segment !== undefined
              ? { segment: params.segment }
              : {}),
            ...(params.pinHash !== undefined
              ? { pinHash: params.pinHash }
              : {}),
            isActive: true,
            waOptIn: params.waOptIn,
            waOptInAt: params.waOptInAt ?? null,
            ...(params.termsAcceptedAt !== undefined
              ? { termsAcceptedAt: params.termsAcceptedAt }
              : {}),
          },
        });

        if (params.signupBonus > 0) {
          await tx.pointLedger.create({
            data: {
              brandId: params.brandId,
              branchId: params.branchId,
              memberId: created.id,
              points: params.signupBonus,
              type: "BONUS",
              note: params.bonusNote,
              ...(params.createdById
                ? { createdById: params.createdById }
                : {}),
            },
          });
        }

        return created;
      });
    } catch (err: unknown) {
      const error = err as { code?: string; meta?: { target?: string[] } };
      const target = error?.meta?.target ?? [];
      const isPhoneOrEmailConflict =
        target.includes("phone") || target.includes("email");
      if (
        error?.code === "P2002" &&
        !isPhoneOrEmailConflict &&
        attempts < maxAttempts
      ) {
        continue;
      }
      throw err;
    }
  }

  throw new Error("Gagal mengalokasikan kode member. Silakan coba lagi.");
}

/**
 * Buat Member Baru oleh SM (wajib email Google valid & unik per Brand)
 */
export async function createMemberBySM(
  user: AuthenticatedStaff,
  data: MemberFormData
) {
  const dbActor = await prisma.user.findUnique({
    where: { id: user.id },
    select: { id: true, role: true, isActive: true, branchId: true },
  });
  if (!dbActor || !dbActor.isActive || dbActor.role !== "SM") {
    throw new Error("Akses ditolak: akun Store Manager (SM) tidak aktif");
  }

  const validated = parseMemberFormData(data);
  const normalizedPhone = normalizePhone(validated.phone);
  const normalizedEmail = validated.email.toLowerCase();

  if (!user.branchId) {
    throw new Error("Akun SM belum terikat ke outlet");
  }
  if (validated.branchId && validated.branchId !== user.branchId) {
    throw new Error("Akses ditolak: Anda tidak dapat mengakses data outlet lain");
  }
  const targetBranchId = user.branchId;

  const branch = await prisma.branch.findUnique({
    where: { id: targetBranchId },
    select: { id: true, brandId: true },
  });
  if (!branch) throw new Error("Outlet tidak ditemukan");

  const brandId = branch.brandId;

  const existingPhone = await prisma.member.findUnique({
    where: { brandId_phone: { brandId, phone: normalizedPhone } },
    select: { name: true },
  });
  if (existingPhone) {
    throw new Error(
      `Nomor HP ${normalizedPhone} sudah terdaftar di brand ini atas nama ${existingPhone.name}`
    );
  }

  const existingEmail = await prisma.member.findUnique({
    where: { brandId_email: { brandId, email: normalizedEmail } },
    select: { name: true },
  });
  if (existingEmail) {
    throw new Error(
      `Email Google ${normalizedEmail} sudah terdaftar di brand ini atas nama ${existingEmail.name}`
    );
  }

  const signupBonus = await getSettingNumber(
    SETTING_KEYS.SIGNUP_BONUS,
    brandId
  ).catch(() => 10);

  try {
    const member = await createMemberWithBonus({
      brandId,
      branchId: branch.id,
      name: validated.name,
      phone: normalizedPhone,
      email: normalizedEmail,
      source: "SM",
      waOptIn: validated.waOptIn,
      waOptInAt: validated.waOptIn ? new Date() : null,
      signupBonus,
      bonusNote: `Bonus pendaftaran member baru (${signupBonus} poin)`,
      createdById: user.id,
    });

    return { success: true as const, member };
  } catch (err: unknown) {
    const error = err as { message?: string };
    throw new Error(error?.message || "Gagal membuat member");
  }
}

/**
 * Update Member oleh SM (wajib email Google valid & unik per Brand)
 */
export async function updateMemberBySM(
  user: AuthenticatedStaff,
  id: string,
  data: MemberFormData
) {
  const [dbActor, existingMember] = await Promise.all([
    prisma.user.findUnique({
      where: { id: user.id },
      select: { id: true, role: true, isActive: true },
    }),
    prisma.member.findUnique({
      where: { id },
      select: { id: true, brandId: true, branchId: true, email: true },
    }),
  ]);

  if (!dbActor || !dbActor.isActive || (dbActor.role !== "SM" && dbActor.role !== "GM")) {
    throw new Error("Akses ditolak: akun staf tidak aktif");
  }

  if (!existingMember) {
    throw new Error("Member tidak ditemukan");
  }

  if (
    user.role !== "GM" &&
    (!user.branchId || existingMember.branchId !== user.branchId)
  ) {
    throw new Error(
      "Akses ditolak: Anda tidak memiliki izin mengakses data outlet lain"
    );
  }
  if (
    user.role !== "GM" &&
    (!user.brandId || existingMember.brandId !== user.brandId)
  ) {
    throw new Error(
      "Akses ditolak: Anda tidak memiliki izin mengakses data brand lain"
    );
  }

  const validated = parseMemberFormData(data);
  const normalizedPhone = normalizePhone(validated.phone);
  const normalizedEmail = validated.email.toLowerCase();

  const phoneConflict = await prisma.member.findFirst({
    where: {
      brandId: existingMember.brandId,
      phone: normalizedPhone,
      NOT: { id },
    },
    select: { name: true },
  });
  if (phoneConflict) {
    throw new Error(
      `Nomor HP ${normalizedPhone} sudah digunakan oleh member lain (${phoneConflict.name})`
    );
  }

  const emailConflict = await prisma.member.findFirst({
    where: {
      brandId: existingMember.brandId,
      email: normalizedEmail,
      NOT: { id },
    },
    select: { name: true },
  });
  if (emailConflict) {
    throw new Error(
      `Email Google ${normalizedEmail} sudah digunakan oleh member lain (${emailConflict.name})`
    );
  }

  const emailChanged =
    (existingMember.email?.trim().toLowerCase() ?? "") !== normalizedEmail;

  const updated = await prisma.member.update({
    where: { id },
    data: {
      name: validated.name,
      phone: normalizedPhone,
      email: normalizedEmail,
      waOptIn: validated.waOptIn,
      ...(emailChanged ? { tokenVersion: { increment: 1 } } : {}),
    },
  });

  return { success: true as const, member: updated };
}

/**
 * Ambil data beranda member aktif beserta peringkat Top 5 member pada Brand yang sama
 */
export async function getMemberHomeData(memberId: string) {
  const member = await prisma.member.findUnique({
    where: { id: memberId },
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
    return null;
  }

  const [balance, levelInfo, qrDataUrl, topMembers, recentLedger] =
    await Promise.all([
      getMemberBalance(member.id),
      getMemberLevelInfo(member.id, member.brandId),
      generateMemberQrDataUrl(member.code),
      getTopMembersByBrand(member.brandId, 5),
      prisma.pointLedger.findMany({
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
      }),
    ]);

  return {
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
    topMembers,
    recentLedger,
  };
}
