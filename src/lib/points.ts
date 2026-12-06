import prisma from "@/lib/prisma";
import { getSettingNumber, SETTING_KEYS, type SettingsClient } from "@/lib/settings";
import { Shift, Transaction } from "@prisma/client";

export type MemberLevel = "Silver" | "Gold" | "Platinum";

export interface LevelInfo {
  level: MemberLevel;
  totalEarned: number;
  nextLevel: MemberLevel | null;
  pointsToNextLevel: number;
  progressPercent: number;
}

/**
 * Hitung saldo poin member = SUM(points) dari PointLedger
 * Tidak disimpan sebagai kolom!
 */
export async function getMemberBalance(memberId: string): Promise<number> {
  const result = await prisma.pointLedger.aggregate({
    where: { memberId },
    _sum: { points: true },
  });
  return result._sum.points ?? 0;
}

/**
 * Hitung total poin yang pernah diperoleh (EARN + BONUS + ADJUST positif)
 * Digunakan untuk menentukan level. Level tidak turun setelah tukar poin.
 */
export async function getMemberTotalEarned(memberId: string): Promise<number> {
  const result = await prisma.pointLedger.aggregate({
    where: {
      memberId,
      OR: [
        { type: "EARN" },
        { type: "BONUS" },
        { type: "ADJUST", points: { gt: 0 } },
      ],
    },
    _sum: { points: true },
  });
  return result._sum.points ?? 0;
}

/**
 * Alias helper untuk getMemberTotalEarned
 */
export const getTotalEarned = getMemberTotalEarned;

/**
 * Tentukan level dari total poin (baca Setting per brand)
 */
export async function getLevelFromTotal(
  totalEarned: number,
  brandId: string
): Promise<MemberLevel> {
  const [platinumMin, goldMin] = await Promise.all([
    getSettingNumber(SETTING_KEYS.LEVEL_PLATINUM_MIN, brandId),
    getSettingNumber(SETTING_KEYS.LEVEL_GOLD_MIN, brandId),
  ]);

  if (totalEarned >= platinumMin) return "Platinum";
  if (totalEarned >= goldMin) return "Gold";
  return "Silver";
}

/**
 * Tentukan level member berdasarkan total poin yang pernah diperoleh (per brand)
 */
export async function getMemberLevel(
  memberId: string,
  brandId?: string
): Promise<MemberLevel> {
  const resolvedBrandId =
    brandId ??
    (
      await prisma.member.findUnique({
        where: { id: memberId },
        select: { brandId: true },
      })
    )?.brandId;
  if (!resolvedBrandId) return "Silver";

  const totalEarned = await getMemberTotalEarned(memberId);
  return getLevelFromTotal(totalEarned, resolvedBrandId);
}

/**
 * Dapatkan informasi lengkap level dan progress menuju level berikutnya (per brand)
 */
export async function getMemberLevelInfo(
  memberId: string,
  brandId?: string
): Promise<LevelInfo> {
  const resolvedBrandId =
    brandId ??
    (
      await prisma.member.findUnique({
        where: { id: memberId },
        select: { brandId: true },
      })
    )?.brandId;

  if (!resolvedBrandId) {
    return {
      level: "Silver",
      totalEarned: 0,
      nextLevel: "Gold",
      pointsToNextLevel: 500,
      progressPercent: 0,
    };
  }

  const [totalEarned, goldMin, platinumMin] = await Promise.all([
    getMemberTotalEarned(memberId),
    getSettingNumber(SETTING_KEYS.LEVEL_GOLD_MIN, resolvedBrandId),
    getSettingNumber(SETTING_KEYS.LEVEL_PLATINUM_MIN, resolvedBrandId),
  ]);

  if (totalEarned >= platinumMin) {
    return {
      level: "Platinum",
      totalEarned,
      nextLevel: null,
      pointsToNextLevel: 0,
      progressPercent: 100,
    };
  }

  if (totalEarned >= goldMin) {
    const range = Math.max(platinumMin - goldMin, 1);
    const progress = totalEarned - goldMin;
    const progressPercent = Math.min(100, Math.floor((progress / range) * 100));
    return {
      level: "Gold",
      totalEarned,
      nextLevel: "Platinum",
      pointsToNextLevel: platinumMin - totalEarned,
      progressPercent,
    };
  }

  const range = Math.max(goldMin, 1);
  const progressPercent = Math.min(100, Math.floor((totalEarned / range) * 100));
  return {
    level: "Silver",
    totalEarned,
    nextLevel: "Gold",
    pointsToNextLevel: goldMin - totalEarned,
    progressPercent,
  };
}

/**
 * Hitung poin yang didapat dari jumlah belanja (berdasarkan Setting per brand)
 */
export async function calcEarnedPoints(
  amount: number,
  brandId: string,
  db: SettingsClient = prisma
): Promise<number> {
  if (amount <= 0) return 0;
  const [unit, pointsPerUnit] = await Promise.all([
    getSettingNumber(SETTING_KEYS.EARN_RUPIAH_UNIT, brandId, db),
    getSettingNumber(SETTING_KEYS.EARN_POINTS_PER_UNIT, brandId, db),
  ]);
  return Math.floor(amount / unit) * pointsPerUnit;
}

export interface CreateTransactionParams {
  memberId: string;
  amount: number;
  cashierId: string;
  shift: Shift;
  branchId?: string | null;
  idempotencyKey?: string | null;
}

/**
 * Buat transaksi kasir dan ledger poin dalam satu prisma.$transaction
 * - Terikat ke outlet (branchId) dan brand member
 */
export async function createTransaction(
  params: CreateTransactionParams
): Promise<{ transaction: Transaction; pointsEarned: number }> {
  const { memberId, amount, cashierId, shift, idempotencyKey } = params;

  if (amount <= 0) {
    throw new Error("Nominal transaksi harus lebih dari Rp 0");
  }

  return await prisma.$transaction(async (tx) => {
    // 1. Cek idempotency key
    if (idempotencyKey) {
      const existing = await tx.transaction.findUnique({
        where: { idempotencyKey },
      });
      if (existing) {
        return { transaction: existing, pointsEarned: existing.pointsEarned };
      }
    }

    // 2. Cek member & kasir secara paralel untuk memangkas latency
    const [member, cashier] = await Promise.all([
      tx.member.findUnique({
        where: { id: memberId },
        select: { id: true, brandId: true, branchId: true, isActive: true },
      }),
      tx.user.findUnique({
        where: { id: cashierId },
        select: { id: true, role: true, brandId: true, branchId: true },
      }),
    ]);

    if (!member) {
      throw new Error("Member tidak ditemukan");
    }

    if (!member.isActive) {
      throw new Error("Member sedang dinonaktifkan");
    }

    if (!cashier) {
      throw new Error("Kasir tidak valid");
    }

    if (cashier.role === "GM" || (cashier.role !== "SM" && cashier.role !== "CASHIER")) {
      throw new Error(
        "Akses ditolak: role GM tidak diperbolehkan mencatat transaksi"
      );
    }

    if (!cashier.branchId || !cashier.brandId) {
      throw new Error("Outlet transaksi tidak ditemukan pada akun staf");
    }

    if (params.branchId && params.branchId !== cashier.branchId) {
      throw new Error("Akses ditolak: staf hanya dapat mencatat transaksi di outlet sendiri");
    }

    const resolvedBranchId = cashier.branchId;

    if (cashier.brandId !== member.brandId) {
      throw new Error("Member bukan milik brand outlet Anda");
    }

    const targetBranch = await tx.branch.findUnique({
      where: { id: resolvedBranchId },
      select: { id: true, brandId: true },
    });

    if (!targetBranch || targetBranch.brandId !== member.brandId) {
      throw new Error("Outlet tidak sesuai dengan brand member");
    }

    const pointsEarned = await calcEarnedPoints(amount, member.brandId, tx);
    const now = new Date();

    // 4. Buat Transaction terlebih dahulu agar transaction.id tersedia untuk PointLedger
    const transaction = await tx.transaction.create({
      data: {
        brandId: member.brandId,
        memberId,
        cashierId,
        branchId: resolvedBranchId,
        shift,
        amount,
        pointsEarned,
        idempotencyKey: idempotencyKey || null,
        createdAt: now,
      },
    });

    // 5 & 6. Buat PointLedger EARN (jika > 0) dan update lastVisitAt secara paralel
    await Promise.all([
      pointsEarned > 0
        ? tx.pointLedger.create({
            data: {
              brandId: member.brandId,
              branchId: resolvedBranchId,
              memberId,
              points: pointsEarned,
              type: "EARN",
              note: `Belanja Rp ${amount.toLocaleString("id-ID")}`,
              transactionId: transaction.id,
              createdById: cashierId,
              createdAt: now,
            },
          })
        : Promise.resolve(),
      tx.member.update({
        where: { id: memberId },
        data: { lastVisitAt: now },
      }),
    ]);

    return { transaction, pointsEarned };
  }, { maxWait: 10000, timeout: 20000 });
}
