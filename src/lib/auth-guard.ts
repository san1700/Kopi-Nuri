import { auth } from "@/lib/auth";
import {
  resolveBranchScope,
  resolveBrandScope,
  assertOutletAccess,
  type AuthenticatedStaff,
} from "@/lib/auth-scope";

export { resolveBranchScope, resolveBrandScope, assertOutletAccess };
export type { AuthenticatedStaff };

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
