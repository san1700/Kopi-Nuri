import { auth } from "@/lib/auth";
import prisma from "@/lib/prisma";
import type { AuthenticatedStaff } from "@/lib/staff-scope";

export {
  type AuthenticatedStaff,
  resolveBranchScope,
  resolveBrandScope,
  assertOutletAccess,
} from "@/lib/staff-scope";

/**
 * Ambil dan verifikasi ulang sesi staf langsung ke database:
 * - Memastikan User masih ada, isActive === true, dan sessionVersion cocok dengan JWT
 * - Memastikan role, brandId, dan branchId terkini dari database (bukan klaim JWT usang)
 */
export async function getVerifiedStaffSession(): Promise<AuthenticatedStaff | null> {
  const session = await auth();
  const tokenUser = session?.user;
  if (!tokenUser?.id) return null;

  const dbUser = await prisma.user.findUnique({
    where: { id: tokenUser.id },
    select: {
      id: true,
      name: true,
      role: true,
      isActive: true,
      sessionVersion: true,
      brandId: true,
      branchId: true,
      brand: { select: { name: true } },
      branch: {
        select: {
          name: true,
          brandId: true,
          brand: { select: { name: true } },
        },
      },
    },
  });

  if (!dbUser || !dbUser.isActive) {
    return null;
  }

  if (
    typeof tokenUser.sessionVersion !== "number" ||
    dbUser.sessionVersion !== tokenUser.sessionVersion
  ) {
    return null;
  }

  const resolvedBrandId =
    dbUser.role === "GM"
      ? null
      : dbUser.branch?.brandId ?? dbUser.brandId ?? null;
  const resolvedBranchId = dbUser.role === "GM" ? null : dbUser.branchId ?? null;

  if (
    dbUser.role !== "GM" &&
    dbUser.role !== "SM" &&
    dbUser.role !== "CASHIER"
  ) {
    return null;
  }

  if (dbUser.role !== "GM" && (!resolvedBranchId || !resolvedBrandId)) {
    return null;
  }

  return {
    id: dbUser.id,
    name: dbUser.name ?? "Staf",
    role: dbUser.role,
    brandId: resolvedBrandId,
    branchId: resolvedBranchId,
    brandName:
      dbUser.role === "GM"
        ? "Bento Group Indonesia"
        : dbUser.branch?.brand?.name ?? dbUser.brand?.name ?? null,
    branchName: dbUser.role === "GM" ? "Semua Outlet" : dbUser.branch?.name ?? null,
  };
}

/**
 * Ambil user staf terautentikasi (GM, SM, atau CASHIER) dengan verifikasi DB
 */
export async function requireStaff(): Promise<AuthenticatedStaff> {
  const staff = await getVerifiedStaffSession();
  if (!staff) {
    throw new Error("Akses ditolak: Anda harus login sebagai staf aktif");
  }
  return staff;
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
