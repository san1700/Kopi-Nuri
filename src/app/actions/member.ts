"use server";

import prisma from "@/lib/prisma";
import {
  requireStaff,
  requireSM,
  resolveBrandScope,
  resolveBranchScope,
  assertOutletAccess,
} from "@/lib/auth-guard";
import { normalizePhone } from "@/lib/phone";
import { getSettingNumber, SETTING_KEYS } from "@/lib/settings";
import { getMemberBalance, getMemberLevel } from "@/lib/points";
import { generateMemberQrDataUrl } from "@/lib/qr";
import { z } from "zod";
import { revalidatePath } from "next/cache";

export { generateMemberQrDataUrl };

const MemberSchema = z.object({
  name: z.string().trim().min(2, "Nama minimal 2 karakter"),
  phone: z.string().trim().min(8, "Nomor HP minimal 8 digit"),
  email: z
    .string()
    .trim()
    .min(1, "Alamat email wajib diisi untuk pemulihan kata sandi")
    .email("Format email tidak valid"),
  waOptIn: z.boolean().default(false),
  branchId: z.string().optional(),
});

export type MemberFormData = z.infer<typeof MemberSchema>;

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
 * Buat Member Baru (hanya SM untuk outletnya sendiri; GM hanya lihat saja)
 * - Nomor HP unik per Brand
 */
export async function createMember(data: MemberFormData) {
  const user = await requireSM();
  const validated = MemberSchema.parse(data);
  const normalizedPhone = normalizePhone(validated.phone);

  const targetBranchId = resolveBranchScope(user, validated.branchId);
  if (!targetBranchId) {
    throw new Error("Akun SM belum terikat ke outlet");
  }

  const branch = await prisma.branch.findUnique({
    where: { id: targetBranchId },
    select: { id: true, brandId: true },
  });
  if (!branch) throw new Error("Outlet tidak ditemukan");

  const brandId = branch.brandId;

  const existingPhone = await prisma.member.findUnique({
    where: { brandId_phone: { brandId, phone: normalizedPhone } },
  });

  if (existingPhone) {
    throw new Error(
      `Nomor HP ${normalizedPhone} sudah terdaftar di brand ini atas nama ${existingPhone.name}`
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
      const result = await prisma.$transaction(async (tx) => {
        const member = await tx.member.create({
          data: {
            brandId,
            branchId: branch.id,
            code,
            name: validated.name,
            phone: normalizedPhone,
            email: validated.email.toLowerCase(),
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
              memberId: member.id,
              points: signupBonus,
              type: "BONUS",
              note: `Bonus pendaftaran member baru (${signupBonus} poin)`,
              createdById: user.id,
            },
          });
        }

        return member;
      });

      revalidatePath("/admin/member");
      return { success: true, member: result };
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
 * Update Member (hanya SM untuk outlet sendiri; GM bersifat lihat saja)
 */
export async function updateMember(id: string, data: MemberFormData) {
  const user = await requireSM();
  const existingMember = await prisma.member.findUnique({
    where: { id },
    select: { id: true, brandId: true, branchId: true },
  });

  if (!existingMember) {
    throw new Error("Member tidak ditemukan");
  }

  assertOutletAccess(user, existingMember.branchId, existingMember.brandId);

  const validated = MemberSchema.parse(data);
  const normalizedPhone = normalizePhone(validated.phone);

  const phoneConflict = await prisma.member.findFirst({
    where: {
      brandId: existingMember.brandId,
      phone: normalizedPhone,
      NOT: { id },
    },
  });

  if (phoneConflict) {
    throw new Error(
      `Nomor HP ${normalizedPhone} sudah digunakan oleh member lain (${phoneConflict.name})`
    );
  }

  const updated = await prisma.member.update({
    where: { id },
    data: {
      name: validated.name,
      phone: normalizedPhone,
      email: validated.email.toLowerCase(),
      waOptIn: validated.waOptIn,
    },
  });

  revalidatePath("/admin/member");
  return { success: true, member: updated };
}

/**
 * Toggle Status Aktif / Nonaktif Member (hanya SM untuk outlet sendiri; GM bersifat lihat saja)
 */
export async function toggleMemberActive(id: string) {
  const user = await requireSM();

  const member = await prisma.member.findUnique({
    where: { id },
    select: { isActive: true, brandId: true, branchId: true },
  });

  if (!member) {
    throw new Error("Member tidak ditemukan");
  }

  assertOutletAccess(user, member.branchId, member.brandId);

  const updated = await prisma.member.update({
    where: { id },
    data: {
      isActive: !member.isActive,
    },
  });

  revalidatePath("/admin/member");
  return { success: true, isActive: updated.isActive };
}

/**
 * Ambil daftar member dengan paginasi & scoping Brand/Outlet:
 * - GM: opsional filter brandId / branchId
 * - SM: terkunci ke outlet sendiri (branchId)
 * - CASHIER: terkunci ke brand outlet sendiri
 */
export async function getMembersList(params: {
  search?: string;
  page?: number;
  limit?: number;
  brandId?: string;
  branchId?: string;
}) {
  const user = await requireStaff();

  const search = params.search?.trim();
  const page = Math.max(1, params.page || 1);
  const limit = Math.min(50, Math.max(1, params.limit || 10));
  const skip = (page - 1) * limit;

  const andConditions: Record<string, unknown>[] = [];

  if (user.role === "GM") {
    if (params.brandId && params.brandId !== "ALL") {
      andConditions.push({ brandId: params.brandId });
    }
    if (params.branchId && params.branchId !== "ALL") {
      andConditions.push({ branchId: params.branchId });
    }
  } else if (user.role === "SM") {
    const scopedBranchId = resolveBranchScope(user, params.branchId);
    const scopedBrandId = resolveBrandScope(user, params.brandId);
    andConditions.push({ brandId: scopedBrandId });
    // Sesuai BRD v1.3/v1.4: SM melihat member yang terdaftar ATAU pernah bertransaksi/menukar poin di outletnya
    andConditions.push({
      OR: [
        { branchId: scopedBranchId },
        { transactions: { some: { branchId: scopedBranchId, isVoided: false } } },
        { redemptions: { some: { branchId: scopedBranchId } } },
      ],
    });
  } else {
    andConditions.push({ brandId: resolveBrandScope(user, params.brandId) });
    if (params.branchId) {
      andConditions.push({ branchId: resolveBranchScope(user, params.branchId) });
    }
  }

  if (search) {
    const normalizedPhoneSearch = search.replace(/\D/g, "");
    andConditions.push({
      OR: [
        { name: { contains: search, mode: "insensitive" } },
        { code: { contains: search.toUpperCase() } },
        ...(normalizedPhoneSearch.length >= 3
          ? [{ phone: { contains: normalizedPhoneSearch } }]
          : [{ phone: { contains: search } }]),
      ],
    });
  }

  const whereClause: Record<string, unknown> =
    andConditions.length > 0 ? { AND: andConditions } : {};

  const [totalCount, members] = await Promise.all([
    prisma.member.count({ where: whereClause }),
    prisma.member.findMany({
      where: whereClause,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
      include: {
        branch: { select: { id: true, name: true } },
        brand: { select: { id: true, name: true, slug: true, logoUrl: true, primaryColor: true } },
        _count: {
          select: { transactions: true },
        },
      },
    }),
  ]);

  const enrichedMembers = await Promise.all(
    members.map(async (m) => {
      const [balance, level] = await Promise.all([
        getMemberBalance(m.id),
        getMemberLevel(m.id, m.brandId),
      ]);
      return {
        ...m,
        balance,
        level,
        transactionCount: m._count.transactions,
      };
    })
  );

  return {
    members: enrichedMembers,
    totalCount,
    totalPages: Math.ceil(totalCount / limit),
    currentPage: page,
  };
}
