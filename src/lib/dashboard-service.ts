import prisma from "@/lib/prisma";
import {
  resolveBrandScope,
  resolveBranchScope,
  type AuthenticatedStaff,
} from "@/lib/staff-scope";
import {
  TOTAL_EARNED_LEDGER_WHERE,
  resolveLevelFromThresholds,
} from "@/lib/points";
import { getSettingNumber, SETTING_KEYS } from "@/lib/settings";
import {
  buildPeriodChartSkeleton,
  computeRedemptionRate,
  getChartBucketKey,
  resolveDashboardPeriod,
  toWibDateKey,
  wibDateStartUtc,
  type DashboardChartGranularity,
  type DashboardPeriodType,
  type PeriodChartBucket,
} from "@/lib/dashboard-metrics";
import { Shift } from "@prisma/client";
import {
  getOutletMonthlyRanking,
  getOutletsMonthlyRankings,
  type OutletMonthlyRanking,
} from "@/lib/outlet-ranking";

export interface AdminDashboardFilters {
  brandId?: string;
  branchId?: string;
  period?: string;
  from?: string;
  to?: string;
  now?: Date;
}

export interface DashboardPeriodSummary {
  period: DashboardPeriodType;
  fromStr: string;
  toStr: string;
  label: string;
  dayCount: number;
  granularity: DashboardChartGranularity;
}

function getWibDayStartFromNow(now: Date, daysAgo = 0): Date {
  const todayStr = toWibDateKey(now);
  const [y, m, d] = todayStr.split("-").map(Number);
  const target = new Date(Date.UTC(y, m - 1, d - daysAgo));
  return wibDateStartUtc(target.toISOString().slice(0, 10));
}

export async function fetchAdminDashboardData(
  user: Pick<
    AuthenticatedStaff,
    "id" | "role" | "brandId" | "branchId" | "brandName" | "branchName"
  >,
  filters?: AdminDashboardFilters
) {
  if (user.role !== "GM" && user.role !== "SM") {
    throw new Error("Akses ditolak: hanya GM atau SM yang diizinkan");
  }

  const scopedBrandId =
    user.role === "GM"
      ? filters?.brandId && filters.brandId !== "ALL"
        ? filters.brandId
        : undefined
      : resolveBrandScope(user, filters?.brandId);

  const scopedBranchId =
    user.role === "GM"
      ? filters?.branchId && filters.branchId !== "ALL"
        ? filters.branchId
        : undefined
      : resolveBranchScope(user, filters?.branchId);

  const scopeWhere: { brandId?: string; branchId?: string } = {
    ...(scopedBrandId ? { brandId: scopedBrandId } : {}),
    ...(scopedBranchId ? { branchId: scopedBranchId } : {}),
  };

  const referenceNow = filters?.now ?? new Date();
  const resolvedPeriod = resolveDashboardPeriod({
    period: filters?.period,
    from: filters?.from,
    to: filters?.to,
    now: referenceNow,
  });

  const sevenDaysStart = getWibDayStartFromNow(referenceNow, 6);
  const prevWeekStart = getWibDayStartFromNow(referenceNow, 13);
  const weekAgo = new Date(referenceNow.getTime() - 7 * 24 * 60 * 60 * 1000);

  const wibTodayStr = toWibDateKey(referenceNow);
  const startOfMonth = wibDateStartUtc(`${wibTodayStr.slice(0, 8)}01`);
  const waWhereBrand = scopedBrandId ? { brandId: scopedBrandId } : {};

  const [
    totalMembers,
    activeMembers,
    newMembersInPeriod,
    membersBefore7Days,
    newMembersPrevWeek,
    last7DaysMembers,
    periodTransactions,
    pointsCirculatingAgg,
    pointsRedeemedPeriodAgg,
    pointsBefore7DaysAgg,
    last7DaysLedger,
    earnedGroups,
    recentActivities,
    waLogsLast7Days,
    waLogsThisMonth,
    brands,
    outlets,
    smOutletRanking,
  ] = await Promise.all([
    prisma.member.count({ where: scopeWhere }),
    prisma.member.count({ where: { ...scopeWhere, isActive: true } }),
    prisma.member.count({
      where: {
        ...scopeWhere,
        createdAt: { gte: resolvedPeriod.startDate, lte: resolvedPeriod.endDate },
      },
    }),
    prisma.member.count({ where: { ...scopeWhere, createdAt: { lt: sevenDaysStart } } }),
    prisma.member.count({
      where: { ...scopeWhere, createdAt: { gte: prevWeekStart, lt: sevenDaysStart } },
    }),
    prisma.member.findMany({
      where: { ...scopeWhere, createdAt: { gte: sevenDaysStart, lte: referenceNow } },
      select: { createdAt: true },
    }),
    prisma.transaction.findMany({
      where: {
        ...scopeWhere,
        isVoided: false,
        createdAt: { gte: resolvedPeriod.startDate, lte: resolvedPeriod.endDate },
      },
      select: { shift: true, amount: true, pointsEarned: true, createdAt: true },
    }),
    prisma.pointLedger.aggregate({
      where: scopeWhere,
      _sum: { points: true },
    }),
    prisma.pointLedger.aggregate({
      where: {
        ...scopeWhere,
        type: "REDEEM",
        createdAt: { gte: resolvedPeriod.startDate, lte: resolvedPeriod.endDate },
      },
      _sum: { points: true },
    }),
    prisma.pointLedger.aggregate({
      where: { ...scopeWhere, createdAt: { lt: sevenDaysStart } },
      _sum: { points: true },
    }),
    prisma.pointLedger.findMany({
      where: { ...scopeWhere, createdAt: { gte: sevenDaysStart, lte: referenceNow } },
      select: { points: true, createdAt: true },
    }),
    prisma.pointLedger.groupBy({
      by: ["memberId"],
      where: {
        member: { ...scopeWhere, isActive: true },
        ...TOTAL_EARNED_LEDGER_WHERE,
      },
      _sum: { points: true },
      orderBy: [{ _sum: { points: "desc" } }, { memberId: "asc" }],
      take: 50,
    }),
    prisma.pointLedger.findMany({
      where: scopeWhere,
      orderBy: { createdAt: "desc" },
      take: 5,
      select: {
        id: true,
        type: true,
        points: true,
        note: true,
        createdAt: true,
        member: { select: { name: true, code: true } },
        branch: { select: { id: true, name: true, brandId: true } },
      },
    }),
    prisma.waMessageLog.groupBy({
      by: ["status"],
      where: { ...waWhereBrand, createdAt: { gte: weekAgo } },
      _count: { _all: true },
    }),
    prisma.waMessageLog.groupBy({
      by: ["status"],
      where: { ...waWhereBrand, createdAt: { gte: startOfMonth } },
      _count: { _all: true },
    }),
    user.role === "GM"
      ? prisma.brand.findMany({
          orderBy: { name: "asc" },
          select: { id: true, slug: true, name: true, isActive: true, primaryColor: true },
        })
      : Promise.resolve([]),
    user.role === "GM"
      ? prisma.branch.findMany({
          orderBy: [{ isActive: "desc" }, { name: "asc" }],
          select: { id: true, slug: true, name: true, brandId: true, isActive: true },
        })
      : Promise.resolve([]),
    user.role === "SM" && scopedBranchId
      ? getOutletMonthlyRanking(scopedBranchId, referenceNow)
      : Promise.resolve<OutletMonthlyRanking | null>(null),
  ]);

  const shiftSummary: Record<Shift, { count: number; omzet: number; points: number }> = {
    PAGI: { count: 0, omzet: 0, points: 0 },
    SIANG: { count: 0, omzet: 0, points: 0 },
    MALAM: { count: 0, omzet: 0, points: 0 },
  };
  let periodOmzet = 0;
  let periodPointsEarned = 0;
  for (const tx of periodTransactions) {
    periodOmzet += tx.amount;
    periodPointsEarned += tx.pointsEarned;
    shiftSummary[tx.shift].count += 1;
    shiftSummary[tx.shift].omzet += tx.amount;
    shiftSummary[tx.shift].points += tx.pointsEarned;
  }

  // Bucket tren untuk grafik outlet SM (mengikuti filter periode terpadu)
  const chartSkeleton = buildPeriodChartSkeleton(resolvedPeriod);
  const chartBucketMap = new Map<string, PeriodChartBucket>(
    chartSkeleton.map((b) => [b.bucketKey, b])
  );
  for (const tx of periodTransactions) {
    const key = getChartBucketKey(tx.createdAt, resolvedPeriod.granularity);
    const bucket = chartBucketMap.get(key);
    if (bucket) {
      bucket.omzet += tx.amount;
      bucket.transaksi += 1;
      bucket.poin += tx.pointsEarned;
    }
  }
  const chartPoints = Array.from(chartBucketMap.values());

  // Tren sparkline 7 hari untuk kartu Total Member & Poin Beredar
  const spark7Keys: string[] = [];
  const dailyMemberAdditions = new Map<string, number>();
  const dailyLedgerDelta = new Map<string, number>();
  for (let i = 6; i >= 0; i--) {
    const key = toWibDateKey(getWibDayStartFromNow(referenceNow, i));
    spark7Keys.push(key);
    dailyMemberAdditions.set(key, 0);
    dailyLedgerDelta.set(key, 0);
  }
  for (const m of last7DaysMembers) {
    const key = toWibDateKey(m.createdAt);
    if (dailyMemberAdditions.has(key)) {
      dailyMemberAdditions.set(key, (dailyMemberAdditions.get(key) ?? 0) + 1);
    }
  }
  for (const l of last7DaysLedger) {
    const key = toWibDateKey(l.createdAt);
    if (dailyLedgerDelta.has(key)) {
      dailyLedgerDelta.set(key, (dailyLedgerDelta.get(key) ?? 0) + l.points);
    }
  }

  let runningMembers = membersBefore7Days;
  let runningPoints = pointsBefore7DaysAgg._sum.points ?? 0;
  const memberTrend7Days: number[] = [];
  const pointsTrend7Days: number[] = [];
  for (const key of spark7Keys) {
    runningMembers += dailyMemberAdditions.get(key) ?? 0;
    runningPoints += dailyLedgerDelta.get(key) ?? 0;
    memberTrend7Days.push(runningMembers);
    pointsTrend7Days.push(runningPoints);
  }

  const newMembersThisWeek = last7DaysMembers.length;
  const memberGrowthPct =
    newMembersPrevWeek > 0
      ? Math.round(((newMembersThisWeek - newMembersPrevWeek) / newMembersPrevWeek) * 100)
      : null;

  const pointsCirculating = pointsCirculatingAgg._sum.points ?? 0;
  const pointsRedeemed = Math.abs(pointsRedeemedPeriodAgg._sum.points ?? 0);
  const redemptionRatePct = computeRedemptionRate(pointsRedeemed, pointsCirculating);
  const avgTxPerBucket = Number(
    (
      chartPoints.reduce((sum, d) => sum + d.transaksi, 0) /
      Math.max(chartPoints.length, 1)
    ).toFixed(1)
  );
  const avgOmzetInPeriod = Math.round(
    chartPoints.reduce((sum, d) => sum + d.omzet, 0) / Math.max(chartPoints.length, 1)
  );

  const earnedMap = new Map<string, number>();
  for (const g of earnedGroups) {
    earnedMap.set(g.memberId, g._sum.points ?? 0);
  }
  const earnedCandidateIds = earnedGroups.map((g) => g.memberId);

  const fallbackMembers =
    earnedCandidateIds.length < 5
      ? await prisma.member.findMany({
          where: {
            ...scopeWhere,
            isActive: true,
            ...(earnedCandidateIds.length > 0
              ? { id: { notIn: earnedCandidateIds } }
              : {}),
          },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          take: 5 - earnedCandidateIds.length,
          select: {
            id: true,
            code: true,
            name: true,
            brandId: true,
            branchId: true,
            createdAt: true,
            brand: { select: { name: true } },
            branch: { select: { name: true } },
          },
        })
      : [];

  const allCandidateIds = Array.from(
    new Set([...earnedCandidateIds, ...fallbackMembers.map((m) => m.id)])
  );

  const [earnedMembersData, candidateBalanceGroups] = await Promise.all([
    earnedCandidateIds.length > 0
      ? prisma.member.findMany({
          where: { id: { in: earnedCandidateIds }, isActive: true },
          select: {
            id: true,
            code: true,
            name: true,
            brandId: true,
            branchId: true,
            createdAt: true,
            brand: { select: { name: true } },
            branch: { select: { name: true } },
          },
        })
      : Promise.resolve([]),
    allCandidateIds.length > 0
      ? prisma.pointLedger.groupBy({
          by: ["memberId"],
          where: { memberId: { in: allCandidateIds } },
          _sum: { points: true },
        })
      : Promise.resolve([]),
  ]);

  const balanceMap = new Map(
    candidateBalanceGroups.map((g) => [g.memberId, g._sum.points ?? 0])
  );
  const candidateMap = new Map(
    [...earnedMembersData, ...fallbackMembers].map((m) => [m.id, m])
  );
  const allCandidates = Array.from(candidateMap.values());

  const uniqueBrandIds = Array.from(
    new Set(allCandidates.map((m) => m.brandId))
  );
  const thresholdEntries = await Promise.all(
    uniqueBrandIds.map(async (bId) => {
      const [goldMin, platinumMin] = await Promise.all([
        getSettingNumber(SETTING_KEYS.LEVEL_GOLD_MIN, bId),
        getSettingNumber(SETTING_KEYS.LEVEL_PLATINUM_MIN, bId),
      ]);
      return [bId, { goldMin, platinumMin }] as const;
    })
  );
  const thresholdMap = new Map(thresholdEntries);

  const topMembers = allCandidates
    .map((info) => {
      const totalEarned = earnedMap.get(info.id) ?? 0;
      const balance = balanceMap.get(info.id) ?? 0;
      const thresholds = thresholdMap.get(info.brandId) ?? {
        goldMin: 500,
        platinumMin: 1500,
      };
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
    .slice(0, 5)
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

  const waSummary = { SENT: 0, FAILED: 0, SKIPPED: 0, QUEUED: 0 };
  for (const row of waLogsLast7Days) {
    waSummary[row.status] = row._count._all;
  }

  const COST_PER_MARKETING_MSG = 586;
  const waThisMonth = {
    sent: 0,
    skipped: 0,
    failed: 0,
    estimatedCost: 0,
    dryRunEstimatedCost: 0,
  };
  for (const row of waLogsThisMonth) {
    if (row.status === "SENT") waThisMonth.sent = row._count._all;
    if (row.status === "SKIPPED") waThisMonth.skipped = row._count._all;
    if (row.status === "FAILED") waThisMonth.failed = row._count._all;
  }
  waThisMonth.estimatedCost = waThisMonth.sent * COST_PER_MARKETING_MSG;
  waThisMonth.dryRunEstimatedCost = waThisMonth.skipped * COST_PER_MARKETING_MSG;

  // Perbandingan antar outlet & antar brand (khusus GM, mengikuti periode terpilih)
  let brandComparisons: Array<{
    brandId: string;
    brandName: string;
    isActive: boolean;
    memberCount: number;
    txCount: number;
    omzet: number;
    pointsEarned: number;
  }> = [];

  let outletComparisons: Array<{
    branchId: string;
    branchName: string;
    brandId: string;
    brandName: string;
    isActive: boolean;
    memberCount: number;
    txCount: number;
    omzet: number;
    pointsEarned: number;
  }> = [];

  let outletRankings: OutletMonthlyRanking[] = [];

  if (user.role === "GM") {
    const brandLookup = new Map(brands.map((b) => [b.id, b]));
    const scopedOutletsForRanking = outlets
      .filter(
        (o) =>
          (!scopedBrandId || o.brandId === scopedBrandId) &&
          (!scopedBranchId || o.id === scopedBranchId)
      )
      .map((o) => ({
        id: o.id,
        name: o.name,
        brandId: o.brandId,
        brandName: brandLookup.get(o.brandId)?.name ?? "-",
        isActive: o.isActive,
      }));

    const [txByBranch, membersByBranch, computedRankings] = await Promise.all([
      prisma.transaction.groupBy({
        by: ["branchId"],
        where: {
          isVoided: false,
          createdAt: { gte: resolvedPeriod.startDate, lte: resolvedPeriod.endDate },
          ...(scopedBrandId ? { brandId: scopedBrandId } : {}),
        },
        _count: { _all: true },
        _sum: { amount: true, pointsEarned: true },
      }),
      prisma.member.groupBy({
        by: ["branchId"],
        where: scopedBrandId ? { brandId: scopedBrandId } : undefined,
        _count: { _all: true },
      }),
      getOutletsMonthlyRankings({
        branches: scopedOutletsForRanking,
        now: referenceNow,
      }),
    ]);

    outletRankings = computedRankings;

    const txBranchMap = new Map(txByBranch.map((t) => [t.branchId, t]));
    const memBranchMap = new Map(membersByBranch.map((m) => [m.branchId, m._count._all]));

    outletComparisons = outlets
      .filter((o) => !scopedBrandId || o.brandId === scopedBrandId)
      .map((o) => {
        const txAgg = txBranchMap.get(o.id);
        return {
          branchId: o.id,
          branchName: o.name,
          brandId: o.brandId,
          brandName: brandLookup.get(o.brandId)?.name ?? "-",
          isActive: o.isActive,
          memberCount: memBranchMap.get(o.id) ?? 0,
          txCount: txAgg?._count._all ?? 0,
          omzet: txAgg?._sum.amount ?? 0,
          pointsEarned: txAgg?._sum.pointsEarned ?? 0,
        };
      });

    const brandAggMap = new Map<
      string,
      { memberCount: number; txCount: number; omzet: number; pointsEarned: number }
    >();
    for (const o of outletComparisons) {
      const curr = brandAggMap.get(o.brandId) ?? {
        memberCount: 0,
        txCount: 0,
        omzet: 0,
        pointsEarned: 0,
      };
      curr.memberCount += o.memberCount;
      curr.txCount += o.txCount;
      curr.omzet += o.omzet;
      curr.pointsEarned += o.pointsEarned;
      brandAggMap.set(o.brandId, curr);
    }

    brandComparisons = brands.map((b) => {
      const agg = brandAggMap.get(b.id) ?? {
        memberCount: 0,
        txCount: 0,
        omzet: 0,
        pointsEarned: 0,
      };
      return {
        brandId: b.id,
        brandName: b.name,
        isActive: b.isActive,
        ...agg,
      };
    });
  }

  const periodSummary: DashboardPeriodSummary = {
    period: resolvedPeriod.period,
    fromStr: resolvedPeriod.fromStr,
    toStr: resolvedPeriod.toStr,
    label: resolvedPeriod.label,
    dayCount: resolvedPeriod.dayCount,
    granularity: resolvedPeriod.granularity,
  };

  return {
    role: user.role,
    scope: {
      brandId: scopedBrandId ?? "ALL",
      branchId: scopedBranchId ?? "ALL",
      brandName: user.brandName,
      branchName: user.branchName,
    },
    period: periodSummary,
    brands,
    outlets,
    kpis: {
      totalMembers,
      activeMembers,
      newMembersInPeriod,
      newMembersThisWeek,
      newMembersPrevWeek,
      memberGrowthPct,
      memberTrend7Days,
      periodTransactionCount: periodTransactions.length,
      periodOmzet,
      periodPointsEarned,
      shiftSummary,
      pointsCirculating,
      pointsTrend7Days,
      pointsRedeemed,
      redemptionRatePct,
    },
    avgTxPerBucket,
    avgOmzetInPeriod,
    chartPoints,
    topMembers,
    recentActivities,
    waSummary,
    waThisMonth,
    brandComparisons,
    outletComparisons,
    smOutletRanking,
    outletRankings,
  };
}
