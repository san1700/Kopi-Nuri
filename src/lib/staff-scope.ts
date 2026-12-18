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
