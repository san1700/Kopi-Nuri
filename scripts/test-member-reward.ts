import assert from "node:assert/strict";
import fs from "node:fs";
import { rewardArt, rewardBlock, sortByReady, type MemberReward } from "@/lib/member-reward";

const reward = (over: Partial<MemberReward>): MemberReward => ({
  id: "r",
  name: "Matcha",
  description: null,
  pointCost: 100,
  stock: null,
  soldOut: false,
  category: "DRINK",
  kind: "SINGLE",
  isBundleOption: false,
  isRedeemableAlone: true,
  ...over,
});
const wallet = { balance: 550, redeemMinPoints: 100 };

assert.equal(rewardBlock(reward({ pointCost: 550 }), wallet), null);
assert.equal(rewardBlock(reward({ pointCost: 1000 }), wallet), "Kurang 450 poin");
assert.equal(rewardBlock(reward({ stock: 0, soldOut: true }), wallet), "Stok habis");
assert.equal(rewardBlock(reward({ kind: "MERCH", stock: 0 }), wallet), null);
assert.equal(rewardBlock(reward({ kind: "MERCH", stock: 0, soldOut: true }), wallet), "Stok habis");
assert.equal(
  rewardBlock(reward({}), { balance: 150, redeemMinPoints: 200 }),
  "Minimal saldo 200 poin"
);

const sorted = sortByReady(
  [
    reward({ id: "mahal", pointCost: 1000 }),
    reward({ id: "habis", stock: 0, soldOut: true }),
    reward({ id: "500", pointCost: 500 }),
    reward({ id: "100" }),
  ],
  wallet
);
assert.deepEqual(sorted.map((r) => r.id), ["100", "500", "habis", "mahal"]);

const names = [
  "Tea Original", "Mineral Water", "Coffee Milk", "Matcha", "Mie Goreng", "Mie Rebus",
  "Tahu Cabe Garam", "Topi Kopi Nuri", "Coffee Hazelnut", "Coffee Caramel", "Tumbler Kopi Nuri",
  "Mendoan", "French Fries", "Pisang Goreng Ori", "Dimsum", "Chicken Katsu Black Pepper",
  "Chicken Katsu Matah", "Nasi Goreng Nuri", "Paket 1000 Poin", "Kaos Kopi Nuri",
];
const arts = names.map((name) => rewardArt(name, "DRINK"));
assert.equal(new Set(arts).size, names.length, "tiap reward katalog punya gambar sendiri");
arts.forEach((art) => assert.ok(fs.existsSync(`public${art}`), `${art} tidak ada`));
assert.equal(rewardArt("Steak Wagyu", "FOOD"), "/rewards/nasgor.svg");
assert.equal(rewardArt("Tanpa Kategori", null), "/rewards/paket.svg");

console.log("Semua uji reward Member LULUS!");
