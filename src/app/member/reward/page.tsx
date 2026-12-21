"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  getMemberRewardCatalog,
  createMemberVoucherAction,
} from "@/app/actions/member-portal";
import { BottomNav } from "@/components/member/bottom-nav";
import {
  MemberVoucherQrModal,
  MemberVoucherQrView,
} from "@/components/member/member-voucher-qr-modal";
import {
  RewardTierFilter,
  countRewardsByPointTier,
  filterRewardsByPointTier,
} from "@/lib/reward-tiers";
import { toast } from "sonner";
import {
  Loader2,
  Gift,
  Info,
  Package,
  Ticket,
  CheckCircle2,
  X,
  AlertTriangle,
} from "lucide-react";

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
  branchName?: string | null;
  unusedVoucherCount?: number;
  rewards: Reward[];
  balance: number;
  redeemMinPoints: number;
}

interface PendingConfirmState {
  reward: Reward;
  bundleSelections?: Array<{ slot: RewardCategory; rewardId: string; name: string }>;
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

  // Modal pilih 3 komponen Paket 1000
  const [bundleReward, setBundleReward] = useState<Reward | null>(null);
  const [bundleDrinkId, setBundleDrinkId] = useState("");
  const [bundleSnackId, setBundleSnackId] = useState("");
  const [bundleFoodId, setBundleFoodId] = useState("");

  // Modal konfirmasi pembuatan voucher
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmState | null>(
    null
  );
  const [submitting, setSubmitting] = useState(false);

  // Modal QR voucher baru
  const [createdVoucher, setCreatedVoucher] =
    useState<MemberVoucherQrView | null>(null);

  const loadCatalog = useCallback(async () => {
    const result = await getMemberRewardCatalog();
    if (result.success && result.data) {
      setData(result.data as CatalogData);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    getMemberRewardCatalog().then((result) => {
      if (!active) return;
      if (result.success && result.data) {
        setData(result.data as CatalogData);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const drinkBundleOpts =
    data?.rewards.filter((r) => r.isBundleOption && r.category === "DRINK") ?? [];
  const snackBundleOpts =
    data?.rewards.filter((r) => r.isBundleOption && r.category === "SNACK") ?? [];
  const foodBundleOpts =
    data?.rewards.filter((r) => r.isBundleOption && r.category === "FOOD") ?? [];
  const displayRewards = data?.rewards.filter((r) => r.isRedeemableAlone) ?? [];
  const tierCounts = countRewardsByPointTier(displayRewards);
  const filteredRewards = filterRewardsByPointTier(displayRewards, tierFilter);

  function startVoucherFlow(reward: Reward) {
    if (reward.kind === "BUNDLE") {
      setBundleReward(reward);
      setBundleDrinkId("");
      setBundleSnackId("");
      setBundleFoodId("");
      return;
    }
    setPendingConfirm({ reward });
  }

  function proceedFromBundleModal() {
    if (!bundleReward) return;
    const drink = drinkBundleOpts.find((o) => o.id === bundleDrinkId);
    const snack = snackBundleOpts.find((o) => o.id === bundleSnackId);
    const food = foodBundleOpts.find((o) => o.id === bundleFoodId);
    if (!drink || !snack || !food) {
      toast.error("Pilih 1 Minuman, 1 Snack, dan 1 Makanan terlebih dahulu");
      return;
    }

    const reward = bundleReward;
    setBundleReward(null);
    setPendingConfirm({
      reward,
      bundleSelections: [
        { slot: "DRINK", rewardId: drink.id, name: drink.name },
        { slot: "SNACK", rewardId: snack.id, name: snack.name },
        { slot: "FOOD", rewardId: food.id, name: food.name },
      ],
    });
  }

  async function handleConfirmCreateVoucher() {
    if (!pendingConfirm || submitting) return;
    setSubmitting(true);
    try {
      const res = await createMemberVoucherAction({
        rewardId: pendingConfirm.reward.id,
        bundleSelections: pendingConfirm.bundleSelections?.map((s) => ({
          slot: s.slot,
          rewardId: s.rewardId,
        })),
      });

      if (!res.success) {
        toast.error(res.error);
        return;
      }

      toast.success(`Voucher ${res.data.voucherCode} berhasil dibuat!`);
      setPendingConfirm(null);
      setCreatedVoucher({
        voucherCode: res.data.voucherCode,
        rewardName: res.data.rewardName,
        pointsSpent: res.data.pointsSpent,
        qrDataUrl: res.data.qrDataUrl,
        items: res.data.items,
        brandName: data?.brand?.name,
        newBalance: res.data.newBalance,
      });
      await loadCatalog();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <MemberVoucherQrModal
        voucher={createdVoucher}
        onClose={() => setCreatedVoucher(null)}
        showAllVouchersLink
      />

      {/* Modal Pilih Komponen Paket 1.000 Poin */}
      {bundleReward && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setBundleReward(null)}
        >
          <div
            className="bg-[var(--card)] border border-[var(--line)] rounded-t-[24px] sm:rounded-[24px] max-w-md w-full p-4 min-[360px]:p-5 space-y-4 max-h-[90dvh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-[16px] font-extrabold text-[var(--ink)]">
                  Pilih Isi {bundleReward.name}
                </h2>
                <p className="text-[12px] text-[var(--mut)] mt-0.5">
                  Pilih tepat 1 Minuman, 1 Snack, dan 1 Makanan (
                  {bundleReward.pointCost.toLocaleString("id-ID")} poin).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBundleReward(null)}
                aria-label="Tutup pilihan paket"
                className="w-10 h-10 -mr-1.5 -mt-1.5 rounded-xl flex items-center justify-center text-[var(--mut)] hover:text-[var(--ink)] hover:bg-[var(--in)] cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {[
              {
                label: "1. Pilih Minuman",
                opts: drinkBundleOpts,
                value: bundleDrinkId,
                setter: setBundleDrinkId,
              },
              {
                label: "2. Pilih Snack",
                opts: snackBundleOpts,
                value: bundleSnackId,
                setter: setBundleSnackId,
              },
              {
                label: "3. Pilih Makanan",
                opts: foodBundleOpts,
                value: bundleFoodId,
                setter: setBundleFoodId,
              },
            ].map((slotGroup) => (
              <div key={slotGroup.label} className="space-y-2">
                <label className="block text-[12.5px] font-bold text-[var(--ink)]">
                  {slotGroup.label} <span className="text-[var(--bad)]">*</span>
                </label>
                {slotGroup.opts.length === 0 ? (
                  <p className="text-[11.5px] text-[var(--mut)] italic">
                    Belum ada opsi tersedia.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2">
                    {slotGroup.opts.map((opt) => {
                      const selected = slotGroup.value === opt.id;
                      const out = opt.stock !== null && opt.stock <= 0;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={out}
                          onClick={() => slotGroup.setter(opt.id)}
                          className={`text-left px-3 py-2.5 min-h-[42px] rounded-[12px] border text-[12.5px] font-semibold transition-colors cursor-pointer disabled:opacity-45 ${
                            selected
                              ? "bg-[var(--mint)] border-[var(--brand)] text-[var(--brand)]"
                              : "bg-[var(--in)] border-[var(--line)] text-[var(--ink)]"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="truncate">{opt.name}</span>
                            {selected && (
                              <CheckCircle2 className="w-4 h-4 shrink-0" />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}

            <div className="flex gap-2 pt-2 border-t border-[var(--line)]">
              <button
                type="button"
                onClick={() => setBundleReward(null)}
                className="flex-1 min-h-[44px] py-2.5 rounded-[12px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] text-[13px] font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={!bundleDrinkId || !bundleSnackId || !bundleFoodId}
                onClick={proceedFromBundleModal}
                className="flex-1 min-h-[44px] py-2.5 rounded-[12px] bg-[var(--btn)] text-white text-[13px] font-bold cursor-pointer disabled:opacity-45"
              >
                Lanjut Konfirmasi
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Buat Voucher */}
      {pendingConfirm && data && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4"
          onClick={() => !submitting && setPendingConfirm(null)}
        >
          <div
            className="bg-[var(--card)] border border-[var(--line)] rounded-[22px] max-w-sm w-full max-h-[90dvh] overflow-y-auto p-4 min-[360px]:p-5 shadow-2xl space-y-3.5"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-[16px] font-extrabold text-[var(--ink)]">
              Simpan sebagai Voucher?
            </h2>

            <div className="bg-[var(--in)] border border-[var(--line)] rounded-[14px] p-3.5 space-y-1.5">
              <p className="text-[14px] font-extrabold text-[var(--ink)]">
                {pendingConfirm.reward.name}
              </p>
              {pendingConfirm.bundleSelections && (
                <ul className="text-[11.5px] text-[var(--mut)] space-y-0.5 pt-0.5">
                  {pendingConfirm.bundleSelections.map((s) => (
                    <li key={s.slot}>• {s.name}</li>
                  ))}
                </ul>
              )}
              <div className="flex items-center justify-between pt-2 border-t border-[var(--line)] text-[12px]">
                <span className="text-[var(--mut)]">Poin dipotong</span>
                <span className="font-black text-[var(--brand)]">
                  -{pendingConfirm.reward.pointCost.toLocaleString("id-ID")} poin
                </span>
              </div>
              <div className="flex items-center justify-between text-[12px]">
                <span className="text-[var(--mut)]">Sisa saldo</span>
                <span className="font-bold text-[var(--ink)]">
                  {(
                    data.balance - pendingConfirm.reward.pointCost
                  ).toLocaleString("id-ID")}{" "}
                  poin
                </span>
              </div>
            </div>

            {pendingConfirm.reward.kind === "MERCH" &&
              pendingConfirm.reward.stock !== null &&
              pendingConfirm.reward.stock <= 0 && (
                <div className="bg-[var(--warnbg)] border border-[var(--warn)]/25 rounded-[12px] p-3 flex items-start gap-2 text-[11.5px] text-[var(--ink)]">
                  <AlertTriangle className="w-4 h-4 text-[var(--warn)] shrink-0 mt-0.5" />
                  <span>
                    Stok merchandise di outlet terdaftar (
                    <b>{data.branchName || "outlet Anda"}</b>) saat ini kosong.
                    Voucher tetap dapat ditukar di outlet aktif lain yang masih
                    memiliki stok.
                  </span>
                </div>
              )}

            <p className="text-[11.5px] text-[var(--mut)] leading-relaxed">
              Poin langsung dikunci di Voucher berstatus <b>UNUSED</b>. Voucher
              berlaku di semua outlet aktif dan dapat dibatalkan kapan saja
              sebelum di-ACC kasir.
            </p>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setPendingConfirm(null)}
                className="flex-1 min-h-[44px] py-2.5 rounded-[12px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] text-[13px] font-bold cursor-pointer disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmCreateVoucher}
                className="flex-1 min-h-[44px] py-2.5 rounded-[12px] bg-[var(--btn)] text-white text-[13px] font-bold cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Membuat...
                  </>
                ) : (
                  "Buat Voucher"
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      <div
        className="flex flex-col min-h-screen"
        style={{
          paddingBottom: "calc(6.5rem + env(safe-area-inset-bottom, 1rem))",
        }}
      >
        {/* Sticky Header */}
        <header className="sticky top-0 bg-[var(--bg)]/95 backdrop-blur-md z-20 px-4 pt-4 pb-3 border-b border-[var(--line)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <h1 className="text-[17px] min-[360px]:text-[18px] font-extrabold text-[var(--ink)] tracking-tight truncate">
                Katalog Reward
              </h1>
              {data?.brand && (
                <p className="text-[11px] font-semibold text-[var(--mut)] truncate">
                  {data.brand.name}
                </p>
              )}
            </div>
            <div className="flex items-center gap-1.5 min-[360px]:gap-2 shrink-0">
              {data && (
                <span className="text-[11px] min-[360px]:text-[12px] font-bold text-[var(--brand)] bg-[var(--mint)] px-2.5 py-1.5 rounded-full tabular-nums whitespace-nowrap">
                  {data.balance.toLocaleString("id-ID")} poin
                </span>
              )}
              <Link
                href="/member/voucher"
                className="inline-flex items-center gap-1 min-h-[36px] text-[11px] min-[360px]:text-[11.5px] font-bold text-[var(--ink)] bg-[var(--card)] border border-[var(--line)] px-2.5 py-1.5 rounded-full whitespace-nowrap"
              >
                <Ticket className="w-3.5 h-3.5 text-[var(--brand)] shrink-0" />
                <span>Voucher</span>
                {data && (data.unusedVoucherCount ?? 0) > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-[var(--brand)] text-white text-[10px]">
                    {data.unusedVoucherCount}
                  </span>
                )}
              </Link>
            </div>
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
                    className={`flex-shrink-0 min-h-[36px] px-3.5 py-1.5 rounded-full text-[12px] font-bold transition-all cursor-pointer ${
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

        {/* Info Petunjuk Voucher Mandiri */}
        <div className="mx-4 mt-3.5 bg-[var(--mint)]/70 border border-[var(--brand)]/20 rounded-[16px] p-3.5 flex gap-2.5 items-start">
          <Info className="w-4 h-4 text-[var(--brand)] flex-shrink-0 mt-0.5" />
          <p className="text-[12px] text-[var(--ink)] leading-relaxed">
            Pilih reward untuk disimpan menjadi <b>Voucher</b>. Tunjukkan QR
            Voucher Anda di kasir outlet aktif manapun untuk ACC penukaran.
          </p>
        </div>

        {loading ? (
          <div className="flex-1 flex flex-col items-center justify-center min-h-[50vh] gap-3">
            <Loader2 className="w-7 h-7 animate-spin text-[var(--brand)]" />
            <span className="text-[12.5px] text-[var(--mut)]">
              Memuat katalog reward...
            </span>
          </div>
        ) : !data || data.rewards.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <div className="w-14 h-14 rounded-2xl bg-[var(--in)] flex items-center justify-center mb-3 text-[var(--mut)]">
              <Gift className="w-7 h-7" />
            </div>
            <p className="text-[14px] font-bold text-[var(--ink)]">
              Belum ada reward
            </p>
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

                  <div
                    className={
                      isBundleSection
                        ? "space-y-3"
                        : "grid grid-cols-1 min-[360px]:grid-cols-2 gap-3"
                    }
                  >
                    {items.map((reward) => {
                      const isMerch = reward.kind === "MERCH";
                      const outOfStockNonMerch =
                        !isMerch && reward.stock !== null && reward.stock <= 0;
                      const merchOutAtHomeBranch =
                        isMerch && reward.stock !== null && reward.stock <= 0;
                      const enoughMin = data.balance >= data.redeemMinPoints;
                      const enoughCost = data.balance >= reward.pointCost;
                      const canCreateVoucher =
                        !outOfStockNonMerch && enoughMin && enoughCost;
                      const deficit = reward.pointCost - data.balance;

                      if (reward.kind === "BUNDLE") {
                        return (
                          <div
                            key={reward.id}
                            className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 shadow-xs space-y-3"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                <div className="w-10 h-10 rounded-[12px] bg-[var(--mint)] text-[var(--brand)] flex items-center justify-center flex-shrink-0">
                                  <Package className="w-5 h-5 stroke-[2.2]" />
                                </div>
                                <div className="min-w-0">
                                  <h3 className="text-[14px] font-extrabold text-[var(--ink)] truncate">
                                    {reward.name}
                                  </h3>
                                  <p className="text-[11.5px] text-[var(--mut)]">
                                    Pilih 1 Minuman + 1 Snack + 1 Makanan
                                  </p>
                                </div>
                              </div>
                              <span className="text-[14px] font-black text-[var(--brand)] tabular-nums whitespace-nowrap shrink-0">
                                {reward.pointCost.toLocaleString("id-ID")} poin
                              </span>
                            </div>

                            {/* Daftar isi pilihan paket */}
                            <div className="bg-[var(--in)] border border-[var(--line)] rounded-[14px] p-3 space-y-2 text-[11.5px]">
                              <div>
                                <span className="font-bold text-[var(--ink)] block">
                                  Minuman (pilih 1):
                                </span>
                                <span className="text-[var(--mut)]">
                                  {drinkBundleOpts
                                    .map((o) => o.name)
                                    .join(", ") || "—"}
                                </span>
                              </div>
                              <div>
                                <span className="font-bold text-[var(--ink)] block">
                                  Snack (pilih 1):
                                </span>
                                <span className="text-[var(--mut)]">
                                  {snackBundleOpts
                                    .map((o) => o.name)
                                    .join(", ") || "—"}
                                </span>
                              </div>
                              <div>
                                <span className="font-bold text-[var(--ink)] block">
                                  Makanan (pilih 1):
                                </span>
                                <span className="text-[var(--mut)]">
                                  {foodBundleOpts
                                    .map((o) => o.name)
                                    .join(", ") || "—"}
                                </span>
                              </div>
                            </div>

                            <div>
                              {canCreateVoucher ? (
                                <button
                                  type="button"
                                  onClick={() => startVoucherFlow(reward)}
                                  className="w-full min-h-[42px] py-2.5 rounded-[12px] bg-[var(--btn)] text-white text-[12.5px] font-extrabold shadow-xs active:scale-[0.99] transition-transform cursor-pointer"
                                >
                                  Pilih Isi & Buat Voucher
                                </button>
                              ) : (
                                <span className="inline-block w-full text-[11px] font-semibold text-[var(--mut)] bg-[var(--in)] rounded-[10px] py-2 text-center">
                                  {!enoughMin && enoughCost
                                    ? `Minimal saldo ${data.redeemMinPoints} poin`
                                    : `Kurang ${Math.max(deficit, 0).toLocaleString("id-ID")} poin lagi`}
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
                              <p
                                className={`text-[10.5px] mt-0.5 ${
                                  merchOutAtHomeBranch
                                    ? "text-[var(--warn)] font-semibold"
                                    : "text-[var(--mut)]"
                                }`}
                              >
                                {isMerch
                                  ? `Stok ${data.branchName || "outlet"}: ${reward.stock}`
                                  : `Stok: ${reward.stock}`}
                              </p>
                            )}

                            <div className="mt-2.5">
                              {outOfStockNonMerch ? (
                                <span className="inline-block w-full text-[10.5px] font-semibold text-[var(--bad)] bg-[var(--badbg)] rounded-[8px] py-2 text-center">
                                  Stok Habis
                                </span>
                              ) : canCreateVoucher ? (
                                <button
                                  type="button"
                                  onClick={() => startVoucherFlow(reward)}
                                  className="w-full min-h-[40px] py-2 rounded-[10px] bg-[var(--btn)] text-white text-[12px] font-extrabold shadow-xs active:scale-[0.98] transition-transform cursor-pointer"
                                >
                                  Buat Voucher
                                </button>
                              ) : (
                                <span className="inline-block w-full text-[10.5px] font-semibold text-[var(--mut)] bg-[var(--in)] rounded-[8px] py-2 text-center truncate px-1.5">
                                  {!enoughMin && enoughCost
                                    ? `Min. ${data.redeemMinPoints} poin`
                                    : `Kurang ${Math.max(deficit, 0).toLocaleString("id-ID")} poin`}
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
