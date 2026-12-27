"use server";

import prisma from "@/lib/prisma";
import { requireManager, requireSM } from "@/lib/auth-guard";
import {
  queryRedemptionList,
  queryReportSummary,
  queryTransactionList,
  reportFilterSchema,
  reportListSchema,
  type ReportFilter,
  type ReportListParams,
} from "@/lib/laporan";
import {
  getOutletDailyRepeatVisits,
  getOutletTodayRepeatVisitAlert,
  toWibDateString,
  type DailyRepeatVisitSummary,
} from "@/lib/outlet-metrics";

export interface LaporanRepeatVisitData {
  branchName: string;
  today: DailyRepeatVisitSummary;
  periodDays: DailyRepeatVisitSummary[];
  greenDaysCount: number;
}

export async function getReportTransactions(params: ReportListParams) {
  return queryTransactionList(await requireManager(), reportListSchema.parse(params));
}

export async function getReportRedemptions(params: ReportListParams) {
  return queryRedemptionList(await requireManager(), reportListSchema.parse(params));
}

/** Rekap periode; GM yang memilih satu outlet juga mendapat status kunjungan ulangnya. */
export async function getReportSummary(params: ReportFilter) {
  const user = await requireManager();
  const filter = reportFilterSchema.parse(params);
  const [summary, repeatVisit] = await Promise.all([
    queryReportSummary(user, filter),
    user.role === "GM" && filter.branchId
      ? getRepeatVisitReport(filter.branchId, filter.startDate, filter.endDate)
      : null,
  ]);
  return { ...summary, repeatVisit };
}

async function getRepeatVisitReport(
  branchId: string,
  from: string,
  to: string
): Promise<LaporanRepeatVisitData> {
  const todayStr = toWibDateString(new Date());
  const [branch, period] = await Promise.all([
    prisma.branch.findUnique({ where: { id: branchId }, select: { name: true } }),
    getOutletDailyRepeatVisits({ branchId, from, to }),
  ]);
  return {
    branchName: branch?.name ?? "Outlet",
    today:
      period.days.find((d) => d.date === todayStr) ??
      (await getOutletTodayRepeatVisitAlert(branchId)),
    periodDays: period.days,
    greenDaysCount: period.greenDaysCount,
  };
}

/** Target kunjungan ulang outlet SM: hari ini, 7 hari terakhir, dan Hari Hijau bulan ini. */
export async function getTodayTarget() {
  const user = await requireSM();
  const today = toWibDateString(new Date());
  const weekStart = toWibDateString(new Date(Date.now() - 6 * 86_400_000));
  const monthStart = `${today.slice(0, 7)}-01`;
  const { days } = await getOutletDailyRepeatVisits({
    branchId: user.branchId!,
    from: weekStart < monthStart ? weekStart : monthStart,
    to: today,
  });
  return {
    today: days[days.length - 1],
    week: days.slice(-7),
    greenDaysThisMonth: days.filter((d) => d.date >= monthStart && d.status === "GREEN").length,
  };
}
