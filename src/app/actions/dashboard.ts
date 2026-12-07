"use server";

import prisma from "@/lib/prisma";
import {
  requireManager,
  resolveBrandScope,
  resolveBranchScope,
} from "@/lib/auth-guard";
import { getLevelFromTotal } from "@/lib/points";
import { computeRedemptionRate } from "@/lib/dashboard-metrics";
import { Shift } from "@prisma/client";

function toWibDateKey(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function getWibDayStart(daysAgo = 0): Date {
  const now = new Date();
  const wibTodayStr = toWibDateKey(now);
  const [y, m, d] = wibTodayStr.split("-").map(Number);
  const startUtc = new Date(Date.UTC(y, m - 1, d, 0, 0, 0) - 7 * 60 * 60 * 1000);
  startUtc.setUTCDate(startUtc.getUTCDate() - daysAgo);
  return startUtc;
}

export async function getAdminDashboardData(filters?: {
  brandId?: string;
  branchId?: string;
}) {
  const user = await requireManager();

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

  const todayStart = getWibDayStart(0);
  const sevenDaysStart = getWibDayStart(6);
  const prevWeekStart = getWibDayStart(13);
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  const now = new Date();
  const wibTodayStr = toWibDateKey(now);
  const [currentYear, currentMonth] = wibTodayStr.split("-").map(Number);
  const startOfMonth = new Date(
    Date.UTC(currentYear, currentMonth - 1, 1, 0, 0, 0) - 7 * 60 * 60 * 1000
  );

  const waWhereBrand = scopedBrandId ? { brandId: scopedBrandId } : {};

  const [
    totalMembers,
    activeMembers,
    membersBefore7Days,
    newMembersPrevWeek,
    last7DaysMembers,
    todayTransactions,
    pointsCirculatingAgg,
    pointsRedeemedAgg,
    pointsBefore7DaysAgg,
    last7DaysLedger,
    last7DaysTransactions,
    balanceGroups,
    earnedGroups,
    recentActivities,
    waLogsLast7Days,
    waLogsThisMonth,
    brands,
    outlets,
  ] = await Promise.all([
    prisma.member.count({ where: scopeWhere }),
    prisma.member.count({ where: { ...scopeWhere, isActive: true } }),
    prisma.member.count({ where: { ...scopeWhere, createdAt: { lt: sevenDaysStart } } }),
    prisma.member.count({
      where: { ...scopeWhere, createdAt: { gte: prevWeekStart, lt: sevenDaysStart } },
    }),
    prisma.member.findMany({
      where: { ...scopeWhere, createdAt: { gte: sevenDaysStart } },
      select: { createdAt: true },
    }),
    prisma.transaction.findMany({
      where: { ...scopeWhere, isVoided: false, createdAt: { gte: todayStart } },
      select: { shift: true, amount: true, pointsEarned: true },
    }),
    prisma.pointLedger.aggregate({
      where: scopeWhere,
      _sum: { points: true },
    }),
    prisma.pointLedger.aggregate({
      where: { ...scopeWhere, type: "REDEEM" },
      _sum: { points: true },
    }),
    prisma.pointLedger.aggregate({
      where: { ...scopeWhere, createdAt: { lt: sevenDaysStart } },
      _sum: { points: true },
    }),
    prisma.pointLedger.findMany({
      where: { ...scopeWhere, createdAt: { gte: sevenDaysStart } },
      select: { points: true, createdAt: true },
    }),
    prisma.transaction.findMany({
      where: { ...scopeWhere, isVoided: false, createdAt: { gte: sevenDaysStart } },
      select: { amount: true, pointsEarned: true, createdAt: true },
    }),
    prisma.pointLedger.groupBy({
      by: ["memberId"],
      where: scopeWhere,
      _sum: { points: true },
      orderBy: { _sum: { points: "desc" } },
      take: 10,
    }),
    prisma.pointLedger.groupBy({
      by: ["memberId"],
      where: {
        ...scopeWhere,
        OR: [
          {
            type: "EARN",
            OR: [{ transactionId: null }, { transaction: { isVoided: false } }],
          },
          { type: "BONUS" },
          { type: "ADJUST", points: { gt: 0 } },
        ],
      },
      _sum: { points: true },
    }),
    prisma.pointLedger.findMany({
      where: scopeWhere,
      orderBy: { createdAt: "desc" },
      take: 5,
      include: {
        member: { select: { name: true, code: true } },
        branch: { select: { name: true } },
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
  ]);

  const shiftSummary: Record<Shift, { count: number; omzet: number; points: number }> = {
    PAGI: { count: 0, omzet: 0, points: 0 },
    SIANG: { count: 0, omzet: 0, points: 0 },
    MALAM: { count: 0, omzet: 0, points: 0 },
  };
  let todayOmzet = 0;
  for (const tx of todayTransactions) {
    todayOmzet += tx.amount;
    shiftSummary[tx.shift].count += 1;
    shiftSummary[tx.shift].omzet += tx.amount;
    shiftSummary[tx.shift].points += tx.pointsEarned;
  }

  const chartMap = new Map<
    string,
    {
      dateKey: string;
      label: string;
      fullDateLabel: string;
      omzet: number;
      transaksi: number;
      poin: number;
    }
  >();
  const dailyMemberAdditions = new Map<string, number>();
  const dailyLedgerDelta = new Map<string, number>();

  for (let i = 6; i >= 0; i--) {
    const d = getWibDayStart(i);
    const key = toWibDateKey(d);
    const label = new Intl.DateTimeFormat("id-ID", {
      day: "numeric",
      month: "short",
      timeZone: "Asia/Jakarta",
    }).format(d);
    const fullDateLabel = new Intl.DateTimeFormat("id-ID", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Jakarta",
    }).format(d);
    chartMap.set(key, {
      dateKey: key,
      label,
      fullDateLabel,
      omzet: 0,
      transaksi: 0,
      poin: 0,
    });
    dailyMemberAdditions.set(key, 0);
    dailyLedgerDelta.set(key, 0);
  }
  for (const tx of last7DaysTransactions) {
    const key = toWibDateKey(tx.createdAt);
    const bucket = chartMap.get(key);
    if (bucket) {
      bucket.omzet += tx.amount;
      bucket.transaksi += 1;
      bucket.poin += tx.pointsEarned;
    }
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

  const chart7Days = Array.from(chartMap.values());

  // Hitung tren kumulatif 7 hari untuk sparkline Total Member & Poin Beredar
  let runningMembers = membersBefore7Days;
  let runningPoints = pointsBefore7DaysAgg._sum.points ?? 0;
  const memberTrend7Days: number[] = [];
  const pointsTrend7Days: number[] = [];
  for (const day of chart7Days) {
    runningMembers += dailyMemberAdditions.get(day.dateKey) ?? 0;
    runningPoints += dailyLedgerDelta.get(day.dateKey) ?? 0;
    memberTrend7Days.push(runningMembers);
    pointsTrend7Days.push(runningPoints);
  }

  const newMembersThisWeek = last7DaysMembers.length;
  const memberGrowthPct =
    newMembersPrevWeek > 0
      ? Math.round(((newMembersThisWeek - newMembersPrevWeek) / newMembersPrevWeek) * 100)
      : null;

  const pointsCirculating = pointsCirculatingAgg._sum.points ?? 0;
  const pointsRedeemed = Math.abs(pointsRedeemedAgg._sum.points ?? 0);
  const redemptionRatePct = computeRedemptionRate(pointsRedeemed, pointsCirculating);
  const avgOmzet7Days = Math.round(
    chart7Days.reduce((sum, d) => sum + d.omzet, 0) / Math.max(chart7Days.length, 1)
  );

  const earnedMap = new Map<string, number>();
  for (const g of earnedGroups) {
    earnedMap.set(g.memberId, g._sum.points ?? 0);
  }
  const topIds = balanceGroups.map((g) => g.memberId);
  const topMembersData =
    topIds.length > 0
      ? await prisma.member.findMany({
          where: { id: { in: topIds }, isActive: true },
          select: { id: true, code: true, name: true, brandId: true },
        })
      : [];
  const memberInfoMap = new Map(topMembersData.map((m) => [m.id, m]));

  const topMembers: Array<{
    id: string;
    code: string;
    name: string;
    balance: number;
    level: string;
  }> = [];

  for (const g of balanceGroups) {
    const info = memberInfoMap.get(g.memberId);
    if (!info) continue;
    const totalEarned = earnedMap.get(g.memberId) ?? 0;
    const level = await getLevelFromTotal(totalEarned, info.brandId);
    topMembers.push({
      id: info.id,
      code: info.code,
      name: info.name,
      balance: g._sum.points ?? 0,
      level,
    });
    if (topMembers.length >= 5) break;
  }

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

  // Perbandingan antar outlet & antar brand (khusus GM)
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

  if (user.role === "GM") {
    const [txByBranch, membersByBranch] = await Promise.all([
      prisma.transaction.groupBy({
        by: ["branchId"],
        where: {
          isVoided: false,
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
    ]);

    const txBranchMap = new Map(txByBranch.map((t) => [t.branchId, t]));
    const memBranchMap = new Map(membersByBranch.map((m) => [m.branchId, m._count._all]));
    const brandLookup = new Map(brands.map((b) => [b.id, b]));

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

  return {
    role: user.role,
    scope: {
      brandId: scopedBrandId ?? "ALL",
      branchId: scopedBranchId ?? "ALL",
      brandName: user.brandName,
      branchName: user.branchName,
    },
    brands,
    outlets,
    kpis: {
      totalMembers,
      activeMembers,
      newMembersThisWeek,
      newMembersPrevWeek,
      memberGrowthPct,
      memberTrend7Days,
      todayTransactionCount: todayTransactions.length,
      todayOmzet,
      shiftSummary,
      pointsCirculating,
      pointsTrend7Days,
      pointsRedeemed,
      redemptionRatePct,
    },
    avgOmzet7Days,
    chart7Days,
    topMembers,
    recentActivities,
    waSummary,
    waThisMonth,
    brandComparisons,
    outletComparisons,
  };
}
