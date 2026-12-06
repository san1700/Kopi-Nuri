import { auth } from "@/lib/auth";
import type { StaffRole } from "@/types/next-auth";

export interface AuthenticatedStaff {
  id: string;
  name: string;
  role: StaffRole;
  brandId: string | null;
  branchId: string | null;
  brandName: string | null;
  branchName: string | null;
}

/**
 * Ambil user staf terautentikasi (GM, SM, atau CASHIER)
 */
export async function requireStaff(): Promise<AuthenticatedStaff> {
  const session = await auth();
  const user = session?.user;
  if (
    !user ||
    (user.role !== "GM" && user.role !== "SM" && user.role !== "CASHIER")
  ) {
    throw new Error("Akses ditolak: Anda harus login sebagai staf");
  }
  if (user.role !== "GM" && (!user.branchId || !user.brandId)) {
    throw new Error("Akses ditolak: Akun belum terikat ke outlet/brand");
  }
  return {
    id: user.id,
    name: user.name ?? "Staf",
    role: user.role,
    brandId: user.role === "GM" ? null : user.brandId,
    branchId: user.role === "GM" ? null : user.branchId,
    brandName: user.brandName ?? null,
    branchName: user.branchName ?? null,
  };
}

/**
 * Wajib GM atau SM (menolak CASHIER)
 */
export async function requireManager(): Promise<AuthenticatedStaff> {
  const user = await requireStaff();
  if (user.role !== "GM" && user.role !== "SM") {
    throw new Error("Akses ditolak: hanya GM atau SM yang diizinkan");
  }
  return user;
}

/**
 * Wajib SM (menolak GM dan CASHIER — untuk manajemen outlet & koreksi/pembatalan SM)
 */
export async function requireSM(): Promise<AuthenticatedStaff> {
  const user = await requireStaff();
  if (user.role !== "SM") {
    throw new Error(
      "Akses ditolak: tindakan ini hanya diperbolehkan untuk Store Manager (SM) outlet"
    );
  }
  return user;
}

/**
 * Wajib operator kasir outlet: SM atau CASHIER (menolak GM)
 */
export async function requireOutletOperator(): Promise<AuthenticatedStaff> {
  const user = await requireStaff();
  if (user.role !== "SM" && user.role !== "CASHIER") {
    throw new Error(
      "Akses ditolak: akun GM hanya memantau dan mengatur, tidak melakukan transaksi operasional"
    );
  }
  return user;
}

/**
 * Wajib GM (menolak SM dan CASHIER)
 */
export async function requireGM(): Promise<AuthenticatedStaff> {
  const user = await requireStaff();
  if (user.role !== "GM") {
    throw new Error("Akses ditolak: hanya GM yang diizinkan");
  }
  return user;
}

/**
 * Pastikan SM/CASHIER hanya mengakses outletnya sendiri
 */
export function resolveBranchScope(
  user: Pick<AuthenticatedStaff, "role" | "branchId">,
  requestedBranchId?: string | null
): string | undefined {
  if (user.role === "GM") {
    return requestedBranchId || undefined;
  }
  if (!user.branchId) {
    throw new Error("Akses ditolak: Akun tidak memiliki outlet");
  }
  if (requestedBranchId && requestedBranchId !== user.branchId) {
    throw new Error(
      "Akses ditolak: Anda tidak dapat mengakses data outlet lain"
    );
  }
  return user.branchId;
}

/**
 * Pastikan SM/CASHIER hanya mengakses brand-nya sendiri
 */
export function resolveBrandScope(
  user: Pick<AuthenticatedStaff, "role" | "brandId">,
  requestedBrandId?: string | null
): string | undefined {
  if (user.role === "GM") {
    return requestedBrandId || undefined;
  }
  if (!user.brandId) {
    throw new Error("Akses ditolak: Akun tidak memiliki brand");
  }
  if (requestedBrandId && requestedBrandId !== user.brandId) {
    throw new Error("Akses ditolak: Anda tidak dapat mengakses data brand lain");
  }
  return user.brandId;
}

/**
 * Validasi kepemilikan data target terhadap outlet user (untuk SM/CASHIER)
 */
export function assertOutletAccess(
  user: Pick<AuthenticatedStaff, "role" | "branchId" | "brandId">,
  targetBranchId: string,
  targetBrandId?: string
): void {
  if (user.role === "GM") return;
  if (!user.branchId || targetBranchId !== user.branchId) {
    throw new Error(
      "Akses ditolak: Anda tidak memiliki izin mengakses data outlet lain"
    );
  }
  if (targetBrandId && (!user.brandId || targetBrandId !== user.brandId)) {
    throw new Error(
      "Akses ditolak: Anda tidak memiliki izin mengakses data brand lain"
    );
  }
}
