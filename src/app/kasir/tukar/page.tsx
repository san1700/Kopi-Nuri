"use client";

import { Suspense, useState, useEffect, useRef, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Gift, RefreshCw, AlertTriangle, Package, CheckCircle2 } from "lucide-react";
import { RewardCategory, RewardKind } from "@prisma/client";
import { getCashierRules } from "@/app/actions/cashier";
import { findMemberForCashier, CashierMemberProfile } from "@/app/actions/transaction";
import { getRewardsList } from "@/app/actions/reward";
import { redeemReward } from "@/app/actions/redemption";
import { MemberCard, ScanBox, ShiftPicker, card, cardTitle, useShift } from "@/components/kasir/parts";
import { VoucherCardModal } from "@/components/voucher-card-modal";
import { ListSkeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { PageHeader, EmptyState, FilterChips } from "@/components/ui/kopi-ui";
import { ConfirmDialog, Overlay, btnPrimary, btnSecondary } from "@/components/ui/overlay";
import {
  BUNDLE_SLOT_LABELS,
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

function categoryLabel(reward: RewardItem) {
  if (reward.kind === "BUNDLE") return "Paket 3 item";
  if (reward.kind === "MERCH") return "Merchandise";
  return reward.category ? BUNDLE_SLOT_LABELS[reward.category] ?? "Lainnya" : "Lainnya";
}

function TukarRewardContent() {
  const router = useRouter();
  const memberParam = useSearchParams().get("member");
  const [searchError, setSearchError] = useState<string | null>(null);
  const [member, setMember] = useState<CashierMemberProfile | null>(null);
  const [shift, setShift] = useShift();
  const [redeemMinPoints, setRedeemMinPoints] = useState(0);

  const [rewards, setRewards] = useState<RewardItem[]>([]);
  const [tierFilter, setTierFilter] = useState<RewardTierFilter>("ALL");
  const [loadingRewards, setLoadingRewards] = useState(true);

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
    // Bila gagal dimuat, batas minimal tetap diperiksa server saat menukar
    getCashierRules()
      .then((rules) => setRedeemMinPoints(rules.redeemMin))
      .catch(() => {});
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

  const handleCode = useCallback(
    async (raw: string): Promise<boolean> => {
      const code = raw.trim().toUpperCase().replace(/\s+/g, "");
      if (/^(VCR|KN)-/.test(code)) {
        toast.info("Ini kode voucher. Membuka Scan Voucher.");
        router.push(`/kasir/voucher?code=${encodeURIComponent(code)}`);
        return true;
      }
      try {
        const res = await findMemberForCashier(raw);
        if (res.success && res.member) {
          setSearchError(null);
          setMember(res.member);
          return true;
        }
        setSearchError(res.error || "Member tidak ditemukan");
      } catch {
        setSearchError("Gagal mencari member. Periksa koneksi, lalu coba lagi.");
      }
      return false;
    },
    [router]
  );

  const handledParam = useRef<string | null>(null);
  useEffect(() => {
    if (!memberParam || handledParam.current === memberParam) return;
    handledParam.current = memberParam;
    void handleCode(memberParam);
  }, [memberParam, handleCode]);

  function openRedeemFlow(reward: RewardItem) {
    if (!member) {
      toast.error("Scan QR member terlebih dahulu");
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

  /** Alasan reward belum bisa ditukar member ini; null bila bisa. */
  function blockedReason(reward: RewardItem): string | null {
    if (!member) return "Pilih member dulu";
    if (reward.stock !== null && reward.stock <= 0) return "Stok habis";
    if (limitReached) return "Batas harian tercapai";
    if (member.balance < redeemMinPoints)
      return `Saldo minimal ${redeemMinPoints.toLocaleString("id-ID")} poin`;
    if (member.balance < reward.pointsCost)
      return `Kurang ${(reward.pointsCost - member.balance).toLocaleString("id-ID")} poin`;
    return null;
  }

  const sortedRewards = member
    ? [...filteredDisplayRewards].sort(
        (a, b) => Number(blockedReason(a) !== null) - Number(blockedReason(b) !== null)
      )
    : filteredDisplayRewards;

  return (
    <div>
      <PageHeader
        title="Tukar reward"
        subtitle="Tukar poin member langsung di kasir"
        actions={
          <ShiftPicker value={shift} onChange={setShift} />
        }
      />

      {member ? (
        <MemberCard member={member} onChange={() => setMember(null)}>
          {hasDailyLimit && member.todayRedemption && (
            <p
              className={`mt-4 flex items-center gap-2 border-t border-[var(--line)] pt-3 text-[13px] ${
                limitReached ? "font-semibold text-[var(--bad)]" : "text-[var(--mut)]"
              }`}
            >
              {limitReached && <AlertTriangle size={15} className="shrink-0" />}
              Sudah menukar {member.todayRedemption.todayCount} dari{" "}
              {member.todayRedemption.dailyLimit} kali hari ini.
            </p>
          )}
        </MemberCard>
      ) : (
        <ScanBox
          title="Scan QR member"
          placeholder="Scan QR, atau ketik nama / no. HP / kode"
          searchNames
          onCode={handleCode}
          error={searchError}
          onError={setSearchError}
        />
      )}

      <section className={`${card} mt-3 sm:mt-4`}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className={cardTitle}>Pilihan reward</h2>
          <button
            type="button"
            onClick={() => loadRewards()}
            title="Segarkan"
            className={`${btnSecondary} max-sm:w-11 max-sm:px-0!`}
          >
            <RefreshCw size={15} />
            <span className="max-sm:sr-only">Segarkan</span>
          </button>
        </div>

        {!loadingRewards && displayRewards.length > 0 && (
          <FilterChips
            value={tierFilter}
            onChange={setTierFilter}
            options={[
              { label: `Semua (${tierCounts.ALL})`, value: "ALL" },
              { label: `100 poin (${tierCounts["100"]})`, value: "100" },
              { label: `500 poin (${tierCounts["500"]})`, value: "500" },
              { label: `1.000 poin (${tierCounts["1000"]})`, value: "1000" },
            ]}
          />
        )}

        {loadingRewards ? (
          <ListSkeleton rows={8} />
        ) : sortedRewards.length === 0 ? (
          <EmptyState
            icon={<Gift size={24} />}
            title={
              displayRewards.length === 0
                ? "Belum ada reward aktif"
                : "Tidak ada reward pada pilihan poin ini"
            }
            description={
              displayRewards.length === 0
                ? "Reward ditambahkan oleh General Manager di Katalog reward."
                : "Pilih jumlah poin lain."
            }
          />
        ) : (
          <ul className="mt-2 divide-y divide-[var(--line)]">
            {sortedRewards.map((reward) => {
              const blocked = blockedReason(reward);
              return (
                <li key={reward.id} className="flex items-center gap-3 py-2 sm:py-3">
                  <span
                    aria-hidden="true"
                    className={`grid size-9 sm:size-11 shrink-0 place-items-center rounded-[12px] ${
                      blocked
                        ? "bg-[var(--bg)] text-[var(--mut)]"
                        : "bg-[var(--mint)] text-[var(--brand)]"
                    }`}
                  >
                    {reward.kind === "BUNDLE" ? <Package size={20} /> : <Gift size={20} />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <b className="block text-[14.5px] leading-snug">{reward.name}</b>
                    <span className="text-[12.5px] text-[var(--mut)]">
                      <b className="font-semibold text-[var(--ink)]">
                        {reward.pointsCost.toLocaleString("id-ID")} poin
                      </b>{" "}
                      · {categoryLabel(reward)}
                      {reward.stock !== null && ` · stok ${reward.stock}`}
                    </span>
                  </div>
                  {blocked ? (
                    <span className="max-w-[120px] shrink-0 text-right text-[12.5px] font-medium text-[var(--mut)] sm:max-w-none">
                      {blocked}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openRedeemFlow(reward)}
                      disabled={redeemingId !== null}
                      aria-label={`Tukar ${reward.name}`}
                      className={`${btnPrimary} shrink-0`}
                    >
                      {reward.kind === "BUNDLE" ? "Pilih isi" : "Tukar"}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Modal Pemilih 3 Slot Paket 1000 Poin */}
      <Overlay
        wide
        open={Boolean(bundleModalReward && member)}
        onClose={() => setBundleModalReward(null)}
        title={`Pilih isi ${bundleModalReward?.name ?? "paket"}`}
        description="Pilih 1 minuman, 1 snack, dan 1 makanan."
        footer={
          <>
            <button
              type="button"
              className={btnSecondary}
              onClick={() => setBundleModalReward(null)}
            >
              Batal
            </button>
            <button
              type="button"
              className={btnPrimary}
              disabled={!bundleDrinkId || !bundleSnackId || !bundleFoodId}
              onClick={proceedFromBundleToConfirm}
            >
              Lanjut
            </button>
          </>
        }
      >
          <div className="space-y-4">
            {[
              {
                key: "DRINK",
                label: "Minuman",
                options: drinkOptions,
                selectedId: bundleDrinkId,
                onSelect: setBundleDrinkId,
              },
              {
                key: "SNACK",
                label: "Snack",
                options: snackOptions,
                selectedId: bundleSnackId,
                onSelect: setBundleSnackId,
              },
              {
                key: "FOOD",
                label: "Makanan",
                options: foodOptions,
                selectedId: bundleFoodId,
                onSelect: setBundleFoodId,
              },
            ].map((slotGroup) => (
              <div
                key={slotGroup.key}
                role="group"
                aria-label={slotGroup.label}
                className="space-y-1.5"
              >
                <div className="text-[13px] font-bold text-[var(--ink)]">{slotGroup.label}</div>
                <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-2">
                  {slotGroup.options.map((opt) => {
                    const selected = slotGroup.selectedId === opt.id;
                    const out = opt.stock !== null && opt.stock <= 0;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={out}
                        aria-pressed={selected}
                        onClick={() => slotGroup.onSelect(opt.id)}
                        className={`min-h-[44px] min-w-0 text-left px-3 py-2.5 rounded-[12px] border text-[13px] font-semibold transition-colors cursor-pointer disabled:opacity-45 ${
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
            ))}

          </div>
      </Overlay>

      {/* Modal Konfirmasi Tukar */}
      <ConfirmDialog
        open={Boolean(confirmReward && member)}
        onClose={() => setConfirmReward(null)}
        onConfirm={() => confirmReward && void handleRedeem(confirmReward)}
        busy={redeemingId !== null}
        disabled={confirmReward?.kind === "MERCH" && !merchHandoverChecked}
        title="Tukar reward ini?"
        description={
          confirmReward &&
          member && (
            <>
              <b className="text-[var(--ink)]">
                {confirmReward.pointsCost.toLocaleString("id-ID")} poin
              </b>{" "}
              milik <b className="text-[var(--ink)]">{member.name}</b> ditukar dengan{" "}
              <b className="text-[var(--ink)]">{confirmReward.name}</b>. Sisa saldo{" "}
              {(member.balance - confirmReward.pointsCost).toLocaleString("id-ID")} poin.
            </>
          )
        }
        confirmLabel="Ya, tukar"
      >
        {confirmReward && (confirmReward.kind === "MERCH" || confirmBundleSelections.length > 0) && (
          <div className="space-y-3">
              {confirmBundleSelections.length > 0 && (
                <div className="bg-[var(--in)] border border-[var(--line)] rounded-[12px] p-3 text-[13px] space-y-1">
                  <div className="font-bold text-[var(--ink)]">Rincian isi paket:</div>
                  {confirmBundleSelections.map((b) => (
                    <div key={b.slot} className="flex justify-between gap-2">
                      <span className="text-[var(--mut)] shrink-0">
                        {BUNDLE_SLOT_LABELS[b.slot] ?? b.slot}
                      </span>
                      <b className="text-[var(--ink)] text-right min-w-0">{b.name}</b>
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
                  <label className="min-h-[44px] flex items-start gap-2.5 cursor-pointer text-[var(--ink)] font-semibold">
                    <input
                      type="checkbox"
                      checked={merchHandoverChecked}
                      onChange={(e) => setMerchHandoverChecked(e.target.checked)}
                      className="mt-0.5 w-4 h-4 shrink-0 accent-[var(--btn)]"
                    />
                    <span>Barang merchandise fisik sudah dicek dan siap diserahterimakan ke member</span>
                  </label>
                </div>
              )}
          </div>
        )}
      </ConfirmDialog>

      {issuedVoucher && (
        <VoucherCardModal
          voucher={issuedVoucher}
          onClose={() => setIssuedVoucher(null)}
        />
      )}
    </div>
  );
}

export default function KasirTukarRewardPage() {
  return (
    <Suspense fallback={null}>
      <TukarRewardContent />
    </Suspense>
  );
}
