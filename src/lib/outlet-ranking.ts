import prisma from "@/lib/prisma";
import {
  OUTLET_NEW_MEMBER_MONTHLY_TARGET,
  OUTLET_RANKING_MAX_INDICATOR_SCORE,
  OUTLET_RANKING_MAX_TOTAL_SCORE,
  OUTLET_RANKING_SILVER_THRESHOLD,
  OUTLET_REPEAT_GREEN_DAYS_TARGET,
  REPEAT_VISIT_DAILY_TARGET,
} from "@/lib/outlet-constants";
import {
  classifyRepeatVisitAlert,
  computeDailyRepeatVisitsFromTransactions,
  getOutletDailyRepeatVisits,
  getWibDayBounds,
  toWibDateString,
  type RepeatVisitTransactionInput,
} from "@/lib/outlet-metrics";

export type OutletRankingTier = "Putih" | "Silver" | "Gold";

export {
  OUTLET_RANKING_MAX_INDICATOR_SCORE,
  OUTLET_RANKING_MAX_TOTAL_SCORE,
  OUTLET_NEW_MEMBER_MONTHLY_TARGET,
  OUTLET_REPEAT_GREEN_DAYS_TARGET,
};

export interface OutletRankingBreakdown {
  greenDaysCount: number;
  repeatDaysTarget: number;
  repeatDailyMemberTarget: number;
  repeatScore: number;
  newMembersCount: number;
  newMembersTarget: number;
  newMemberScore: number;
  totalScore: number;
  maxTotalScore: number;
  tier: OutletRankingTier;
}

export interface OutletMonthlyRanking extends OutletRankingBreakdown {
  branchId: string;
  branchName: string;
  brandId: string;
  brandName: string;
  brandLogoUrl?: string | null;
  isActive: boolean;
  monthKey: string;
  monthLabel: string;
  from: string;
  to: string;
}

export interface OutletRankingBranchInput {
  id: string;
  name: string;
  brandId: string;
  brandName: string;
  brandLogoUrl?: string | null;
  isActive: boolean;
}

/**
 * Klasifikasi Peringkat Outlet bulanan berdasarkan total skor (0-150):
 * Putih (0-99), Silver (100-149), Gold (150).
 */
export function classifyOutletRankingTier(totalScore: number): OutletRankingTier {
  if (totalScore >= OUTLET_RANKING_MAX_TOTAL_SCORE) return "Gold";
  if (totalScore >= OUTLET_RANKING_SILVER_THRESHOLD) return "Silver";
  return "Putih";
}

/**
 * Menghitung skor dan peringkat outlet dari metrik hari hijau repeat & member baru bulan berjalan.
 */
export function computeOutletRankingFromMetrics(params: {
  greenDaysCount: number;
  newMembersCount: number;
}): OutletRankingBreakdown {
  const safeGreenDays = Number.isFinite(params.greenDaysCount)
    ? Math.max(0, Math.floor(params.greenDaysCount))
    : 0;
  const safeNewMembers = Number.isFinite(params.newMembersCount)
    ? Math.max(0, Math.floor(params.newMembersCount))
    : 0;

  const repeatScore = Math.min(
    OUTLET_RANKING_MAX_INDICATOR_SCORE,
    Math.round(safeGreenDays * 2.5)
  );
  const newMemberScore = Math.min(
    OUTLET_RANKING_MAX_INDICATOR_SCORE,
    Math.round(safeNewMembers * 1.5)
  );
  const totalScore = repeatScore + newMemberScore;

  return {
    greenDaysCount: safeGreenDays,
    repeatDaysTarget: OUTLET_REPEAT_GREEN_DAYS_TARGET,
    repeatDailyMemberTarget: REPEAT_VISIT_DAILY_TARGET,
    repeatScore,
    newMembersCount: safeNewMembers,
    newMembersTarget: OUTLET_NEW_MEMBER_MONTHLY_TARGET,
    newMemberScore,
    totalScore,
    maxTotalScore: OUTLET_RANKING_MAX_TOTAL_SCORE,
    tier: classifyOutletRankingTier(totalScore),
  };
}

function getWibMonthWindow(now: Date = new Date()) {
  const to = toWibDateString(now);
  const monthKey = to.slice(0, 7);
  const from = `${monthKey}-01`;
  const { start } = getWibDayBounds(from);
  const { end } = getWibDayBounds(to);
  const monthLabel = new Intl.DateTimeFormat("id-ID", {
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(start);

  return { monthKey, monthLabel, from, to, start, end };
}

/**
 * Mengambil Peringkat Outlet bulan kalender Asia/Jakarta berjalan untuk 1 outlet.
 */
export async function getOutletMonthlyRanking(
  branchId: string,
  now: Date = new Date()
): Promise<OutletMonthlyRanking> {
  const window = getWibMonthWindow(now);

  const [branch, repeatSummary, newMembersCount] = await Promise.all([
    prisma.branch.findUnique({
      where: { id: branchId },
      select: {
        id: true,
        name: true,
        brandId: true,
        isActive: true,
        brand: { select: { name: true, logoUrl: true } },
      },
    }),
    getOutletDailyRepeatVisits({
      branchId,
      from: window.from,
      to: window.to,
    }),
    prisma.member.count({
      where: {
        branchId,
        createdAt: { gte: window.start, lte: window.end },
      },
    }),
  ]);

  const breakdown = computeOutletRankingFromMetrics({
    greenDaysCount: repeatSummary.greenDaysCount,
    newMembersCount,
  });

  return {
    ...breakdown,
    branchId,
    branchName: branch?.name ?? "-",
    brandId: branch?.brandId ?? "",
    brandName: branch?.brand.name ?? "-",
    brandLogoUrl: branch?.brand.logoUrl ?? null,
    isActive: branch?.isActive ?? false,
    monthKey: window.monthKey,
    monthLabel: window.monthLabel,
    from: window.from,
    to: window.to,
  };
}

/**
 * Mengambil rekap Peringkat Outlet bulan kalender Asia/Jakarta berjalan secara batch untuk banyak outlet.
 */
export async function getOutletsMonthlyRankings(params: {
  branches: OutletRankingBranchInput[];
  now?: Date;
}): Promise<OutletMonthlyRanking[]> {
  const { branches, now = new Date() } = params;
  if (branches.length === 0) return [];

  const window = getWibMonthWindow(now);
  const branchIds = branches.map((b) => b.id);

  const [newMemberGroups, transactions] = await Promise.all([
    prisma.member.groupBy({
      by: ["branchId"],
      where: {
        branchId: { in: branchIds },
        createdAt: { gte: window.start, lte: window.end },
      },
      _count: { _all: true },
    }),
    prisma.transaction.findMany({
      where: {
        branchId: { in: branchIds },
        isVoided: false,
        createdAt: { gte: window.start, lte: window.end },
      },
      select: {
        branchId: true,
        memberId: true,
        createdAt: true,
        member: { select: { createdAt: true } },
      },
    }),
  ]);

  const newMembersByBranch = new Map(
    newMemberGroups.map((g) => [g.branchId, g._count._all])
  );

  // Kelompokkan transaksi per outlet dan kumpulkan kandidat member yang daftar pada bulan ini
  const txsByBranch = new Map<string, RepeatVisitTransactionInput[]>();
  const candidateMemberIdsSet = new Set<string>();
  for (const tx of transactions) {
    let list = txsByBranch.get(tx.branchId);
    if (!list) {
      list = [];
      txsByBranch.set(tx.branchId, list);
    }
    list.push({
      memberId: tx.memberId,
      createdAt: tx.createdAt,
      memberCreatedAt: tx.member.createdAt,
    });
    if (toWibDateString(tx.member.createdAt) >= window.from) {
      candidateMemberIdsSet.add(tx.memberId);
    }
  }

  // Cek transaksi non-void sebelum awal bulan agar member baru di bulan ini yang punya histori lebih awal tetap akurat
  const priorTxByBranch = new Map<string, Map<string, string>>();
  if (candidateMemberIdsSet.size > 0) {
    const priorGroups = await prisma.transaction.groupBy({
      by: ["branchId", "memberId"],
      where: {
        branchId: { in: branchIds },
        isVoided: false,
        memberId: { in: Array.from(candidateMemberIdsSet) },
        createdAt: { lt: window.start },
      },
      _min: { createdAt: true },
    });

    for (const g of priorGroups) {
      if (!g._min.createdAt) continue;
      let map = priorTxByBranch.get(g.branchId);
      if (!map) {
        map = new Map<string, string>();
        priorTxByBranch.set(g.branchId, map);
      }
      map.set(g.memberId, toWibDateString(g._min.createdAt));
    }
  }

  const rankings: OutletMonthlyRanking[] = branches.map((branch) => {
    const branchTxs = txsByBranch.get(branch.id) ?? [];
    const priorMap = priorTxByBranch.get(branch.id);
    const countsByDate = computeDailyRepeatVisitsFromTransactions(
      branchTxs,
      priorMap
    );

    let greenDaysCount = 0;
    for (const count of countsByDate.values()) {
      if (classifyRepeatVisitAlert(count) === "GREEN") {
        greenDaysCount += 1;
      }
    }

    const newMembersCount = newMembersByBranch.get(branch.id) ?? 0;
    const breakdown = computeOutletRankingFromMetrics({
      greenDaysCount,
      newMembersCount,
    });

    return {
      ...breakdown,
      branchId: branch.id,
      branchName: branch.name,
      brandId: branch.brandId,
      brandName: branch.brandName,
      brandLogoUrl: branch.brandLogoUrl ?? null,
      isActive: branch.isActive,
      monthKey: window.monthKey,
      monthLabel: window.monthLabel,
      from: window.from,
      to: window.to,
    };
  });

  rankings.sort(
    (a, b) =>
      b.totalScore - a.totalScore ||
      Number(b.isActive) - Number(a.isActive) ||
      b.greenDaysCount - a.greenDaysCount ||
      b.newMembersCount - a.newMembersCount ||
      a.branchName.localeCompare(b.branchName)
  );

  return rankings;
}
