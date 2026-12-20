import type { OutletRankingTier } from "@/lib/outlet-ranking";

export interface TopStoreManagerItem {
  id: string;
  name: string;
  branchId: string;
  branchName: string;
  brandId: string;
  brandName: string;
  totalScore: number;
  maxTotalScore: number;
  tier: OutletRankingTier;
  txCount: number;
  omzet: number;
}

/**
 * Menghitung indeks rotasi berikutnya/sebelumnya secara aman dengan wrap-around.
 */
export function getNextRotateIndex(
  currentIndex: number,
  total: number,
  step = 1
): number {
  if (!Number.isFinite(total) || total <= 0) return 0;
  const safeTotal = Math.floor(total);
  const safeCurrent = Number.isFinite(currentIndex)
    ? Math.floor(currentIndex)
    : 0;
  const safeStep = Number.isFinite(step) ? Math.floor(step) : 1;
  return (((safeCurrent + safeStep) % safeTotal) + safeTotal) % safeTotal;
}

/**
 * Mengurutkan daftar Store Manager berdasarkan skor Peringkat Outlet,
 * jumlah transaksi periode, omzet periode, lalu nama secara alfabetis.
 */
export function sortStoreManagers<T extends TopStoreManagerItem>(
  items: readonly T[]
): T[] {
  return [...items].sort(
    (a, b) =>
      b.totalScore - a.totalScore ||
      b.txCount - a.txCount ||
      b.omzet - a.omzet ||
      a.name.localeCompare(b.name, "id")
  );
}

/**
 * Data simulasi 5 Store Manager untuk tombol Preview pada fase pilot (1 outlet aktif).
 */
export const MOCK_TOP_STORE_MANAGERS: readonly TopStoreManagerItem[] = [
  {
    id: "sm-mock-1",
    name: "Rizky Pratama",
    branchId: "branch-pusat",
    branchName: "Kopi Nuri Concat",
    brandId: "brand-kopi-nuri",
    brandName: "Kopi Nuri Indonesia",
    totalScore: 150,
    maxTotalScore: 150,
    tier: "Gold",
    txCount: 265,
    omzet: 22_500_000,
  },
  {
    id: "sm-mock-2",
    name: "Dina Kusuma",
    branchId: "branch-bento-kopi-bantul",
    branchName: "Bento Kopi Bantul",
    brandId: "brand-bento-kopi",
    brandName: "Bento Kopi Indonesia",
    totalScore: 128,
    maxTotalScore: 150,
    tier: "Silver",
    txCount: 185,
    omzet: 14_800_000,
  },
  {
    id: "sm-mock-3",
    name: "Bagus Setiawan",
    branchId: "branch-kopi-nuri-seturan",
    branchName: "Kopi Nuri Seturan",
    brandId: "brand-kopi-nuri",
    brandName: "Kopi Nuri Indonesia",
    totalScore: 112,
    maxTotalScore: 150,
    tier: "Silver",
    txCount: 162,
    omzet: 12_600_000,
  },
  {
    id: "sm-mock-4",
    name: "Nadia Putri",
    branchId: "branch-bento-kopi-godean",
    branchName: "Bento Kopi Godean",
    brandId: "brand-bento-kopi",
    brandName: "Bento Kopi Indonesia",
    totalScore: 94,
    maxTotalScore: 150,
    tier: "Putih",
    txCount: 134,
    omzet: 10_400_000,
  },
  {
    id: "sm-mock-5",
    name: "Fajar Hidayat",
    branchId: "branch-bento-plus-klojen",
    branchName: "Bento Kopi Plus Klojen Malang",
    brandId: "brand-bento-kopi-plus",
    brandName: "Bento Kopi Plus",
    totalScore: 81,
    maxTotalScore: 150,
    tier: "Putih",
    txCount: 126,
    omzet: 9_800_000,
  },
];
