/**
 * Helper murni untuk perhitungan, pengurutan, dan penentuan mode tampilan
 * kartu perbandingan antar brand dan antar outlet di Dashboard GM.
 */

export type ComparisonMetric = "omzet" | "txCount" | "memberCount";
export type ComparisonDisplayMode = "empty" | "spotlight" | "comparative";
export type OutletRankScope = "top5" | "bottom5" | "all";

export interface ComparisonMetricsBase {
  omzet: number;
  txCount: number;
  memberCount: number;
  brandName?: string;
  branchName?: string;
}

function toSafePositiveNumber(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return value;
}

/**
 * Menentukan mode kartu perbandingan berdasarkan jumlah entitas terlihat:
 * 0 -> empty, 1 -> spotlight (fase pilot), >= 2 -> comparative.
 */
export function resolveComparisonDisplayMode(
  visibleCount: number
): ComparisonDisplayMode {
  if (!Number.isFinite(visibleCount) || visibleCount <= 0) return "empty";
  if (visibleCount === 1) return "spotlight";
  return "comparative";
}

/**
 * Menghitung rata-rata nominal belanja per transaksi secara aman (0 saat txCount <= 0).
 */
export function computeAvgBasket(omzet: number, txCount: number): number {
  const safeOmzet = toSafePositiveNumber(omzet);
  const safeTxCount = toSafePositiveNumber(txCount);
  if (safeTxCount <= 0 || safeOmzet <= 0) return 0;
  return Math.round(safeOmzet / safeTxCount);
}

/**
 * Mengambil nilai numerik metrik perbandingan yang dipilih secara aman.
 */
export function getComparisonMetricValue(
  item: ComparisonMetricsBase,
  metric: ComparisonMetric
): number {
  switch (metric) {
    case "txCount":
      return toSafePositiveNumber(item.txCount);
    case "memberCount":
      return toSafePositiveNumber(item.memberCount);
    case "omzet":
    default:
      return toSafePositiveNumber(item.omzet);
  }
}

/**
 * Menghitung total grup untuk suatu metrik perbandingan.
 */
export function computeComparisonTotal(
  items: readonly ComparisonMetricsBase[],
  metric: ComparisonMetric
): number {
  return items.reduce(
    (sum, item) => sum + getComparisonMetricValue(item, metric),
    0
  );
}

/**
 * Menghitung persentase kontribusi terhadap total grup (0–100, 1 desimal).
 */
export function computeSharePct(value: number, total: number): number {
  const safeValue = toSafePositiveNumber(value);
  const safeTotal = toSafePositiveNumber(total);
  if (safeTotal <= 0 || safeValue <= 0) return 0;
  const pct = (safeValue / safeTotal) * 100;
  return Math.min(100, Number(pct.toFixed(1)));
}

const TIE_BREAK_ORDER: Record<ComparisonMetric, readonly ComparisonMetric[]> = {
  omzet: ["omzet", "txCount", "memberCount"],
  txCount: ["txCount", "omzet", "memberCount"],
  memberCount: ["memberCount", "omzet", "txCount"],
};

function getItemSortLabel(item: ComparisonMetricsBase): string {
  return item.branchName ?? item.brandName ?? "";
}

/**
 * Mengurutkan item perbandingan secara menurun berdasarkan metrik terpilih
 * tanpa memutasi array sumber.
 */
export function sortComparisonItems<T extends ComparisonMetricsBase>(
  items: readonly T[],
  metric: ComparisonMetric = "omzet"
): T[] {
  const order = TIE_BREAK_ORDER[metric];
  return [...items].sort((a, b) => {
    for (const key of order) {
      const diff =
        getComparisonMetricValue(b, key) - getComparisonMetricValue(a, key);
      if (diff !== 0) return diff;
    }
    return getItemSortLabel(a).localeCompare(getItemSortLabel(b), "id");
  });
}

/**
 * Menyaring daftar outlet untuk kartu perbandingan sesuai saklar "Hanya outlet aktif",
 * sambil tetap menampilkan outlet nonaktif apabila sedang dipilih (`selectedBranchId`).
 */
export function filterVisibleOutletComparisons<
  T extends { branchId: string; isActive: boolean }
>(
  items: readonly T[],
  onlyActive: boolean,
  selectedBranchId?: string
): T[] {
  if (!onlyActive) return [...items];
  return items.filter(
    (o) =>
      o.isActive ||
      (selectedBranchId !== undefined && o.branchId === selectedBranchId)
  );
}

/**
 * Mengambil irisan daftar outlet terurut sesuai cakupan peringkat (Top 5, Bottom 5, atau Semua)
 * dengan tetap mempertahankan nomor peringkat asli (1..N).
 */
export function sliceOutletsByRankScope<T>(
  sortedDescItems: readonly T[],
  rankScope: OutletRankScope
): Array<{ item: T; rank: number }> {
  const ranked = sortedDescItems.map((item, idx) => ({
    item,
    rank: idx + 1,
  }));

  if (rankScope === "top5") {
    return ranked.slice(0, 5);
  }
  if (rankScope === "bottom5") {
    return ranked.slice(-5);
  }
  return ranked;
}

/**
 * Menghitung persentase panjang batang horizontal relatif terhadap nilai maksimum di daftar (0–100).
 */
export function computeBarRelativePct(value: number, maxValue: number): number {
  const safeValue = toSafePositiveNumber(value);
  const safeMax = toSafePositiveNumber(maxValue);
  if (safeMax <= 0 || safeValue <= 0) return 0;
  return Math.min(100, Math.round((safeValue / safeMax) * 100));
}

/**
 * Memformat angka ringkas untuk label tengah Donut Chart (misal Rp 125.0M atau Rp 50K).
 */
export function formatCompactComparisonCenterValue(
  metric: ComparisonMetric,
  value: number
): string {
  const safe = toSafePositiveNumber(value);

  if (metric === "omzet") {
    if (safe >= 1_000_000_000) {
      return `Rp ${(safe / 1_000_000_000).toFixed(1)}B`;
    }
    if (safe >= 1_000_000) {
      return `Rp ${(safe / 1_000_000).toFixed(1)}M`;
    }
    if (safe >= 1_000) {
      return `Rp ${Math.round(safe / 1_000)}K`;
    }
    return `Rp ${safe.toLocaleString("id-ID")}`;
  }

  if (metric === "txCount") {
    if (safe >= 1_000) {
      return `${(safe / 1_000).toFixed(1)}K tx`;
    }
    return `${safe.toLocaleString("id-ID")} tx`;
  }

  if (safe >= 1_000) {
    return `${(safe / 1_000).toFixed(1)}K`;
  }
  return safe.toLocaleString("id-ID");
}
