"use server";

import prisma from "@/lib/prisma";
import {
  requireStaff,
  requireSM,
  assertOutletAccess,
} from "@/lib/auth-guard";
import { queryMembersList } from "@/lib/gm-drilldown";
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

  const [dbActor, member] = await Promise.all([
    prisma.user.findUnique({
      where: { id: user.id },
      select: { id: true, role: true, isActive: true, branchId: true, brandId: true },
    }),
    prisma.member.findUnique({
      where: { id },
      select: { isActive: true, brandId: true, branchId: true },
    }),
  ]);

  if (!dbActor || !dbActor.isActive || dbActor.role !== "SM") {
    throw new Error("Akses ditolak: akun SM tidak aktif");
  }

  if (!member) {
    throw new Error("Member tidak ditemukan");
  }

  assertOutletAccess(user, member.branchId, member.brandId);

  const updated = await prisma.member.update({
    where: { id },
    data: {
      isActive: !member.isActive,
      tokenVersion: { increment: 1 },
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
  return queryMembersList(user, params);
}
