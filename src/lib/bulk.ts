import type { Role } from "@prisma/client";
import prisma from "@/lib/prisma";
import { recordAuditLog } from "@/lib/audit";
import { updateOutletMerchStockForActor } from "@/lib/reward-catalog";
import type { AuthenticatedStaff } from "@/lib/staff-scope";

export interface BulkResult {
  done: number;
  failed: Array<{ id: string; error: string }>;
}

/** Error yang sengaja dilempar aman ditampilkan; kesalahan database tidak. */
export function safeMessage(err: unknown, fallback: string) {
  if (err instanceof Error && err.name === "Error") return err.message;
  console.error(fallback, err);
  return fallback;
}

/** Tiap data berdiri sendiri: satu yang gagal tidak membatalkan yang lain. */
async function runBulk<T>(
  items: readonly T[],
  getId: (item: T) => string,
  run: (item: T) => Promise<unknown>
): Promise<BulkResult> {
  const result: BulkResult = { done: 0, failed: [] };
  for (const item of items) {
    try {
      await run(item);
      result.done += 1;
    } catch (err: unknown) {
      result.failed.push({ id: getId(item), error: safeMessage(err, "Gagal diproses") });
    }
  }
  return result;
}

function outletOf(actor: AuthenticatedStaff) {
  if (actor.role !== "SM" || !actor.branchId || !actor.brandId) {
    throw new Error("Akses ditolak: hanya Store Manager (SM) outlet yang diizinkan");
  }
  return { branchId: actor.branchId, brandId: actor.brandId };
}

export async function setMembersActive(
  actor: AuthenticatedStaff,
  ids: string[],
  isActive: boolean
) {
  const outlet = outletOf(actor);
  return runBulk([...new Set(ids)], (id) => id, (id) =>
    prisma.$transaction(async (tx) => {
      const member = await tx.member.findUnique({
        where: { id },
        select: { name: true, code: true, branchId: true, brandId: true },
      });
      if (!member) throw new Error("Member tidak ditemukan");
      if (member.branchId !== outlet.branchId || member.brandId !== outlet.brandId) {
        throw new Error("Member terdaftar di outlet lain");
      }
      const changed = await tx.member.updateMany({
        where: { id, isActive: !isActive },
        data: { isActive, tokenVersion: { increment: 1 } },
      });
      if (changed.count === 0) return; // sudah dalam status yang diminta
      await recordAuditLog(
        {
          ...outlet,
          actorId: actor.id,
          action: "MEMBER_TOGGLE",
          targetType: "Member",
          targetId: id,
          reason: `${isActive ? "Aktifkan" : "Nonaktifkan"} member "${member.name}" (${member.code})`,
        },
        tx
      );
    })
  );
}

/** Aktif atau nonaktifkan akun; `mayManage` melempar error kalau akunnya di luar wewenang. */
function setUsersActive(
  actor: AuthenticatedStaff,
  ids: string[],
  isActive: boolean,
  mayManage: (user: { role: Role; branchId: string | null } | null) => void
) {
  return runBulk([...new Set(ids)], (id) => id, (id) =>
    prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({
        where: { id },
        select: { username: true, role: true, brandId: true, branchId: true },
      });
      mayManage(user);
      const changed = await tx.user.updateMany({
        where: { id, isActive: !isActive },
        data: { isActive, sessionVersion: { increment: 1 } },
      });
      if (changed.count === 0) return;
      await recordAuditLog(
        {
          brandId: user!.brandId,
          branchId: user!.branchId,
          actorId: actor.id,
          action: "STAFF_TOGGLE",
          targetType: "User",
          targetId: id,
          reason: `${isActive ? "Aktifkan" : "Nonaktifkan"} staf "${user!.username}"`,
        },
        tx
      );
    })
  );
}

export async function setCashiersActive(
  actor: AuthenticatedStaff,
  ids: string[],
  isActive: boolean
) {
  const outlet = outletOf(actor);
  return setUsersActive(actor, ids, isActive, (user) => {
    if (user?.role !== "CASHIER" || user.branchId !== outlet.branchId) {
      throw new Error("Bukan akun kasir outlet ini");
    }
  });
}

function assertGM(actor: AuthenticatedStaff) {
  if (actor.role !== "GM") throw new Error("Akses ditolak: hanya GM yang diizinkan");
}

/** GM: akun SM dan kasir di semua outlet. Akun GM hanya dikelola tim teknis. */
export async function setStaffActive(actor: AuthenticatedStaff, ids: string[], isActive: boolean) {
  assertGM(actor);
  return setUsersActive(actor, ids, isActive, (user) => {
    if (!user) throw new Error("Akun tidak ditemukan");
    if (user.role === "GM") throw new Error("Akun GM tidak bisa diubah dari sini");
  });
}

export async function setRewardsActive(
  actor: AuthenticatedStaff,
  ids: string[],
  isActive: boolean
) {
  assertGM(actor);
  return runBulk([...new Set(ids)], (id) => id, (id) =>
    prisma.$transaction(async (tx) => {
      const reward = await tx.reward.findUnique({
        where: { id },
        select: { name: true, brandId: true },
      });
      if (!reward) throw new Error("Reward tidak ditemukan");
      const changed = await tx.reward.updateMany({
        where: { id, isActive: !isActive },
        data: { isActive },
      });
      if (changed.count === 0) return;
      await recordAuditLog(
        {
          brandId: reward.brandId,
          actorId: actor.id,
          action: "REWARD_TOGGLE",
          targetType: "Reward",
          targetId: id,
          reason: `${isActive ? "Aktifkan" : "Nonaktifkan"} reward "${reward.name}"`,
        },
        tx
      );
    })
  );
}

export interface StockChange {
  rewardId: string;
  stock: number;
  /** Stok yang dilihat SM saat mengisi; ditolak kalau sudah berubah. */
  expectedStock: number;
}

export async function setMerchStocks(actor: AuthenticatedStaff, changes: StockChange[]) {
  outletOf(actor);
  return runBulk(changes, (c) => c.rewardId, (c) =>
    updateOutletMerchStockForActor({ ...actor, role: "SM" }, c)
  );
}
