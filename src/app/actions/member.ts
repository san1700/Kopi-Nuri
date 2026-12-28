"use server";

import {
  requireStaff,
  requireSM,
} from "@/lib/auth-guard";
import { queryMembersList, type GetMembersParams } from "@/lib/gm-drilldown";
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
 * Ambil daftar member dengan paginasi & scoping Brand/Outlet:
 * - GM: opsional filter brandId / branchId
 * - SM: terkunci ke outlet sendiri (branchId)
 * - CASHIER: terkunci ke brand outlet sendiri
 */
export async function getMembersList(params: GetMembersParams) {
  const user = await requireStaff();
  return queryMembersList(user, params);
}
