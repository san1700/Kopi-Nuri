"use client";

import { useState, useEffect } from "react";
import { getMemberRewardCatalog } from "@/app/actions/member-portal";
import { BottomNav } from "@/components/member/bottom-nav";
import {
  RewardTierFilter,
  countRewardsByPointTier,
  filterRewardsByPointTier,
} from "@/lib/reward-tiers";
import { Loader2, Gift, Info, Package } from "lucide-react";

type RewardCategory = "DRINK" | "FOOD" | "SNACK" | "MERCH";
type RewardKind = "SINGLE" | "BUNDLE" | "MERCH";

interface Reward {
  id: string;
  name: string;
  description: string | null;
  pointCost: number;
  stock: number | null;
  category: RewardCategory | null;
  kind: RewardKind;
  isBundleOption: boolean;
  isRedeemableAlone: boolean;
}

interface CatalogData {
  brand?: {
    id: string;
    slug: string;
    name: string;
    logoUrl: string | null;
    primaryColor: string;
  } | null;
  rewards: Reward[];
  balance: number;
  redeemMinPoints: number;
}

const SECTIONS: Array<{
  key: string;
  title: string;
  filter: (r: Reward) => boolean;
}> = [
  { key: "BUNDLE", title: "Paket 1.000 Poin", filter: (r) => r.kind === "BUNDLE" },
  {
    key: "DRINK",
    title: "Minuman",
    filter: (r) => r.kind === "SINGLE" && r.category === "DRINK",
  },
  {
    key: "FOOD",
    title: "Makanan",
    filter: (r) => r.kind === "SINGLE" && r.category === "FOOD",
  },
  {
    key: "SNACK",
    title: "Snack",
    filter: (r) => r.kind === "SINGLE" && r.category === "SNACK",
  },
  {
    key: "MERCH",
    title: "Merchandise",
    filter: (r) => r.kind === "MERCH" || (r.kind === "SINGLE" && r.category === "MERCH"),
  },
  {
    key: "OTHER",
    title: "Lainnya",
    filter: (r) => r.kind === "SINGLE" && r.category === null,
  },
];

export default function RewardPage() {
  const [data, setData] = useState<CatalogData | null>(null);
  const [loading, setLoading] = useState(true);
  const [tierFilter, setTierFilter] = useState<RewardTierFilter>("ALL");

  useEffect(() => {
    getMemberRewardCatalog().then((result) => {
      if (result.success && result.data) {
        setData(result.data as CatalogData);
      }
      setLoading(false);
    });
  }, []);

  const drinkBundleOpts = data?.rewards.filter((r) => r.isBundleOption && r.category === "DRINK") ?? [];
  const snackBundleOpts = data?.rewards.filter((r) => r.isBundleOption && r.category === "SNACK") ?? [];
  const foodBundleOpts = data?.rewards.filter((r) => r.isBundleOption && r.category === "FOOD") ?? [];
  const displayRewards = data?.rewards.filter((r) => r.isRedeemableAlone) ?? [];
  const tierCounts = countRewardsByPointTier(displayRewards);
  const filteredRewards = filterRewardsByPointTier(displayRewards, tierFilter);

  return (
    <>
      <div
        className="flex flex-col min-h-screen"
        style={{
          paddingBottom: "calc(6.5rem + env(safe-area-inset-bottom, 1rem))",
        }}
      >
        {/* Sticky Header */}
        <header className="sticky top-0 bg-[var(--bg)]/95 backdrop-blur-md z-20 px-4 pt-4 pb-3 border-b border-[var(--line)]">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-[18px] font-extrabold text-[var(--ink)] tracking-tight">
                Katalog Reward
              </h1>
              {data?.brand && (
                <p className="text-[11px] font-semibold text-[var(--mut)]">
                  {data.brand.name}
                </p>
              )}
            </div>
            {data && (
              <span className="text-[12px] font-bold text-[var(--brand)] bg-[var(--mint)] px-2.5 py-1 rounded-full tabular-nums">
                Saldo: {data.balance.toLocaleString("id-ID")} poin
              </span>
            )}
          </div>
          {!loading && displayRewards.length > 0 && (
            <div className="flex gap-2 mt-2.5 overflow-x-auto pb-1 scrollbar-none">
              {(
                [
                  { label: `Semua (${tierCounts.ALL})`, value: "ALL" },
                  { label: `100 Poin (${tierCounts["100"]})`, value: "100" },
                  { label: `500 Poin (${tierCounts["500"]})`, value: "500" },
                  { label: `1000 Poin (${tierCounts["1000"]})`, value: "1000" },
                ] as const
              ).map((t) => {
                const active = tierFilter === t.value;
                return (
                  <button
                    key={t.value}
                    type="button"
                    onClick={() => setTierFilter(t.value)}
                    className={`flex-shrink-0 px-3.5 py-1.5 rounded-full text-[12px] font-bold transition-all cursor-pointer ${
                      active
                        ? "bg-[var(--btn)] text-white shadow-xs"
                        : "bg-[var(--card)] text-[var(--mut)] border border-[var(--line)] hover:text-[var(--ink)]"
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          )}
        </header>

        {/* Info Petunjuk Penukaran */}
        <div className="mx-4 mt-3.5 bg-[var(--warnbg)] border border-[var(--warn)]/20 rounded-[16px] p-3.5 flex gap-2.5 items-start">
          <Info className="w-4 h-4 text-[var(--warn)] flex-shrink-0 mt-0.5" />
          <p className="text-[12px] text-[var(--ink)] leading-relaxed">
            Penukaran reward dilakukan di <b>kasir Kopi Nuri</b>. Tunjukkan kartu QR member Anda saat memesan.
          </p>
        </div>

        {loading ? (
          <div className="flex-1 flex flex-col items-center justify-center min-h-[50vh] gap-3">
            <Loader2 className="w-7 h-7 animate-spin text-[var(--brand)]" />
            <span className="text-[12.5px] text-[var(--mut)]">Memuat katalog reward...</span>
          </div>
        ) : !data || data.rewards.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <div className="w-14 h-14 rounded-2xl bg-[var(--in)] flex items-center justify-center mb-3 text-[var(--mut)]">
              <Gift className="w-7 h-7" />
            </div>
            <p className="text-[14px] font-bold text-[var(--ink)]">Belum ada reward</p>
            <p className="text-[12px] text-[var(--mut)] mt-1">
              Reward baru akan segera hadir di katalog ini.
            </p>
          </div>
        ) : filteredRewards.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <div className="w-14 h-14 rounded-2xl bg-[var(--in)] flex items-center justify-center mb-3 text-[var(--mut)]">
              <Gift className="w-7 h-7" />
            </div>
            <p className="text-[14px] font-bold text-[var(--ink)]">Belum ada reward pada paket ini</p>
            <p className="text-[12px] text-[var(--mut)] mt-1">
              Pilih paket poin lain untuk melihat daftar hadiah tersedia.
            </p>
          </div>
        ) : (
          <div className="px-4 pt-4 space-y-5">
            {SECTIONS.map((sec) => {
              const items = filteredRewards.filter(sec.filter);
              if (items.length === 0) return null;

              const isBundleSection = sec.key === "BUNDLE";

              return (
                <section key={sec.key}>
                  <h2 className="text-[13.5px] font-extrabold text-[var(--ink)] mb-2.5">
                    {sec.title}
                  </h2>

                  <div className={isBundleSection ? "space-y-3" : "grid grid-cols-2 gap-3"}>
                    {items.map((reward) => {
                      const outOfStock = reward.stock !== null && reward.stock <= 0;
                      const canRedeem =
                        !outOfStock &&
                        data.balance >= reward.pointCost &&
                        data.balance >= data.redeemMinPoints;
                      const deficit = reward.pointCost - data.balance;

                      if (reward.kind === "BUNDLE") {
                        return (
                          <div
                            key={reward.id}
                            className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 shadow-xs space-y-3"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2.5">
                                <div className="w-10 h-10 rounded-[12px] bg-[var(--mint)] text-[var(--brand)] flex items-center justify-center flex-shrink-0">
                                  <Package className="w-5 h-5 stroke-[2.2]" />
                                </div>
                                <div>
                                  <h3 className="text-[14px] font-extrabold text-[var(--ink)]">
                                    {reward.name}
                                  </h3>
                                  <p className="text-[11.5px] text-[var(--mut)]">
                                    Pilih 1 Minuman + 1 Snack + 1 Makanan
                                  </p>
                                </div>
                              </div>
                              <span className="text-[14px] font-black text-[var(--brand)] tabular-nums whitespace-nowrap">
                                {reward.pointCost.toLocaleString("id-ID")} poin
                              </span>
                            </div>

                            {/* Daftar isi pilihan paket */}
                            <div className="bg-[var(--in)] border border-[var(--line)] rounded-[14px] p-3 space-y-2 text-[11.5px]">
                              <div>
                                <span className="font-bold text-[var(--ink)] block">Minuman (pilih 1):</span>
                                <span className="text-[var(--mut)]">
                                  {drinkBundleOpts.map((o) => o.name).join(", ") || "—"}
                                </span>
                              </div>
                              <div>
                                <span className="font-bold text-[var(--ink)] block">Snack (pilih 1):</span>
                                <span className="text-[var(--mut)]">
                                  {snackBundleOpts.map((o) => o.name).join(", ") || "—"}
                                </span>
                              </div>
                              <div>
                                <span className="font-bold text-[var(--ink)] block">Makanan (pilih 1):</span>
                                <span className="text-[var(--mut)]">
                                  {foodBundleOpts.map((o) => o.name).join(", ") || "—"}
                                </span>
                              </div>
                            </div>

                            <div>
                              {canRedeem ? (
                                <span className="inline-block w-full text-[11px] font-extrabold text-[var(--brand)] bg-[var(--mint)] rounded-[10px] py-1.5 text-center">
                                  ✓ Poin Cukup — Tukarkan di kasir
                                </span>
                              ) : (
                                <span className="inline-block w-full text-[11px] font-semibold text-[var(--mut)] bg-[var(--in)] rounded-[10px] py-1.5 text-center">
                                  Kurang {Math.max(deficit, 0).toLocaleString("id-ID")} poin lagi
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      }

                      return (
                        <div
                          key={reward.id}
                          className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-3.5 shadow-xs flex flex-col justify-between"
                        >
                          <div>
                            <div className="w-10 h-10 rounded-[12px] bg-[var(--in)] border border-[var(--line)] text-[var(--brand)] flex items-center justify-center mb-2.5">
                              <Gift className="w-5 h-5 stroke-[2.2]" />
                            </div>

                            <h3 className="text-[13px] font-bold text-[var(--ink)] leading-snug line-clamp-2">
                              {reward.name}
                            </h3>

                            {reward.description && (
                              <p className="text-[11px] text-[var(--mut)] leading-normal line-clamp-2 mt-1">
                                {reward.description}
                              </p>
                            )}
                          </div>

                          <div className="mt-3 pt-2.5 border-t border-[var(--line)]">
                            <p className="text-[14px] font-black text-[var(--brand)] tabular-nums">
                              {reward.pointCost.toLocaleString("id-ID")}{" "}
                              <span className="text-[11px] font-semibold text-[var(--mut)]">
                                poin
                              </span>
                            </p>
                            {reward.stock !== null && (
                              <p className="text-[10.5px] text-[var(--mut)] mt-0.5">
                                Stok: {reward.stock}
                              </p>
                            )}

                            <div className="mt-2">
                              {outOfStock ? (
                                <span className="inline-block w-full text-[10.5px] font-semibold text-[var(--bad)] bg-[var(--badbg)] rounded-[8px] py-1 text-center">
                                  Stok Habis
                                </span>
                              ) : canRedeem ? (
                                <span className="inline-block w-full text-[10.5px] font-extrabold text-[var(--brand)] bg-[var(--mint)] rounded-[8px] py-1 text-center">
                                  ✓ Poin Cukup
                                </span>
                              ) : (
                                <span className="inline-block w-full text-[10.5px] font-semibold text-[var(--mut)] bg-[var(--in)] rounded-[8px] py-1 text-center truncate px-1">
                                  Kurang {Math.max(deficit, 0).toLocaleString("id-ID")} poin
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>

      <BottomNav />
    </>
  );
}
