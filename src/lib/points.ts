import prisma from "@/lib/prisma";
import {
  DEFAULT_BRAND_SETTINGS_MAP,
  getSettingNumber,
  SETTING_KEYS,
  type SettingsClient,
} from "@/lib/settings";
import { recordAuditLog } from "@/lib/audit";
import { Prisma, Shift, Transaction } from "@prisma/client";

export type MemberLevel = "Silver" | "Gold" | "Platinum";

export const DEFAULT_LEVEL_THRESHOLDS = {
  goldMin: Number(DEFAULT_BRAND_SETTINGS_MAP[SETTING_KEYS.LEVEL_GOLD_MIN]),
  platinumMin: Number(DEFAULT_BRAND_SETTINGS_MAP[SETTING_KEYS.LEVEL_PLATINUM_MIN]),
} as const;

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
 * Filter PointLedger untuk akumulasi total poin yang pernah diperoleh
 * (EARN dari transaksi non-void + BONUS + ADJUST positif non-refund pembatalan).
 */
export const TOTAL_EARNED_LEDGER_WHERE: Prisma.PointLedgerWhereInput = {
  OR: [
    {
      type: "EARN",
      OR: [{ transactionId: null }, { transaction: { isVoided: false } }],
    },
    { type: "BONUS" },
    {
      type: "ADJUST",
      points: { gt: 0 },
      OR: [
        { note: null },
        {
          AND: [
            { NOT: { note: { startsWith: "Pembatalan voucher mandiri " } } },
            { NOT: { note: { startsWith: "Pembatalan penukaran " } } },
          ],
        },
      ],
    },
  ],
};

/**
 * Hitung total poin yang pernah diperoleh (EARN + BONUS + ADJUST positif)
 * Digunakan untuk menentukan level. Level tidak turun setelah tukar poin.
 */
export async function getMemberTotalEarned(memberId: string): Promise<number> {
  const result = await prisma.pointLedger.aggregate({
    where: {
      memberId,
      ...TOTAL_EARNED_LEDGER_WHERE,
    },
    _sum: { points: true },
  });
  return result._sum.points ?? 0;
}

/**
 * Alias helper untuk getMemberTotalEarned
 */
export const getTotalEarned = getMemberTotalEarned;

export interface BrandTopMemberEntry {
  rank: number;
  name: string;
}

export interface ScopedTopMemberEntry {
  id: string;
  code: string;
  name: string;
  totalEarned: number;
  balance: number;
  level: MemberLevel;
  brandId: string;
  brandName: string;
  branchId: string;
  branchName: string;
}

export interface GetScopedTopMembersParams {
  brandId?: string;
  branchId?: string;
  limit?: number;
}

interface MemberScopeFilter {
  brandId?: string;
  branchId?: string;
}

async function queryEarnedMemberGroups(
  scope: MemberScopeFilter,
  take: number
) {
  return prisma.pointLedger.groupBy({
    by: ["memberId"],
    where: {
      ...(scope.brandId && !scope.branchId ? { brandId: scope.brandId } : {}),
      member: {
        ...(scope.brandId ? { brandId: scope.brandId } : {}),
        ...(scope.branchId ? { branchId: scope.branchId } : {}),
        isActive: true,
      },
      ...TOTAL_EARNED_LEDGER_WHERE,
    },
    _sum: { points: true },
    orderBy: [{ _sum: { points: "desc" } }, { memberId: "asc" }],
    take,
  });
}

async function getBrandsLevelThresholdMap(brandIds: readonly string[]) {
  const uniqueBrandIds = Array.from(new Set(brandIds));
  const entries = await Promise.all(
    uniqueBrandIds.map(async (bId) => {
      const [goldMin, platinumMin] = await Promise.all([
        getSettingNumber(SETTING_KEYS.LEVEL_GOLD_MIN, bId),
        getSettingNumber(SETTING_KEYS.LEVEL_PLATINUM_MIN, bId),
      ]);
      return [bId, { goldMin, platinumMin }] as const;
    })
  );
  return new Map(entries);
}

/**
 * Ambil Top N member aktif per brand berdasarkan akumulasi poin perolehan
 * (totalEarned: EARN valid + BONUS + ADJUST positif).
 * Hanya mengembalikan { rank, name } tanpa data sensitif (HP, kode, email, atau poin).
 */
export async function getTopMembersByBrand(
  brandId: string,
  limit = 5
): Promise<BrandTopMemberEntry[]> {
  if (!brandId || limit <= 0) return [];

  const earnedGroups = await queryEarnedMemberGroups({ brandId }, limit);
  const rankedMemberIds = earnedGroups.map((g) => g.memberId);

  const memberNames =
    rankedMemberIds.length > 0
      ? await prisma.member.findMany({
          where: { id: { in: rankedMemberIds }, brandId, isActive: true },
          select: { id: true, name: true },
        })
      : [];

  const nameMap = new Map(memberNames.map((m) => [m.id, m.name]));
  const result: BrandTopMemberEntry[] = [];

  for (const group of earnedGroups) {
    const name = nameMap.get(group.memberId);
    if (!name) continue;
    result.push({
      rank: result.length + 1,
      name,
    });
    if (result.length >= limit) break;
  }

  // Lengkapi hingga `limit` dengan member aktif di brand yang sama bila belum memiliki ledger perolehan
  if (result.length < limit) {
    const remainingMembers = await prisma.member.findMany({
      where: {
        brandId,
        isActive: true,
        ...(rankedMemberIds.length > 0
          ? { id: { notIn: rankedMemberIds } }
          : {}),
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: limit - result.length,
      select: { name: true },
    });

    for (const member of remainingMembers) {
      result.push({
        rank: result.length + 1,
        name: member.name,
      });
    }
  }

  return result;
}

/**
 * Ambil daftar Top N member aktif dalam scope Brand/Outlet berdasarkan
 * Perolehan Poin (TOTAL_EARNED_LEDGER_WHERE), lengkap dengan Saldo Poin dan
 * Level Member sesuai konfigurasi ambang batas masing-masing Brand.
 */
export async function getScopedTopMembersByEarned(
  params: GetScopedTopMembersParams = {}
): Promise<ScopedTopMemberEntry[]> {
  const limit = params.limit ?? 5;
  if (limit <= 0) return [];

  const scopeWhere: MemberScopeFilter = {
    ...(params.brandId ? { brandId: params.brandId } : {}),
    ...(params.branchId ? { branchId: params.branchId } : {}),
  };

  const earnedGroups = await queryEarnedMemberGroups(
    scopeWhere,
    Math.max(limit * 10, 50)
  );

  const earnedMap = new Map<string, number>();
  for (const g of earnedGroups) {
    earnedMap.set(g.memberId, g._sum.points ?? 0);
  }
  const earnedCandidateIds = earnedGroups.map((g) => g.memberId);

  const memberSelect = {
    id: true,
    code: true,
    name: true,
    brandId: true,
    branchId: true,
    createdAt: true,
    brand: { select: { name: true } },
    branch: { select: { name: true } },
  } as const;

  const fallbackMembers =
    earnedCandidateIds.length < limit
      ? await prisma.member.findMany({
          where: {
            ...scopeWhere,
            isActive: true,
            ...(earnedCandidateIds.length > 0
              ? { id: { notIn: earnedCandidateIds } }
              : {}),
          },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          take: limit - earnedCandidateIds.length,
          select: memberSelect,
        })
      : [];

  const allCandidateIds = Array.from(
    new Set([...earnedCandidateIds, ...fallbackMembers.map((m) => m.id)])
  );

  if (allCandidateIds.length === 0) return [];

  const [earnedMembersData, candidateBalanceGroups] = await Promise.all([
    earnedCandidateIds.length > 0
      ? prisma.member.findMany({
          where: { id: { in: earnedCandidateIds }, isActive: true },
          select: memberSelect,
        })
      : Promise.resolve([]),
    prisma.pointLedger.groupBy({
      by: ["memberId"],
      where: { memberId: { in: allCandidateIds } },
      _sum: { points: true },
    }),
  ]);

  const balanceMap = new Map(
    candidateBalanceGroups.map((g) => [g.memberId, g._sum.points ?? 0])
  );
  const candidateMap = new Map(
    [...earnedMembersData, ...fallbackMembers].map((m) => [m.id, m])
  );
  const allCandidates = Array.from(candidateMap.values());
  const thresholdMap = await getBrandsLevelThresholdMap(
    allCandidates.map((m) => m.brandId)
  );

  return allCandidates
    .map((info) => {
      const totalEarned = earnedMap.get(info.id) ?? 0;
      const balance = balanceMap.get(info.id) ?? 0;
      const thresholds =
        thresholdMap.get(info.brandId) ?? DEFAULT_LEVEL_THRESHOLDS;
      const level = resolveLevelFromThresholds(totalEarned, thresholds);
      return {
        id: info.id,
        code: info.code,
        name: info.name,
        totalEarned,
        balance,
        level,
        brandId: info.brandId,
        brandName: info.brand.name,
        branchId: info.branchId,
        branchName: info.branch.name,
        createdAtMs: info.createdAt.getTime(),
      };
    })
    .sort((a, b) => {
      if (b.totalEarned !== a.totalEarned) return b.totalEarned - a.totalEarned;
      if (b.balance !== a.balance) return b.balance - a.balance;
      if (a.createdAtMs !== b.createdAtMs) return a.createdAtMs - b.createdAtMs;
      return a.id.localeCompare(b.id);
    })
    .slice(0, limit)
    .map((entry) => ({
      id: entry.id,
      code: entry.code,
      name: entry.name,
      totalEarned: entry.totalEarned,
      balance: entry.balance,
      level: entry.level,
      brandId: entry.brandId,
      brandName: entry.brandName,
      branchId: entry.branchId,
      branchName: entry.branchName,
    }));
}

/**
 * Tentukan Level Member dari totalEarned berdasarkan ambang batas Gold & Platinum.
 */
export function resolveLevelFromThresholds(
  totalEarned: number,
  thresholds: { goldMin: number; platinumMin: number }
): MemberLevel {
  if (totalEarned >= thresholds.platinumMin) return "Platinum";
  if (totalEarned >= thresholds.goldMin) return "Gold";
  return "Silver";
}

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

  return resolveLevelFromThresholds(totalEarned, { goldMin, platinumMin });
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
      pointsToNextLevel: DEFAULT_LEVEL_THRESHOLDS.goldMin,
      progressPercent: 0,
    };
  }

  const [totalEarned, goldMin, platinumMin] = await Promise.all([
    getMemberTotalEarned(memberId),
    getSettingNumber(SETTING_KEYS.LEVEL_GOLD_MIN, resolvedBrandId),
    getSettingNumber(SETTING_KEYS.LEVEL_PLATINUM_MIN, resolvedBrandId),
  ]);

  const level = resolveLevelFromThresholds(totalEarned, { goldMin, platinumMin });

  if (level === "Platinum") {
    return {
      level,
      totalEarned,
      nextLevel: null,
      pointsToNextLevel: 0,
      progressPercent: 100,
    };
  }

  if (level === "Gold") {
    const range = Math.max(platinumMin - goldMin, 1);
    const progress = totalEarned - goldMin;
    const progressPercent = Math.min(100, Math.floor((progress / range) * 100));
    return {
      level,
      totalEarned,
      nextLevel: "Platinum",
      pointsToNextLevel: platinumMin - totalEarned,
      progressPercent,
    };
  }

  const range = Math.max(goldMin, 1);
  const progressPercent = Math.min(100, Math.floor((totalEarned / range) * 100));
  return {
    level,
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
    // 1. Cek member & kasir secara paralel untuk memangkas latency
    const [member, cashier] = await Promise.all([
      tx.member.findUnique({
        where: { id: memberId },
        select: { id: true, brandId: true, branchId: true, isActive: true },
      }),
      tx.user.findUnique({
        where: { id: cashierId },
        select: {
          id: true,
          role: true,
          isActive: true,
          brandId: true,
          branchId: true,
        },
      }),
    ]);

    if (!member) {
      throw new Error("Member tidak ditemukan");
    }

    if (!member.isActive) {
      throw new Error("Member sedang dinonaktifkan");
    }

    if (!cashier || !cashier.isActive) {
      throw new Error("Akun staf tidak valid atau sedang nonaktif");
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

    // Cek idempotency key setelah validasi aktor, member, outlet, dan brand
    if (idempotencyKey) {
      const existing = await tx.transaction.findUnique({
        where: { idempotencyKey },
      });
      if (existing) {
        if (
          existing.brandId !== member.brandId ||
          existing.branchId !== resolvedBranchId ||
          existing.memberId !== member.id ||
          existing.cashierId !== cashier.id
        ) {
          throw new Error(
            "Konflik idempotency key: transaksi tidak sesuai dengan outlet atau member saat ini"
          );
        }
        return { transaction: existing, pointsEarned: existing.pointsEarned };
      }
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

export interface VoidTransactionParams {
  transactionId: string;
  reason: string;
  actorId: string;
}

/**
 * Pembatalan (void) transaksi belanja oleh Store Manager (SM) untuk outlet sendiri:
 * - Alasan wajib minimal 3 karakter
 * - Menandai transaksi isVoided = true agar omzet tidak dihitung lagi
 * - Membuat entri pembalik di PointLedger (ADJUST negatif) tanpa mengedit/menghapus histori lama
 * - Menolak jika saldo poin member tidak mencukupi (mencegah saldo negatif)
 * - Memperbarui lastVisitAt ke transaksi valid terakhir & mencatat ke AuditLog
 */
export async function executeVoidTransaction(params: VoidTransactionParams) {
  const cleanReason = params.reason.trim();
  if (!cleanReason || cleanReason.length < 3) {
    throw new Error("Alasan pembatalan transaksi wajib diisi (minimal 3 karakter)");
  }

  return await prisma.$transaction(async (tx) => {
    const [actor, txRecord] = await Promise.all([
      tx.user.findUnique({
        where: { id: params.actorId },
        select: {
          id: true,
          role: true,
          isActive: true,
          branchId: true,
          brandId: true,
        },
      }),
      tx.transaction.findUnique({
        where: { id: params.transactionId },
        include: {
          member: { select: { id: true, code: true, name: true } },
        },
      }),
    ]);

    if (!actor || !actor.isActive || actor.role !== "SM") {
      throw new Error(
        "Akses ditolak: pembatalan transaksi hanya diperbolehkan untuk Store Manager (SM) outlet yang aktif"
      );
    }

    if (!actor.branchId) {
      throw new Error("Akses ditolak: akun SM tidak terikat ke outlet");
    }

    if (!txRecord) {
      throw new Error("Transaksi tidak ditemukan");
    }

    if (txRecord.branchId !== actor.branchId) {
      throw new Error(
        "Akses ditolak: Anda hanya dapat membatalkan transaksi outlet sendiri"
      );
    }

    if (txRecord.isVoided) {
      throw new Error("Transaksi ini sudah dibatalkan (void) sebelumnya");
    }

    // Kunci baris member sebelum membaca & memotong saldo agar tidak race dengan penukaran poin
    await tx.$executeRaw`SELECT id FROM "Member" WHERE id = ${txRecord.memberId} FOR UPDATE`;

    const now = new Date();
    const updated = await tx.transaction.updateMany({
      where: { id: txRecord.id, isVoided: false },
      data: {
        isVoided: true,
        voidedAt: now,
        voidedById: actor.id,
        voidReason: cleanReason,
      },
    });

    if (updated.count !== 1) {
      throw new Error("Transaksi sudah dibatalkan sebelumnya");
    }

    if (txRecord.pointsEarned > 0) {
      const balanceAgg = await tx.pointLedger.aggregate({
        where: { memberId: txRecord.memberId },
        _sum: { points: true },
      });
      const currentBalance = balanceAgg._sum.points ?? 0;

      if (currentBalance < txRecord.pointsEarned) {
        throw new Error(
          `Void ditolak: saldo poin ${txRecord.member.name} (${currentBalance} poin) lebih kecil dari poin transaksi ini (${txRecord.pointsEarned} poin) karena sebagian poin sudah ditukar.`
        );
      }

      await tx.pointLedger.create({
        data: {
          brandId: txRecord.brandId,
          branchId: txRecord.branchId,
          memberId: txRecord.memberId,
          points: -txRecord.pointsEarned,
          type: "ADJUST",
          transactionId: txRecord.id,
          note: `[Void Transaksi Rp ${txRecord.amount.toLocaleString("id-ID")}] ${cleanReason}`,
          createdById: actor.id,
          createdAt: now,
        },
      });
    }

    const latestValidTx = await tx.transaction.findFirst({
      where: { memberId: txRecord.memberId, isVoided: false },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    });

    await tx.member.update({
      where: { id: txRecord.memberId },
      data: { lastVisitAt: latestValidTx?.createdAt ?? null },
    });

    await recordAuditLog(
      {
        brandId: txRecord.brandId,
        branchId: txRecord.branchId,
        actorId: actor.id,
        action: "TRANSACTION_VOID",
        targetType: "Transaction",
        targetId: txRecord.id,
        reason: cleanReason,
        metadata: {
          amount: txRecord.amount,
          pointsEarned: txRecord.pointsEarned,
          shift: txRecord.shift,
          memberCode: txRecord.member.code,
          memberName: txRecord.member.name,
        },
      },
      tx
    );

    return {
      transactionId: txRecord.id,
      amountVoided: txRecord.amount,
      pointsReversed: txRecord.pointsEarned,
    };
  }, { maxWait: 10000, timeout: 20000 });
}
