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
