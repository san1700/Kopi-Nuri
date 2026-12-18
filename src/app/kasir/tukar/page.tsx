"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import {
  Gift,
  Search,
  Camera,
  RefreshCw,
  Loader2,
  AlertTriangle,
  ArrowRight,
  Package,
  CheckCircle2,
  X,
} from "lucide-react";
import { RewardCategory, RewardKind, Shift } from "@prisma/client";
import { findMemberForCashier, CashierMemberProfile } from "@/app/actions/transaction";
import { getRewardsList } from "@/app/actions/reward";
import { redeemReward } from "@/app/actions/redemption";
import { CameraScannerModal } from "@/components/camera-scanner-modal";
import { VoucherCardModal } from "@/components/voucher-card-modal";
import { toast } from "sonner";
import {
  PageHeader,
  StatusPill,
  EmptyState,
  SegmentedControl,
  FilterChips,
} from "@/components/ui/kopi-ui";
import {
  RewardTierFilter,
  countRewardsByPointTier,
  filterRewardsByPointTier,
} from "@/lib/reward-tiers";

interface RewardItem {
  id: string;
  name: string;
  description: string | null;
  pointsCost: number;
  stock: number | null;
  category: RewardCategory | null;
  kind: RewardKind;
  isBundleOption: boolean;
  isRedeemableAlone: boolean;
  isActive: boolean;
  redemptionCount: number;
}

interface IssuedVoucher {
  voucherCode: string;
  rewardName: string;
  pointsSpent: number;
  status?: "UNUSED" | "USED" | "CANCELLED";
  items?: Array<{ slot: string; name: string }>;
  memberName: string;
  memberCode: string;
  newBalance?: number;
  createdAt: Date | string;
  qrDataUrl: string;
}

function getDefaultWibShift(): Shift {
  const hourStr = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Jakarta",
    hour: "numeric",
    hour12: false,
  }).format(new Date());
  const hour = Number(hourStr) % 24;
  if (hour >= 6 && hour < 14) return "PAGI";
  if (hour >= 14 && hour < 22) return "SIANG";
  return "MALAM";
}

const CATEGORY_SECTIONS: Array<{
  key: string;
  title: string;
  filter: (r: RewardItem) => boolean;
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

export default function KasirTukarRewardPage() {
  const [searchInput, setSearchInput] = useState("");
  const [searching, setSearching] = useState(false);
  const [detectedVoucherCode, setDetectedVoucherCode] = useState<string | null>(null);
  const [member, setMember] = useState<CashierMemberProfile | null>(null);
  const [shift, setShift] = useState<Shift>(getDefaultWibShift);
  const [cameraModalOpen, setCameraModalOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [rewards, setRewards] = useState<RewardItem[]>([]);
  const [tierFilter, setTierFilter] = useState<RewardTierFilter>("ALL");
  const [loadingRewards, setLoadingRewards] = useState(true);
  const redeemMinPoints = 100;

  const [redeemingId, setRedeemingId] = useState<string | null>(null);
  const [confirmReward, setConfirmReward] = useState<RewardItem | null>(null);
  const [bundleModalReward, setBundleModalReward] = useState<RewardItem | null>(null);
  const [bundleDrinkId, setBundleDrinkId] = useState("");
  const [bundleSnackId, setBundleSnackId] = useState("");
  const [bundleFoodId, setBundleFoodId] = useState("");
  const [confirmBundleSelections, setConfirmBundleSelections] = useState<
    Array<{ slot: RewardCategory; rewardId: string; name: string }>
  >([]);
  const [merchHandoverChecked, setMerchHandoverChecked] = useState(false);
  const [issuedVoucher, setIssuedVoucher] = useState<IssuedVoucher | null>(null);

  useEffect(() => {
    searchInputRef.current?.focus();
  }, []);

  const loadRewards = useCallback(() => {
    let isMounted = true;
    getRewardsList(true)
      .then((data) => {
        if (isMounted) {
          setRewards(data as RewardItem[]);
          setLoadingRewards(false);
        }
      })
      .catch(() => {
        if (isMounted) {
          toast.error("Gagal memuat katalog reward");
          setLoadingRewards(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    return loadRewards();
  }, [loadRewards]);

  const drinkOptions = rewards.filter((r) => r.isBundleOption && r.category === "DRINK");
  const snackOptions = rewards.filter((r) => r.isBundleOption && r.category === "SNACK");
  const foodOptions = rewards.filter((r) => r.isBundleOption && r.category === "FOOD");
  const displayRewards = rewards.filter((r) => r.isRedeemableAlone);
  const tierCounts = countRewardsByPointTier(displayRewards);
  const filteredDisplayRewards = filterRewardsByPointTier(displayRewards, tierFilter);

  async function handleSearch(codeToSearch?: string) {
    const query = (codeToSearch ?? searchInput).trim();
    if (!query) {
      toast.error("Ketik kode member atau scan QR terlebih dahulu");
      searchInputRef.current?.focus();
      return;
    }

    const normalized = query.toUpperCase().replace(/\s+/g, "");
    if (normalized.startsWith("VCR-")) {
      setDetectedVoucherCode(normalized);
      setMember(null);
      toast.info(
        `Kode Voucher ${normalized} terdeteksi. Buka halaman Scan Voucher untuk ACC penukaran.`
      );
      return;
    }

    setDetectedVoucherCode(null);
    setSearching(true);
    try {
      const res = await findMemberForCashier(query);
      if (res.success && res.member) {
        setMember(res.member);
        toast.success(`Member ditemukan: ${res.member.name}`);
        setSearchInput("");
      } else {
        toast.error(res.error || "Member tidak ditemukan");
        setMember(null);
        searchInputRef.current?.focus();
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Terjadi kesalahan pencarian");
      setMember(null);
    } finally {
      setSearching(false);
    }
  }

  function handleCameraScanSuccess(decodedText: string) {
    setCameraModalOpen(false);
    setSearchInput(decodedText);
    handleSearch(decodedText);
  }

  function openRedeemFlow(reward: RewardItem) {
    if (!member) {
      toast.error("Scan QR member terlebih dahulu");
      searchInputRef.current?.focus();
      return;
    }
    setMerchHandoverChecked(false);
    if (reward.kind === "BUNDLE") {
      setBundleDrinkId("");
      setBundleSnackId("");
      setBundleFoodId("");
      setBundleModalReward(reward);
      return;
    }
    setConfirmBundleSelections([]);
    setConfirmReward(reward);
  }

  function proceedFromBundleToConfirm() {
    if (!bundleModalReward) return;
    const d = drinkOptions.find((x) => x.id === bundleDrinkId);
    const s = snackOptions.find((x) => x.id === bundleSnackId);
    const f = foodOptions.find((x) => x.id === bundleFoodId);
    if (!d || !s || !f) {
      toast.error("Pilih tepat 1 Minuman, 1 Snack, dan 1 Makanan");
      return;
    }

    setConfirmBundleSelections([
      { slot: "DRINK", rewardId: d.id, name: d.name },
      { slot: "SNACK", rewardId: s.id, name: s.name },
      { slot: "FOOD", rewardId: f.id, name: f.name },
    ]);
    setConfirmReward(bundleModalReward);
    setBundleModalReward(null);
  }

  async function handleRedeem(reward: RewardItem) {
    if (!member) {
      toast.error("Scan QR member terlebih dahulu sebelum menukar reward");
      searchInputRef.current?.focus();
      return;
    }

    if (reward.kind === "MERCH" && !merchHandoverChecked) {
      toast.error("Konfirmasi serah terima merchandise terlebih dahulu");
      return;
    }

    setRedeemingId(reward.id);
    try {
      const res = await redeemReward({
        memberId: member.id,
        rewardId: reward.id,
        shift,
        bundleSelections:
          reward.kind === "BUNDLE"
            ? confirmBundleSelections.map((b) => ({
                slot: b.slot,
                rewardId: b.rewardId,
              }))
            : undefined,
      });

      if (res.success) {
        toast.success(`Penukaran berhasil! Hadiah "${res.rewardName}" sudah diserahkan.`);
        setMember((prev) =>
          prev
            ? {
                ...prev,
                balance: res.newBalance,
                todayRedemption: prev.todayRedemption
                  ? {
                      ...prev.todayRedemption,
                      todayCount: prev.todayRedemption.todayCount + 1,
                      limitReached:
                        prev.todayRedemption.dailyLimit > 0 &&
                        prev.todayRedemption.todayCount + 1 >=
                          prev.todayRedemption.dailyLimit,
                    }
                  : undefined,
              }
            : null
        );
        loadRewards();
        setIssuedVoucher({
          voucherCode: res.voucherCode,
          rewardName: res.rewardName,
          pointsSpent: res.pointsSpent,
          status: res.status,
          items: res.items,
          memberName: member.name,
          memberCode: member.code,
          newBalance: res.newBalance,
          createdAt: res.createdAt,
          qrDataUrl: res.qrDataUrl,
        });
        setConfirmReward(null);
        setConfirmBundleSelections([]);
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Gagal menukar reward");
    } finally {
      setRedeemingId(null);
    }
  }

  const hasDailyLimit = (member?.todayRedemption?.dailyLimit ?? 0) > 0;
  const limitReached = Boolean(hasDailyLimit && member?.todayRedemption?.limitReached);

  return (
    <div>
      <PageHeader
        title="Tukar reward"
        subtitle="Item satuan, Paket 1000 Poin & merchandise"
        actions={
          <SegmentedControl
            value={shift}
            onChange={setShift}
            options={[
              { label: "Shift Pagi", value: "PAGI" },
              { label: "Shift Siang", value: "SIANG" },
              { label: "Shift Malam", value: "MALAM" },
            ]}
          />
        }
      />

      {/* Pencarian Member & Kartu Saldo */}
      <div
        className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] px-5 py-4"
        style={{ boxShadow: "var(--sh)" }}
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            ref={searchInputRef}
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleSearch();
              }
            }}
            placeholder="Scan QR member atau ketik kode (MBR-000001) / no. HP"
            className="flex-1 min-w-[220px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px] focus:outline-none focus:border-[var(--brand)]"
          />
          <button
            type="button"
            onClick={() => handleSearch()}
            disabled={searching}
            className="inline-flex items-center gap-2 bg-[var(--btn)] text-white rounded-[12px] px-4 py-2.5 text-[14px] font-semibold cursor-pointer disabled:opacity-50"
          >
            {searching ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}
            Cari member
          </button>
          <button
            type="button"
            onClick={() => setCameraModalOpen(true)}
            className="inline-flex items-center gap-2 border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px] font-semibold cursor-pointer"
            style={{ boxShadow: "var(--sh)" }}
          >
            <Camera size={16} />
            Kamera
          </button>
          <Link
            href="/kasir/voucher"
            className="inline-flex items-center gap-1.5 border border-[var(--brand)]/30 bg-[var(--mint)] text-[var(--brand)] rounded-[12px] px-3.5 py-2.5 text-[13.5px] font-semibold hover:opacity-90"
          >
            Scan Voucher (VCR-)
            <ArrowRight size={14} />
          </Link>
        </div>

        {detectedVoucherCode && (
          <div className="mt-3 px-4 py-3 rounded-[12px] bg-[var(--warnbg)] border border-[var(--warn)]/30 text-[var(--ink)] text-[13px] flex flex-wrap items-center justify-between gap-2">
            <span>
              Kode <b className="font-mono">{detectedVoucherCode}</b> adalah Voucher Member. Lanjutkan validasi &amp; ACC di halaman Scan Voucher.
            </span>
            <Link
              href={`/kasir/voucher?code=${encodeURIComponent(detectedVoucherCode)}`}
              className="inline-flex items-center gap-1.5 bg-[var(--btn)] text-white rounded-[10px] px-3 py-1.5 text-[12.5px] font-bold"
            >
              Buka Scan Voucher
              <ArrowRight size={14} />
            </Link>
          </div>
        )}

        {/* Profil Member Terpilih */}
        {member && (
          <div className="mt-4 pt-4 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-[var(--olive)] text-[#10331F] grid place-items-center font-bold">
                {member.name.charAt(0).toUpperCase()}
              </div>
              <div>
                <b className="text-[14px] font-semibold text-[var(--ink)]">{member.name}</b>
                <div className="text-[11.5px] font-normal text-[var(--mut)] font-mono">
                  {member.code} · {member.levelInfo.level}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-5">
              {hasDailyLimit && member.todayRedemption && (
                <div className="text-right">
                  <span className="text-[11.5px] text-[var(--mut)] block">Tukar hari ini</span>
                  <StatusPill variant={limitReached ? "danger" : "neutral"}>
                    {member.todayRedemption.todayCount}/{member.todayRedemption.dailyLimit} kali
                  </StatusPill>
                </div>
              )}
              <div className="text-right">
                <span className="text-[12px] font-medium text-[var(--mut)] block">Saldo tersedia</span>
                <span className="text-[29px] font-bold tracking-[-0.025em] leading-[1.15] text-[var(--brand)] tabular-nums">
                  {member.balance.toLocaleString("id-ID")} poin
                </span>
              </div>
            </div>
            {limitReached && (
              <div className="w-full mt-1 px-3.5 py-2.5 rounded-[12px] bg-[var(--badbg)] border border-[var(--bad)]/20 text-[var(--bad)] text-[12.5px] font-semibold flex items-center gap-2">
                <AlertTriangle size={15} className="shrink-0" />
                <span>
                  Member sudah mencapai batas penukaran harian ({member.todayRedemption?.todayCount}/{member.todayRedemption?.dailyLimit}).
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Header Pilihan Reward */}
      <div className="flex flex-wrap items-center justify-between gap-2 mt-5 mb-3">
        <h2 className="text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ink)] flex items-center gap-2">
          Pilihan reward
          <StatusPill variant="success">{filteredDisplayRewards.length} produk</StatusPill>
        </h2>
        <button
          type="button"
          onClick={() => loadRewards()}
          className="inline-flex items-center gap-2 border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] rounded-[12px] px-3.5 py-2 text-[13px] font-semibold cursor-pointer"
          style={{ boxShadow: "var(--sh)" }}
        >
          <RefreshCw size={15} />
          Segarkan
        </button>
      </div>

      {!loadingRewards && displayRewards.length > 0 && (
        <div className="mb-4">
          <FilterChips
            value={tierFilter}
            onChange={setTierFilter}
            options={[
              { label: `Semua (${tierCounts.ALL})`, value: "ALL" },
              { label: `100 Poin (${tierCounts["100"]})`, value: "100" },
              { label: `500 Poin (${tierCounts["500"]})`, value: "500" },
              { label: `1000 Poin (${tierCounts["1000"]})`, value: "1000" },
            ]}
          />
        </div>
      )}

      {/* Daftar Reward Per Kategori */}
      {loadingRewards ? (
        <div
          className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-12 text-center text-[var(--mut)]"
          style={{ boxShadow: "var(--sh)" }}
        >
          <Loader2 size={24} className="animate-spin mx-auto mb-2 text-[var(--brand)]" />
          Memuat katalog reward...
        </div>
      ) : filteredDisplayRewards.length === 0 ? (
        <div
          className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-5"
          style={{ boxShadow: "var(--sh)" }}
        >
          <EmptyState
            icon={<Gift size={24} />}
            title={
              displayRewards.length === 0
                ? "Belum ada reward aktif"
                : "Tidak ada reward pada paket poin ini"
            }
            description={
              displayRewards.length === 0 ? (
                <>
                  Tambahkan reward di menu{" "}
                  <Link href="/admin/reward" className="text-[var(--brand)] font-semibold hover:underline">
                    Katalog reward
                  </Link>
                  .
                </>
              ) : (
                "Pilih paket poin lain untuk melihat produk yang tersedia."
              )
            }
          />
        </div>
      ) : (
        <div className="space-y-6">
          {CATEGORY_SECTIONS.map((sec) => {
            const list = filteredDisplayRewards.filter(sec.filter);
            if (list.length === 0) return null;

            return (
              <section key={sec.key}>
                <div className="flex items-center gap-2 mb-3">
                  <h3 className="text-[16px] font-bold tracking-[-0.015em] text-[var(--ink)]">{sec.title}</h3>
                  <span className="text-[12px] text-[var(--mut)] font-semibold">({list.length})</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {list.map((reward) => {
                    const outOfStock = reward.stock !== null && reward.stock <= 0;
                    const insufficientMin = member ? member.balance < redeemMinPoints : false;
                    const insufficientCost = member ? member.balance < reward.pointsCost : false;
                    const shortage = member ? Math.max(reward.pointsCost - member.balance, 0) : 0;
                    const canRedeem = Boolean(
                      member && !limitReached && !outOfStock && !insufficientMin && !insufficientCost
                    );

                    return (
                      <div
                        key={reward.id}
                        className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] px-5 py-[18px] flex flex-col justify-between gap-3"
                        style={{ boxShadow: "var(--sh)" }}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="w-9 h-9 rounded-[11px] bg-[var(--in)] border border-[var(--line)] text-[var(--brand)] grid place-items-center">
                              {reward.kind === "BUNDLE" ? <Package size={18} /> : <Gift size={18} />}
                            </span>
                            <div className="flex items-center gap-1.5">
                              {reward.kind === "BUNDLE" && (
                                <StatusPill variant="success">Paket 3 Item</StatusPill>
                              )}
                              {reward.kind === "MERCH" && (
                                <StatusPill variant={outOfStock ? "danger" : "warn"}>
                                  {outOfStock ? "Stok habis" : `Sisa stok ${reward.stock}`}
                                </StatusPill>
                              )}
                              {reward.kind !== "MERCH" && reward.stock !== null && (
                                <StatusPill variant={outOfStock ? "danger" : "neutral"}>
                                  {outOfStock ? "Habis" : `Stok ${reward.stock}`}
                                </StatusPill>
                              )}
                            </div>
                          </div>

                          <h4 className="font-semibold text-[14px] text-[var(--ink)] mt-3">{reward.name}</h4>
                          {reward.description && (
                            <p className="text-[12.5px] font-normal text-[var(--mut)] mt-1 line-clamp-2">
                              {reward.description}
                            </p>
                          )}
                          <b className="block text-[21px] font-bold tracking-[-0.02em] text-[var(--brand)] mt-2 tabular-nums">
                            {reward.pointsCost.toLocaleString("id-ID")} poin
                          </b>
                        </div>

                        {!member ? (
                          <span className="text-[12px] text-[var(--mut)]">
                            Pilih member untuk menukar
                          </span>
                        ) : limitReached ? (
                          <button
                            type="button"
                            disabled
                            className="w-full py-2.5 rounded-[12px] bg-[var(--badbg)] text-[var(--bad)] text-[12.5px] font-semibold"
                          >
                            Batas harian tercapai
                          </button>
                        ) : outOfStock ? (
                          <button
                            type="button"
                            disabled
                            className="w-full py-2.5 rounded-[12px] bg-[var(--bg)] text-[var(--mut)] text-[13px] font-semibold opacity-60"
                          >
                            Stok habis
                          </button>
                        ) : insufficientMin ? (
                          <button
                            type="button"
                            disabled
                            className="w-full py-2.5 rounded-[12px] bg-[var(--warnbg)] text-[var(--warn)] text-[13px] font-semibold"
                          >
                            Saldo di bawah minimal ({redeemMinPoints})
                          </button>
                        ) : insufficientCost ? (
                          <button
                            type="button"
                            disabled
                            className="w-full py-2.5 rounded-[12px] bg-[var(--bg)] text-[var(--mut)] text-[13px] font-semibold"
                          >
                            Kurang {shortage.toLocaleString("id-ID")} poin
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openRedeemFlow(reward)}
                            disabled={!canRedeem || redeemingId === reward.id}
                            className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-[12px] bg-[var(--btn)] text-white text-[13.5px] font-semibold cursor-pointer hover:opacity-95"
                          >
                            {reward.kind === "BUNDLE" ? "Pilih isi paket" : "Tukar reward"}{" "}
                            <ArrowRight size={15} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Modal Pemilih 3 Slot Paket 1000 Poin */}
      {bundleModalReward && member && (
        <div className="fixed inset-0 bg-black/55 z-50 flex items-center justify-center p-4">
          <div
            className="bg-[var(--card)] border border-[var(--line)] rounded-[22px] max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto"
            style={{ boxShadow: "var(--sh)" }}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ink)]">
                  Pilih Isi {bundleModalReward.name}
                </h3>
                <p className="text-[13px] text-[var(--mut)] mt-0.5">
                  Wajib memilih tepat 1 Minuman, 1 Snack, dan 1 Makanan ({bundleModalReward.pointsCost.toLocaleString("id-ID")} poin).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBundleModalReward(null)}
                className="p-1.5 rounded-lg text-[var(--mut)] hover:text-[var(--ink)] cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Slot 1: Minuman */}
            <div className="space-y-1.5">
              <label className="block text-[13px] font-bold text-[var(--ink)]">
                1. Pilih Minuman (DRINK) <span className="text-[var(--bad)]">*</span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                {drinkOptions.map((opt) => {
                  const selected = bundleDrinkId === opt.id;
                  const out = opt.stock !== null && opt.stock <= 0;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={out}
                      onClick={() => setBundleDrinkId(opt.id)}
                      className={`text-left px-3 py-2.5 rounded-[12px] border text-[13px] font-semibold transition-colors cursor-pointer disabled:opacity-45 ${
                        selected
                          ? "bg-[var(--mint)] border-[var(--brand)] text-[var(--brand)]"
                          : "bg-[var(--in)] border-[var(--line)] text-[var(--ink)] hover:border-[var(--brand)]/50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate">{opt.name}</span>
                        {selected && <CheckCircle2 size={15} className="shrink-0" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Slot 2: Snack */}
            <div className="space-y-1.5">
              <label className="block text-[13px] font-bold text-[var(--ink)]">
                2. Pilih Snack (SNACK) <span className="text-[var(--bad)]">*</span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                {snackOptions.map((opt) => {
                  const selected = bundleSnackId === opt.id;
                  const out = opt.stock !== null && opt.stock <= 0;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={out}
                      onClick={() => setBundleSnackId(opt.id)}
                      className={`text-left px-3 py-2.5 rounded-[12px] border text-[13px] font-semibold transition-colors cursor-pointer disabled:opacity-45 ${
                        selected
                          ? "bg-[var(--mint)] border-[var(--brand)] text-[var(--brand)]"
                          : "bg-[var(--in)] border-[var(--line)] text-[var(--ink)] hover:border-[var(--brand)]/50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate">{opt.name}</span>
                        {selected && <CheckCircle2 size={15} className="shrink-0" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Slot 3: Makanan */}
            <div className="space-y-1.5">
              <label className="block text-[13px] font-bold text-[var(--ink)]">
                3. Pilih Makanan (FOOD) <span className="text-[var(--bad)]">*</span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                {foodOptions.map((opt) => {
                  const selected = bundleFoodId === opt.id;
                  const out = opt.stock !== null && opt.stock <= 0;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={out}
                      onClick={() => setBundleFoodId(opt.id)}
                      className={`text-left px-3 py-2.5 rounded-[12px] border text-[13px] font-semibold transition-colors cursor-pointer disabled:opacity-45 ${
                        selected
                          ? "bg-[var(--mint)] border-[var(--brand)] text-[var(--brand)]"
                          : "bg-[var(--in)] border-[var(--line)] text-[var(--ink)] hover:border-[var(--brand)]/50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate">{opt.name}</span>
                        {selected && <CheckCircle2 size={15} className="shrink-0" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[var(--line)]">
              <button
                type="button"
                onClick={() => setBundleModalReward(null)}
                className="border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] rounded-[12px] px-4 py-2 text-[14px] font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={!bundleDrinkId || !bundleSnackId || !bundleFoodId}
                onClick={proceedFromBundleToConfirm}
                className="bg-[var(--btn)] text-white rounded-[12px] px-4 py-2 text-[14px] font-semibold cursor-pointer disabled:opacity-45"
              >
                Lanjut konfirmasi
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Tukar */}
      {confirmReward && member && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div
            className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] max-w-md w-full p-6 space-y-4"
            style={{ boxShadow: "var(--sh)" }}
          >
            <h3 className="text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ink)]">Konfirmasi penukaran</h3>
            <div className="text-[14px] text-[var(--mut)] space-y-2">
              <p>
                Tukarkan{" "}
                <b className="text-[var(--ink)]">
                  {confirmReward.pointsCost.toLocaleString("id-ID")} poin
                </b>{" "}
                milik <b className="text-[var(--ink)]">{member.name}</b> (
                <span className="font-mono text-[var(--ink)]">{member.code}</span>) untuk{" "}
                <b className="text-[var(--ink)]">{confirmReward.name}</b> (Shift{" "}
                <b>{shift}</b>)?
              </p>

              {confirmBundleSelections.length > 0 && (
                <div className="bg-[var(--in)] border border-[var(--line)] rounded-[12px] p-3 text-[13px] space-y-1">
                  <div className="font-bold text-[var(--ink)]">Rincian isi paket:</div>
                  {confirmBundleSelections.map((b) => (
                    <div key={b.slot} className="flex justify-between">
                      <span className="text-[var(--mut)]">
                        {b.slot === "DRINK" ? "Minuman" : b.slot === "SNACK" ? "Snack" : "Makanan"}
                      </span>
                      <b className="text-[var(--ink)]">{b.name}</b>
                    </div>
                  ))}
                </div>
              )}

              {confirmReward.kind === "MERCH" && (
                <div className="bg-[var(--warnbg)] border border-[var(--warn)]/30 rounded-[12px] p-3 space-y-2 text-[12.5px] text-[var(--warn)]">
                  <div>
                    Sisa stok merchandise saat ini:{" "}
                    <b>{confirmReward.stock ?? 0}</b> unit.
                  </div>
                  <label className="flex items-start gap-2 cursor-pointer text-[var(--ink)] font-semibold">
                    <input
                      type="checkbox"
                      checked={merchHandoverChecked}
                      onChange={(e) => setMerchHandoverChecked(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-[var(--btn)]"
                    />
                    <span>Barang merchandise fisik sudah dicek dan siap diserahterimakan ke member</span>
                  </label>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={redeemingId === confirmReward.id}
                onClick={() => setConfirmReward(null)}
                className="border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] rounded-[12px] px-4 py-2 text-[14px] font-semibold cursor-pointer disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={
                  redeemingId === confirmReward.id ||
                  (confirmReward.kind === "MERCH" && !merchHandoverChecked)
                }
                onClick={() => handleRedeem(confirmReward)}
                className="bg-[var(--btn)] text-white rounded-[12px] px-4 py-2 text-[14px] font-semibold cursor-pointer disabled:opacity-50 inline-flex items-center gap-2"
              >
                {redeemingId === confirmReward.id && <Loader2 size={16} className="animate-spin" />}
                Ya, Tukar &amp; Serahkan
              </button>
            </div>
          </div>
        </div>
      )}

      {cameraModalOpen && (
        <CameraScannerModal
          onScan={handleCameraScanSuccess}
          onClose={() => setCameraModalOpen(false)}
        />
      )}

      {issuedVoucher && (
        <VoucherCardModal
          voucher={issuedVoucher}
          onClose={() => setIssuedVoucher(null)}
        />
      )}
    </div>
  );
}
