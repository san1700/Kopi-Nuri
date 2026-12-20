import {
  OUTLET_RANKING_MAX_TOTAL_SCORE,
  OUTLET_RANKING_SILVER_THRESHOLD,
  REPEAT_VISIT_DAILY_TARGET,
} from "@/lib/outlet-constants";
import type {
  OutletMonthlyRanking,
  OutletRankingTier,
} from "@/lib/outlet-ranking";

export { OUTLET_RANKING_SILVER_THRESHOLD };
export const OUTLET_RANKING_GOLD_THRESHOLD = OUTLET_RANKING_MAX_TOTAL_SCORE;

export interface OutletRankingSummaryPartition {
  activeItems: OutletMonthlyRanking[];
  inactiveItems: OutletMonthlyRanking[];
  inactiveCount: number;
  activeTierCounts: Record<OutletRankingTier, number>;
}

export interface StackedScoreSegments {
  repeatPct: number;
  newMemberPct: number;
  totalPct: number;
  silverMarkerPct: number;
  goldMarkerPct: number;
}

function roundPct(value: number): number {
  return Number(value.toFixed(2));
}

function sanitizeNonNegative(value: number): number {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

/**
 * Memisahkan outlet aktif vs nonaktif / Tahap 2 serta menghitung ringkasan
 * tier (Gold, Silver, Putih) hanya dari outlet aktif.
 */
export function partitionOutletRankings(
  items: OutletMonthlyRanking[]
): OutletRankingSummaryPartition {
  const activeItems: OutletMonthlyRanking[] = [];
  const inactiveItems: OutletMonthlyRanking[] = [];
  const activeTierCounts: Record<OutletRankingTier, number> = {
    Gold: 0,
    Silver: 0,
    Putih: 0,
  };

  for (const item of items) {
    if (item.isActive) {
      activeItems.push(item);
      activeTierCounts[item.tier] += 1;
    } else {
      inactiveItems.push(item);
    }
  }

  return {
    activeItems,
    inactiveItems,
    inactiveCount: inactiveItems.length,
    activeTierCounts,
  };
}

/**
 * Menghitung persentase dua segmen bar skor (Hari Hijau + Member Baru) dan
 * posisi garis ambang Silver (100) serta Gold (150) terhadap maxTotalScore.
 */
export function computeStackedScoreSegments(params: {
  repeatScore: number;
  newMemberScore: number;
  maxTotalScore?: number;
}): StackedScoreSegments {
  const maxTotal =
    params.maxTotalScore !== undefined &&
    Number.isFinite(params.maxTotalScore) &&
    params.maxTotalScore > 0
      ? params.maxTotalScore
      : OUTLET_RANKING_MAX_TOTAL_SCORE;

  const safeRepeat = sanitizeNonNegative(params.repeatScore);
  const safeNewMember = sanitizeNonNegative(params.newMemberScore);

  const clampedRepeat = Math.min(safeRepeat, maxTotal);
  const clampedNewMember = Math.min(
    safeNewMember,
    Math.max(0, maxTotal - clampedRepeat)
  );
  const clampedTotal = clampedRepeat + clampedNewMember;

  return {
    repeatPct: roundPct((clampedRepeat / maxTotal) * 100),
    newMemberPct: roundPct((clampedNewMember / maxTotal) * 100),
    totalPct: roundPct((clampedTotal / maxTotal) * 100),
    silverMarkerPct: Math.min(
      100,
      roundPct((OUTLET_RANKING_SILVER_THRESHOLD / maxTotal) * 100)
    ),
    goldMarkerPct: Math.min(
      100,
      roundPct((OUTLET_RANKING_GOLD_THRESHOLD / maxTotal) * 100)
    ),
  };
}

/**
 * Mengambil target harian kunjungan ulang dari payload item pertama dengan
 * fallback ke target default sistem (5 member/hari).
 */
export function resolveRepeatDailyTarget(
  items: ReadonlyArray<Pick<OutletMonthlyRanking, "repeatDailyMemberTarget">>
): number {
  const firstTarget = items[0]?.repeatDailyMemberTarget;
  if (
    firstTarget !== undefined &&
    Number.isFinite(firstTarget) &&
    firstTarget > 0
  ) {
    return Math.floor(firstTarget);
  }
  return REPEAT_VISIT_DAILY_TARGET;
}

/**
 * Menyaring daftar rekap outlet sesuai saklar "Hanya outlet aktif".
 * Jika `selectedBranchId` menunjuk ke outlet nonaktif yang sedang dibuka,
 * outlet tersebut tetap disertakan agar tampilan tidak kosong.
 */
export function filterVisibleOutletRankings(
  items: OutletMonthlyRanking[],
  onlyActive: boolean,
  selectedBranchId?: string
): OutletMonthlyRanking[] {
  if (!onlyActive) return items;
  return items.filter(
    (item) =>
      item.isActive ||
      (selectedBranchId !== undefined && item.branchId === selectedBranchId)
  );
}
