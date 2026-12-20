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

export interface MockBrandComparisonSeed {
  brandId: string;
  brandName: string;
  logoUrl: string;
  isActive: boolean;
  memberCount: number;
  txCount: number;
  omzet: number;
  pointsEarned: number;
}

export interface MockOutletComparisonSeed {
  branchId: string;
  branchName: string;
  brandId: string;
  brandName: string;
  brandLogoUrl: string;
  isActive: boolean;
  memberCount: number;
  txCount: number;
  omzet: number;
  pointsEarned: number;
}

export const MOCK_BRAND_COMPARISONS: readonly MockBrandComparisonSeed[] = [
  {
    brandId: "brand-kopi-nuri",
    brandName: "Kopi Nuri Indonesia",
    logoUrl: "/logo.png",
    isActive: true,
    memberCount: 540,
    txCount: 820,
    omzet: 60_000_000,
    pointsEarned: 30_000,
  },
  {
    brandId: "brand-bento-kopi",
    brandName: "Bento Kopi Indonesia",
    logoUrl: "/logos/bento-kopi.png",
    isActive: true,
    memberCount: 310,
    txCount: 445,
    omzet: 32_500_000,
    pointsEarned: 16_250,
  },
  {
    brandId: "brand-bento-kopi-plus",
    brandName: "Bento Kopi Plus",
    logoUrl: "/logos/bento-kopi-plus.png",
    isActive: true,
    memberCount: 165,
    txCount: 230,
    omzet: 17_500_000,
    pointsEarned: 8_750,
  },
  {
    brandId: "brand-koat-coffee",
    brandName: "Koat Coffee",
    logoUrl: "/logos/koat-coffee.png",
    isActive: true,
    memberCount: 95,
    txCount: 138,
    omzet: 10_000_000,
    pointsEarned: 5_000,
  },
  {
    brandId: "brand-koat-kopi",
    brandName: "Koat Kopi",
    logoUrl: "/logos/koat-kopi.png",
    isActive: true,
    memberCount: 48,
    txCount: 72,
    omzet: 5_000_000,
    pointsEarned: 2_500,
  },
];

export const MOCK_OUTLET_COMPARISONS: readonly MockOutletComparisonSeed[] = [
  { branchId: "branch-pusat", branchName: "Kopi Nuri Concat", brandId: "brand-kopi-nuri", brandName: "Kopi Nuri Indonesia", brandLogoUrl: "/logo.png", isActive: true, memberCount: 168, txCount: 265, omzet: 22_500_000, pointsEarned: 11_250 },
  { branchId: "branch-bento-kopi-bantul", branchName: "Bento Kopi Bantul", brandId: "brand-bento-kopi", brandName: "Bento Kopi Indonesia", brandLogoUrl: "/logos/bento-kopi.png", isActive: true, memberCount: 118, txCount: 185, omzet: 14_800_000, pointsEarned: 7_400 },
  { branchId: "branch-kopi-nuri-seturan", branchName: "Kopi Nuri Seturan", brandId: "brand-kopi-nuri", brandName: "Kopi Nuri Indonesia", brandLogoUrl: "/logo.png", isActive: true, memberCount: 104, txCount: 162, omzet: 12_600_000, pointsEarned: 6_300 },
  { branchId: "branch-bento-kopi-godean", branchName: "Bento Kopi Godean", brandId: "brand-bento-kopi", brandName: "Bento Kopi Indonesia", brandLogoUrl: "/logos/bento-kopi.png", isActive: true, memberCount: 92, txCount: 134, omzet: 10_400_000, pointsEarned: 5_200 },
  { branchId: "branch-bento-plus-klojen", branchName: "Bento Kopi Plus Klojen Malang", brandId: "brand-bento-kopi-plus", brandName: "Bento Kopi Plus", brandLogoUrl: "/logos/bento-kopi-plus.png", isActive: true, memberCount: 88, txCount: 126, omzet: 9_800_000, pointsEarned: 4_900 },
  { branchId: "branch-bento-kopi-jakal", branchName: "Bento Kopi Jakal", brandId: "brand-bento-kopi", brandName: "Bento Kopi Indonesia", brandLogoUrl: "/logos/bento-kopi.png", isActive: true, memberCount: 78, txCount: 112, omzet: 8_500_000, pointsEarned: 4_250 },
  { branchId: "branch-kopi-nuri-semarang", branchName: "Kopi Nuri Semarang", brandId: "brand-kopi-nuri", brandName: "Kopi Nuri Indonesia", brandLogoUrl: "/logo.png", isActive: true, memberCount: 72, txCount: 105, omzet: 7_900_000, pointsEarned: 3_950 },
  { branchId: "branch-kopi-nuri-malang", branchName: "Kopi Nuri Malang", brandId: "brand-kopi-nuri", brandName: "Kopi Nuri Indonesia", brandLogoUrl: "/logo.png", isActive: true, memberCount: 64, txCount: 94, omzet: 7_200_000, pointsEarned: 3_600 },
  { branchId: "branch-koat-coffee-sawojajar", branchName: "Koat Coffee Sawojajar", brandId: "brand-koat-coffee", brandName: "Koat Coffee", brandLogoUrl: "/logos/koat-coffee.png", isActive: true, memberCount: 58, txCount: 86, omzet: 6_400_000, pointsEarned: 3_200 },
  { branchId: "branch-bento-kopi-nologaten", branchName: "Bento Kopi Nologaten", brandId: "brand-bento-kopi", brandName: "Bento Kopi Indonesia", brandLogoUrl: "/logos/bento-kopi.png", isActive: true, memberCount: 54, txCount: 79, omzet: 5_800_000, pointsEarned: 2_900 },
  { branchId: "branch-kopi-nuri-ums", branchName: "Kopi Nuri UMS", brandId: "brand-kopi-nuri", brandName: "Kopi Nuri Indonesia", brandLogoUrl: "/logo.png", isActive: true, memberCount: 49, txCount: 72, omzet: 5_100_000, pointsEarned: 2_550 },
  { branchId: "branch-koat-kopi-uin-malang", branchName: "Koat Kopi UIN Malang", brandId: "brand-koat-kopi", brandName: "Koat Kopi", brandLogoUrl: "/logos/koat-kopi.png", isActive: true, memberCount: 44, txCount: 66, omzet: 4_400_000, pointsEarned: 2_200 },
  { branchId: "branch-bento-kopi-sorowajan", branchName: "Bento Kopi Sorowajan", brandId: "brand-bento-kopi", brandName: "Bento Kopi Indonesia", brandLogoUrl: "/logos/bento-kopi.png", isActive: true, memberCount: 39, txCount: 54, omzet: 3_600_000, pointsEarned: 1_800 },
  { branchId: "branch-kopi-nuri-sukoharjo", branchName: "Kopi Nuri Sukoharjo", brandId: "brand-kopi-nuri", brandName: "Kopi Nuri Indonesia", brandLogoUrl: "/logo.png", isActive: true, memberCount: 32, txCount: 44, omzet: 2_900_000, pointsEarned: 1_450 },
  { branchId: "branch-bento-kopi-umy", branchName: "Bento Kopi UMY", brandId: "brand-bento-kopi", brandName: "Bento Kopi Indonesia", brandLogoUrl: "/logos/bento-kopi.png", isActive: true, memberCount: 28, txCount: 38, omzet: 2_100_000, pointsEarned: 1_050 },
  { branchId: "branch-kopi-nuri-isi", branchName: "Kopi Nuri Isi", brandId: "brand-kopi-nuri", brandName: "Kopi Nuri Indonesia", brandLogoUrl: "/logo.png", isActive: true, memberCount: 22, txCount: 28, omzet: 1_500_000, pointsEarned: 750 },
];
