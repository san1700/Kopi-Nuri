"use server";

import prisma from "@/lib/prisma";
import {
  requireStaff,
  requireSM,
  resolveBrandScope,
  resolveBranchScope,
  assertOutletAccess,
} from "@/lib/auth-guard";
import { getMemberBalance, getMemberLevel } from "@/lib/points";
import { generateMemberQrDataUrl } from "@/lib/qr";
import {
  createMemberBySM,
  updateMemberBySM,
  type MemberFormData,
} from "@/lib/member-service";
import { revalidatePath } from "next/cache";

export { generateMemberQrDataUrl };
export type { MemberFormData };

/**
 * Buat Member Baru (hanya SM untuk outletnya sendiri; GM hanya lihat saja)
 * - Nomor HP & Email Google unik per Brand
 */
export async function createMember(data: MemberFormData) {
  const user = await requireSM();
  const result = await createMemberBySM(user, data);
  revalidatePath("/admin/member");
  return result;
}

/**
 * Update Member (hanya SM untuk outlet sendiri; GM bersifat lihat saja)
 */
export async function updateMember(id: string, data: MemberFormData) {
  const user = await requireSM();
  const result = await updateMemberBySM(user, id, data);
  revalidatePath("/admin/member");
  return result;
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
