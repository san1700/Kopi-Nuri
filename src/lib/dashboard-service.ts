import prisma from "@/lib/prisma";
import {
  resolveBrandScope,
  resolveBranchScope,
  type AuthenticatedStaff,
} from "@/lib/staff-scope";
import { getScopedTopMembersByEarned, type ScopedTopMemberEntry } from "@/lib/points";
import {
  buildPeriodChartSkeleton,
  computeRedemptionRate,
  getChartBucketKey,
  resolveDashboardPeriod,
  sevenDayTrend,
  toWibDateKey,
  wibDateStartUtc,
  type DashboardChartGranularity,
  type DashboardPeriodType,
  type PeriodChartBucket,
} from "@/lib/dashboard-metrics";
import { Prisma, Shift } from "@prisma/client";
import {
  getOutletMonthlyRanking,
  getOutletsMonthlyRankings,
  type OutletMonthlyRanking,
} from "@/lib/outlet-ranking";
import {
  sortStoreManagers,
  type TopStoreManagerItem,
} from "@/lib/top-rotating-helpers";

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

type DashboardUser = Pick<
  AuthenticatedStaff,
  "id" | "role" | "brandId" | "branchId" | "brandName" | "branchName"
>;

/** Brand dan Outlet yang boleh dilihat. SM selalu terkunci ke outletnya sendiri. */
function resolveDashboardScope(
  user: DashboardUser,
  filters?: { brandId?: string; branchId?: string }
): { brandId?: string; branchId?: string } {
  if (user.role !== "GM" && user.role !== "SM") {
    throw new Error("Akses ditolak: hanya GM atau SM yang diizinkan");
  }

  const chosen = (id?: string) => (id && id !== "ALL" ? id : undefined);
  const brandId =
    user.role === "GM" ? chosen(filters?.brandId) : resolveBrandScope(user, filters?.brandId);
  const branchId =
    user.role === "GM" ? chosen(filters?.branchId) : resolveBranchScope(user, filters?.branchId);
  return { ...(brandId ? { brandId } : {}), ...(branchId ? { branchId } : {}) };
}

/** Voucher yang belum diambil, dari yang paling lama. */
async function listWaitingVouchers(
  where: Prisma.RedemptionWhereInput,
  { skip = 0, take, now }: { skip?: number; take: number; now: Date }
) {
  const today = Date.parse(toWibDateKey(now));
  const [total, rows] = await Promise.all([
    prisma.redemption.count({ where }),
    prisma.redemption.findMany({
      where,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      skip,
      take,
      select: {
        id: true,
        voucherCode: true,
        pointsSpent: true,
        createdAt: true,
        reward: { select: { name: true } },
        member: { select: { name: true, code: true } },
        items: { select: { slot: true, reward: { select: { name: true } } } },
      },
    }),
  ]);
  return {
    total,
    items: rows.map((v) => ({
      id: v.id,
      voucherCode: v.voucherCode,
      pointsSpent: v.pointsSpent,
      createdAt: v.createdAt,
      rewardName: v.reward.name,
      memberName: v.member.name,
      memberCode: v.member.code,
      items: v.items.map((it) => ({ slot: it.slot, name: it.reward.name })),
      waitingDays: Math.max(
        0,
        Math.round((today - Date.parse(toWibDateKey(v.createdAt))) / 86_400_000)
      ),
    })),
  };
}

export interface DashboardDetailParams {
  brandId?: string;
  branchId?: string;
  search?: string;
  page?: number;
  limit?: number;
}

function resolvePaging({ page, limit, search }: DashboardDetailParams) {
  const take = Math.min(100, Math.max(1, Math.trunc(Number(limit)) || 15));
  const current = Math.max(1, Math.trunc(Number(page)) || 1);
  return { take, skip: (current - 1) * take, search: String(search ?? "").trim() };
}

/** Semua voucher yang menunggu dalam cakupan pengguna, per halaman. */
export async function fetchWaitingVoucherPage(user: DashboardUser, params: DashboardDetailParams) {
  const { take, skip, search } = resolvePaging(params);
  const contains = { contains: search, mode: "insensitive" as const };
  return listWaitingVouchers(
    {
      ...resolveDashboardScope(user, params),
      status: "UNUSED",
      member: { isActive: true },
      ...(search
        ? {
            OR: [
              { voucherCode: contains },
              { reward: { name: contains } },
              { member: { name: contains } },
              { member: { code: contains } },
            ],
          }
        : {}),
    },
    { skip, take, now: new Date() }
  );
}

// ponytail: peringkat dihitung ulang tiap halaman dan dibatasi 3.000 teratas;
// pindahkan ke kolom Perolehan Poin tersimpan bila member jauh lebih banyak
const TOP_MEMBERS_MAX = 3000;

/** Member menurut Perolehan Poin, per halaman. Nomor urut tetap sama saat dicari. */
export async function fetchTopMemberPage(
  user: DashboardUser,
  params: DashboardDetailParams
): Promise<{ total: number; items: Array<ScopedTopMemberEntry & { rank: number }> }> {
  const { take, skip, search } = resolvePaging(params);
  const scope = resolveDashboardScope(user, params);
  const activeCount = await prisma.member.count({ where: { ...scope, isActive: true } });
  const ranked = await getScopedTopMembersByEarned({
    ...scope,
    limit: Math.min(activeCount, TOP_MEMBERS_MAX),
  });
  const needle = search.toLowerCase();
  const found = ranked
    .map((m, i) => ({ ...m, rank: i + 1 }))
    .filter((m) => m.name.toLowerCase().includes(needle) || m.code.toLowerCase().includes(needle));
  return { total: found.length, items: found.slice(skip, skip + take) };
}

export async function fetchAdminDashboardData(
  user: DashboardUser,
  filters?: AdminDashboardFilters
) {
  const scopeWhere = resolveDashboardScope(user, filters);
  const { brandId: scopedBrandId, branchId: scopedBranchId } = scopeWhere;

  const referenceNow = filters?.now ?? new Date();
  const resolvedPeriod = resolveDashboardPeriod({
    period: filters?.period,
    from: filters?.from,
    to: filters?.to,
    now: referenceNow,
  });

  const wibTodayStr = toWibDateKey(referenceNow);
  const startOfMonth = wibDateStartUtc(`${wibTodayStr.slice(0, 8)}01`);

  // Pembanding digeser sejauh panjang periode dan berhenti di jam yang
  // sama, supaya hari yang masih berjalan tidak dibandingkan dengan satu hari penuh.
  const shiftMs = resolvedPeriod.dayCount * 24 * 60 * 60 * 1000;
  const previousStart = new Date(resolvedPeriod.startDate.getTime() - shiftMs);
  const previousEnd = new Date(
    Math.min(resolvedPeriod.endDate.getTime(), referenceNow.getTime()) - shiftMs
  );
  const waitingWhere = {
    ...scopeWhere,
    status: "UNUSED" as const,
    member: { isActive: true },
  };
  const weekStart = wibDateStartUtc(
    toWibDateKey(new Date(referenceNow.getTime() - 6 * 86_400_000))
  );
  const waWhereBrand = scopedBrandId ? { brandId: scopedBrandId } : {};

  const [
    totalMembers,
    activeMembers,
    newMembersInPeriod,
    periodTransactions,
    pointsCirculatingAgg,
    pointsRedeemedPeriodAgg,
    topMembers,
    recentActivities,
    waLogsThisMonth,
    brands,
    outlets,
    smOutletRanking,
    smUsers,
    previousPeriodAgg,
    waitingVouchers,
    previousNewMembers,
    weekMembers,
    weekLedger,
    waLogsThisWeek,
  ] = await Promise.all([
    prisma.member.count({ where: scopeWhere }),
    prisma.member.count({ where: { ...scopeWhere, isActive: true } }),
    prisma.member.count({
      where: {
        ...scopeWhere,
        createdAt: { gte: resolvedPeriod.startDate, lte: resolvedPeriod.endDate },
      },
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
    getScopedTopMembersByEarned({
      brandId: scopedBrandId,
      branchId: scopedBranchId,
      limit: 5,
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
      where: { ...waWhereBrand, createdAt: { gte: startOfMonth } },
      _count: { _all: true },
    }),
    user.role === "GM"
      ? prisma.brand.findMany({
          orderBy: { name: "asc" },
          select: {
            id: true,
            slug: true,
            name: true,
            logoUrl: true,
            isActive: true,
            primaryColor: true,
          },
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
    user.role === "GM"
      ? prisma.user.findMany({
          where: {
            role: "SM",
            isActive: true,
            branchId: { not: null },
            ...(scopedBrandId ? { brandId: scopedBrandId } : {}),
            ...(scopedBranchId ? { branchId: scopedBranchId } : {}),
          },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          select: {
            id: true,
            name: true,
            branchId: true,
            brandId: true,
          },
        })
      : Promise.resolve([]),
    prisma.transaction.aggregate({
      where: {
        ...scopeWhere,
        isVoided: false,
        createdAt: { gte: previousStart, lte: previousEnd },
      },
      _count: true,
      _sum: { amount: true },
    }),
    scopedBranchId
      ? listWaitingVouchers(waitingWhere, { take: 5, now: referenceNow })
      : { total: 0, items: [] },
    prisma.member.count({
      where: { ...scopeWhere, createdAt: { gte: previousStart, lte: previousEnd } },
    }),
    prisma.member.findMany({
      where: { ...scopeWhere, createdAt: { gte: weekStart } },
      select: { createdAt: true },
    }),
    prisma.pointLedger.findMany({
      where: { ...scopeWhere, createdAt: { gte: weekStart } },
      select: { createdAt: true, points: true },
    }),
    prisma.waMessageLog.groupBy({
      by: ["status"],
      where: { ...waWhereBrand, createdAt: { gte: weekStart } },
      _count: { _all: true },
    }),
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

  // Bucket tren untuk grafik transaksi (mengikuti filter periode terpadu)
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
  const waWeekCount = (status: string) =>
    waLogsThisWeek.find((row) => row.status === status)?._count._all ?? 0;
  const waThisWeek = {
    sent: waWeekCount("SENT"),
    skipped: waWeekCount("SKIPPED"),
    failed: waWeekCount("FAILED"),
  };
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
  let topStoreManagers: TopStoreManagerItem[] = [];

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
        brandLogoUrl: brandLookup.get(o.brandId)?.logoUrl ?? null,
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

    const rankingByBranch = new Map(outletRankings.map((r) => [r.branchId, r]));
    const comparisonByBranch = new Map(
      outletComparisons.map((o) => [o.branchId, o])
    );

    const activeManagers: TopStoreManagerItem[] = [];
    for (const sm of smUsers) {
      if (!sm.branchId) continue;
      const ranking = rankingByBranch.get(sm.branchId);
      const comp = comparisonByBranch.get(sm.branchId);
      if (!ranking) continue;
      activeManagers.push({
        id: sm.id,
        name: sm.name,
        branchId: sm.branchId,
        branchName: ranking.branchName,
        brandId: ranking.brandId,
        brandName: ranking.brandName,
        totalScore: ranking.totalScore,
        maxTotalScore: ranking.maxTotalScore,
        tier: ranking.tier,
        txCount: comp?.txCount ?? 0,
        omzet: comp?.omzet ?? 0,
      });
    }
    topStoreManagers = sortStoreManagers(activeManagers);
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
      previousNewMembers,
      memberTrend: sevenDayTrend(
        totalMembers,
        weekMembers.map((m) => ({ createdAt: m.createdAt, delta: 1 })),
        referenceNow
      ),
      pointsTrend: sevenDayTrend(
        pointsCirculating,
        weekLedger.map((l) => ({ createdAt: l.createdAt, delta: l.points })),
        referenceNow
      ),
      periodTransactionCount: periodTransactions.length,
      periodOmzet,
      periodPointsEarned,
      shiftSummary,
      pointsCirculating,
      pointsRedeemed,
      redemptionRatePct,
    },
    avgTxPerBucket,
    avgOmzetInPeriod,
    chartPoints,
    topMembers,
    recentActivities,
    waThisMonth,
    waThisWeek,
    brandComparisons,
    outletComparisons,
    smOutletRanking,
    outletRankings,
    topStoreManagers,
    previousPeriod: {
      count: previousPeriodAgg._count,
      omzet: previousPeriodAgg._sum.amount ?? 0,
    },
    waitingVouchers,
  };
}
