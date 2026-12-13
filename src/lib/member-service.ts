import prisma from "@/lib/prisma";
import { normalizePhone } from "@/lib/phone";
import type { AuthenticatedStaff } from "@/lib/auth-guard";
import { getSettingNumber, SETTING_KEYS } from "@/lib/settings";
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
  const name = input.name?.trim();
  if (!name || name.length < 2) {
    return { success: false, error: "Nama minimal 2 karakter" };
  }

  const rawPhone = input.phone?.trim() ?? "";
  const normalizedPhone = normalizePhone(rawPhone);
  if (!rawPhone || normalizedPhone.length < 8) {
    return { success: false, error: "Nomor WhatsApp minimal 8 digit" };
  }

  const parsedSegment = MemberSegmentSchema.safeParse(input.segment);
  if (!parsedSegment.success) {
    return {
      success: false,
      error: parsedSegment.error.issues[0].message,
    };
  }

  const current = await prisma.member.findUnique({
    where: { id: memberId },
    select: { id: true, brandId: true, waOptIn: true },
  });
  if (!current) {
    return { success: false, error: "Member tidak ditemukan" };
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
      segment: parsedSegment.data,
      waOptIn: input.waOptIn,
      waOptInAt: input.waOptIn && !current.waOptIn ? now : undefined,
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

/**
 * Generate kode member berurutan per brand: MBR-000001
 */
async function getNextMemberCode(brandId: string): Promise<string> {
  const lastMember = await prisma.member.findFirst({
    where: {
      brandId,
      code: { startsWith: "MBR-" },
    },
    orderBy: { code: "desc" },
    select: { code: true },
  });

  if (!lastMember) {
    return "MBR-000001";
  }

  const numPart = parseInt(lastMember.code.replace("MBR-", ""), 10);
  const nextNum = isNaN(numPart) ? 1 : numPart + 1;
  return `MBR-${String(nextNum).padStart(6, "0")}`;
}

/**
 * Buat Member Baru oleh SM (wajib email Google valid & unik per Brand)
 */
export async function createMemberBySM(
  user: AuthenticatedStaff,
  data: MemberFormData
) {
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

  let attempts = 0;
  const maxAttempts = 5;

  while (attempts < maxAttempts) {
    attempts++;
    const code = await getNextMemberCode(brandId);

    try {
      const member = await prisma.$transaction(async (tx) => {
        const created = await tx.member.create({
          data: {
            brandId,
            branchId: branch.id,
            code,
            name: validated.name,
            phone: normalizedPhone,
            email: normalizedEmail,
            source: "SM",
            isActive: true,
            waOptIn: validated.waOptIn,
            waOptInAt: validated.waOptIn ? new Date() : null,
          },
        });

        if (signupBonus > 0) {
          await tx.pointLedger.create({
            data: {
              brandId,
              branchId: branch.id,
              memberId: created.id,
              points: signupBonus,
              type: "BONUS",
              note: `Bonus pendaftaran member baru (${signupBonus} poin)`,
              createdById: user.id,
            },
          });
        }

        return created;
      });

      return { success: true as const, member };
    } catch (err: unknown) {
      const error = err as { code?: string; message?: string };
      if (error?.code === "P2002" && attempts < maxAttempts) {
        continue;
      }
      throw new Error(error?.message || "Gagal membuat member");
    }
  }

  throw new Error("Gagal mengalokasikan kode member. Silakan coba lagi.");
}

/**
 * Update Member oleh SM (wajib email Google valid & unik per Brand)
 */
export async function updateMemberBySM(
  user: AuthenticatedStaff,
  id: string,
  data: MemberFormData
) {
  const existingMember = await prisma.member.findUnique({
    where: { id },
    select: { id: true, brandId: true, branchId: true },
  });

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

  const updated = await prisma.member.update({
    where: { id },
    data: {
      name: validated.name,
      phone: normalizedPhone,
      email: normalizedEmail,
      waOptIn: validated.waOptIn,
    },
  });

  return { success: true as const, member: updated };
}
