"use server";

import prisma from "@/lib/prisma";
import {
  requireManager,
  resolveBrandScope,
  resolveBranchScope,
} from "@/lib/auth-guard";
import {
  DailyRepeatVisitSummary,
  getOutletDailyRepeatVisits,
  getOutletTodayRepeatVisitAlert,
  getWibDayBounds,
  toWibDateString,
} from "@/lib/outlet-metrics";
import { RewardCategory, Shift } from "@prisma/client";

export interface LaporanRepeatVisitData {
  branchId: string;
  branchName: string;
  today: DailyRepeatVisitSummary;
  periodFrom: string;
  periodTo: string;
  periodDays: DailyRepeatVisitSummary[];
  greenDaysCount: number;
}

function parseWibRange(from?: string, to?: string) {
  const now = new Date();
  const todayStr = toWibDateString(now);

  const defaultFromDate = new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000);
  const defaultFromStr = toWibDateString(defaultFromDate);

  const fromStr = from && /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : defaultFromStr;
  const toStr = to && /^\d{4}-\d{2}-\d{2}$/.test(to) ? to : todayStr;

  const { start: startDate } = getWibDayBounds(fromStr);
  const { end: endDate } = getWibDayBounds(toStr);

  return { todayStr, fromStr, toStr, startDate, endDate };
}

export async function getLaporanData(params: {
  from?: string;
  to?: string;
  shift?: string;
  brandId?: string;
  branchId?: string;
}) {
  const user = await requireManager();

  const scopedBrandId =
    user.role === "GM"
      ? params.brandId && params.brandId !== "ALL"
        ? params.brandId
        : undefined
      : resolveBrandScope(user, params.brandId);

  const scopedBranchId =
    user.role === "GM"
      ? params.branchId && params.branchId !== "ALL"
        ? params.branchId
        : undefined
      : resolveBranchScope(user, params.branchId);

  const scopeWhere = {
    ...(scopedBrandId ? { brandId: scopedBrandId } : {}),
    ...(scopedBranchId ? { branchId: scopedBranchId } : {}),
  };

  const { todayStr, fromStr, toStr, startDate, endDate } = parseWibRange(
    params.from,
    params.to
  );
  const includesToday = fromStr <= todayStr && todayStr <= toStr;

  const validShifts: Shift[] = ["PAGI", "SIANG", "MALAM"];
  const shiftFilter =
    params.shift && validShifts.includes(params.shift as Shift)
      ? (params.shift as Shift)
      : undefined;

  const txWhere = {
    ...scopeWhere,
    createdAt: { gte: startDate, lte: endDate },
    ...(shiftFilter ? { shift: shiftFilter } : {}),
  };

  const ledgerWhere = {
    ...scopeWhere,
    createdAt: { gte: startDate, lte: endDate },
    ...(shiftFilter ? { transaction: { shift: shiftFilter } } : {}),
  };

  const redemptionWhere = {
    ...scopeWhere,
    createdAt: { gte: startDate, lte: endDate },
    ...(shiftFilter ? { shift: shiftFilter } : {}),
  };

  const [
    transactions,
    allPeriodTransactions,
    ledgerEntries,
    redemptions,
    brands,
    outlets,
    periodRepeatResult,
    extraTodayAlert,
  ] = await Promise.all([
      prisma.transaction.findMany({
        where: txWhere,
        orderBy: { createdAt: "desc" },
        take: 100,
        include: {
          member: { select: { code: true, name: true } },
          cashier: { select: { name: true } },
          voidedBy: { select: { name: true } },
          branch: { select: { name: true } },
        },
      }),
      prisma.transaction.findMany({
        where: {
          ...scopeWhere,
          isVoided: false,
          createdAt: { gte: startDate, lte: endDate },
        },
        select: { shift: true, amount: true, pointsEarned: true },
      }),
      prisma.pointLedger.findMany({
        where: ledgerWhere,
        orderBy: { createdAt: "desc" },
        take: 100,
        include: {
          branch: { select: { name: true } },
          member: { select: { code: true, name: true } },
          transaction: { select: { shift: true } },
          createdBy: { select: { name: true } },
          redemption: {
            select: {
              id: true,
              voucherCode: true,
              status: true,
              cancelledAt: true,
              cancelReason: true,
              reward: { select: { name: true } },
              items: {
                select: {
                  slot: true,
                  reward: { select: { name: true } },
                },
              },
            },
          },
        },
      }),
      prisma.redemption.findMany({
        where: redemptionWhere,
        orderBy: { createdAt: "desc" },
        take: 200,
        include: {
          branch: { select: { name: true } },
          member: { select: { code: true, name: true } },
          reward: {
            select: { id: true, name: true, kind: true, category: true },
          },
          usedBy: { select: { name: true } },
          cancelledBy: { select: { name: true } },
          items: {
            include: {
              reward: {
                select: { id: true, name: true, category: true },
              },
            },
          },
        },
      }),
      user.role === "GM"
        ? prisma.brand.findMany({
            orderBy: { name: "asc" },
            select: { id: true, name: true, isActive: true },
          })
        : Promise.resolve([]),
      user.role === "GM"
        ? prisma.branch.findMany({
            orderBy: [{ isActive: "desc" }, { name: "asc" }],
            select: { id: true, name: true, brandId: true, isActive: true },
          })
        : Promise.resolve([]),
      scopedBranchId
        ? getOutletDailyRepeatVisits({
            branchId: scopedBranchId,
            from: fromStr,
            to: toStr,
          })
        : Promise.resolve(null),
      scopedBranchId && !includesToday
        ? getOutletTodayRepeatVisitAlert(scopedBranchId)
        : Promise.resolve(null),
    ]);

  let repeatVisitReport: LaporanRepeatVisitData | null = null;
  if (scopedBranchId && periodRepeatResult) {
    const todaySummary =
      periodRepeatResult.days.find((d) => d.date === todayStr) ??
      extraTodayAlert ??
      (await getOutletTodayRepeatVisitAlert(scopedBranchId));

    const resolvedBranchName =
      user.role === "SM"
        ? user.branchName ?? "Outlet Saya"
        : outlets.find((o) => o.id === scopedBranchId)?.name ?? "Outlet";

    repeatVisitReport = {
      branchId: scopedBranchId,
      branchName: resolvedBranchName,
      today: todaySummary,
      periodFrom: fromStr,
      periodTo: toStr,
      periodDays: periodRepeatResult.days,
      greenDaysCount: periodRepeatResult.greenDaysCount,
    };
  }

  const shiftSummary: Record<
    Shift,
    { count: number; omzet: number; points: number }
  > = {
    PAGI: { count: 0, omzet: 0, points: 0 },
    SIANG: { count: 0, omzet: 0, points: 0 },
    MALAM: { count: 0, omzet: 0, points: 0 },
  };

  for (const tx of allPeriodTransactions) {
    shiftSummary[tx.shift].count += 1;
    shiftSummary[tx.shift].omzet += tx.amount;
    shiftSummary[tx.shift].points += tx.pointsEarned;
  }

  const redemptionShiftSummary: Record<
    Shift | "UNSPECIFIED",
    { count: number; pointsSpent: number }
  > = {
    PAGI: { count: 0, pointsSpent: 0 },
    SIANG: { count: 0, pointsSpent: 0 },
    MALAM: { count: 0, pointsSpent: 0 },
    UNSPECIFIED: { count: 0, pointsSpent: 0 },
  };

  const itemAggMap = new Map<
    string,
    {
      rewardId: string;
      name: string;
      category: RewardCategory | null;
      singleCount: number;
      bundleCount: number;
      totalCount: number;
      byShift: Record<Shift, number>;
    }
  >();

  function addItemUsage(
    rewardId: string,
    name: string,
    category: RewardCategory | null,
    isBundleItem: boolean,
    shift: Shift | null
  ) {
    let entry = itemAggMap.get(rewardId);
    if (!entry) {
      entry = {
        rewardId,
        name,
        category,
        singleCount: 0,
        bundleCount: 0,
        totalCount: 0,
        byShift: { PAGI: 0, SIANG: 0, MALAM: 0 },
      };
      itemAggMap.set(rewardId, entry);
    }
    if (isBundleItem) entry.bundleCount += 1;
    else entry.singleCount += 1;
    entry.totalCount += 1;
    if (shift) {
      entry.byShift[shift] += 1;
    }
  }

  for (const r of redemptions) {
    if (r.status === "CANCELLED") continue;
    const shiftKey = r.shift ?? "UNSPECIFIED";
    redemptionShiftSummary[shiftKey].count += 1;
    redemptionShiftSummary[shiftKey].pointsSpent += r.pointsSpent;

    if (r.reward.kind === "BUNDLE" && r.items.length > 0) {
      for (const it of r.items) {
        addItemUsage(
          it.reward.id,
          it.reward.name,
          it.reward.category ?? it.slot,
          true,
          r.shift
        );
      }
    } else {
      addItemUsage(
        r.reward.id,
        r.reward.name,
        r.reward.category,
        false,
        r.shift
      );
    }
  }

  const redemptionByItem = Array.from(itemAggMap.values()).sort(
    (a, b) => b.totalCount - a.totalCount || a.name.localeCompare(b.name)
  );

  return {
    role: user.role,
    brands,
    outlets,
    filters: {
      from: fromStr,
      to: toStr,
      shift: shiftFilter ?? "ALL",
      brandId: scopedBrandId ?? "ALL",
      branchId: scopedBranchId ?? "ALL",
    },
    shiftSummary,
    transactions,
    ledgerEntries,
    redemptions,
    redemptionShiftSummary,
    redemptionByItem,
    repeatVisitReport,
  };
}
