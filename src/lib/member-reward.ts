import type { RewardCategory, RewardKind } from "@prisma/client";

export interface MemberReward {
  id: string;
  name: string;
  description: string | null;
  pointCost: number;
  /** Merch: stok di outlet Member. Lainnya: stok Brand, null berarti tanpa batas. */
  stock: number | null;
  /** Habis di semua outlet, jadi Voucher-nya tidak akan bisa ditukar. */
  soldOut: boolean;
  category: RewardCategory | null;
  kind: RewardKind;
  isBundleOption: boolean;
  isRedeemableAlone: boolean;
}

export interface MemberRewardCatalog {
  brand?: { name: string } | null;
  branchName?: string | null;
  unusedVoucherCount?: number;
  rewards: MemberReward[];
  balance: number;
  redeemMinPoints: number;
}

type Wallet = Pick<MemberRewardCatalog, "balance" | "redeemMinPoints">;

/** Merch yang kosong di outlet sendiri tetap boleh dipilih selama outlet lain masih punya stok. */
export function rewardBlock(reward: MemberReward, wallet: Wallet): string | null {
  if (reward.soldOut) return "Stok habis";
  const short = reward.pointCost - wallet.balance;
  if (short > 0) return `Kurang ${short.toLocaleString("id-ID")} poin`;
  if (wallet.balance < wallet.redeemMinPoints)
    return `Minimal saldo ${wallet.redeemMinPoints.toLocaleString("id-ID")} poin`;
  return null;
}

/** Yang bisa diambil sekarang lebih dulu, lalu dari poin terkecil. */
export function sortByReady(rewards: readonly MemberReward[], wallet: Wallet): MemberReward[] {
  return [...rewards].sort(
    (a, b) =>
      Number(!!rewardBlock(a, wallet)) - Number(!!rewardBlock(b, wallet)) ||
      a.pointCost - b.pointCost
  );
}

const ART: ReadonlyArray<[RegExp, string]> = [
  [/paket/, "paket"],
  [/kaos/, "kaos"],
  [/topi/, "topi"],
  [/tumbler/, "tumbler"],
  [/katsu.*matah/, "katsumatah"],
  [/katsu/, "katsubp"],
  [/nasi goreng/, "nasgor"],
  [/mie goreng/, "miegoreng"],
  [/mie/, "mierebus"],
  [/tahu/, "tahu"],
  [/mendoan/, "mendoan"],
  [/fries|kentang/, "fries"],
  [/pisang/, "pisang"],
  [/dimsum/, "dimsum"],
  [/water|air mineral/, "water"],
  [/matcha/, "matcha"],
  [/hazelnut/, "hazelnut"],
  [/caramel|karamel/, "caramel"],
  [/\b(tea|teh)\b/, "tea"],
];
const CATEGORY_ART: Record<RewardCategory, string> = {
  DRINK: "milk",
  FOOD: "nasgor",
  SNACK: "tahu",
  MERCH: "kaos",
};

/** Ilustrasi menurut nama; reward baru meminjam gambar kategorinya. */
export function rewardArt(name: string, category?: RewardCategory | null): string {
  const key = name.toLowerCase();
  const file =
    ART.find(([pattern]) => pattern.test(key))?.[1] ??
    (category ? CATEGORY_ART[category] : "paket");
  return `/rewards/${file}.svg`;
}
