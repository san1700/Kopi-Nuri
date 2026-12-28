"use client";

import { useState } from "react";
import type { RewardCategory } from "@prisma/client";
import { AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { createMemberVoucherAction } from "@/app/actions/member-portal";
import {
  MemberVoucherQrModal,
  type MemberVoucherQrView,
} from "@/components/member/member-voucher-qr-modal";
import { RewardArt, btnSmall } from "@/components/member/parts";
import { ConfirmDialog, useLast } from "@/components/ui/overlay";
import { rewardBlock, type MemberReward, type MemberRewardCatalog } from "@/lib/member-reward";
import { BUNDLE_SLOT_LABELS } from "@/lib/reward-tiers";

const SLOTS: RewardCategory[] = ["DRINK", "SNACK", "FOOD"];

/** Satu baris reward dengan tombol pilih, atau alasan kenapa belum bisa diambil. */
export function RewardRow({
  reward,
  catalog,
  onPick,
}: {
  reward: MemberReward;
  catalog: MemberRewardCatalog;
  onPick: (reward: MemberReward) => void;
}) {
  const block = rewardBlock(reward, catalog);
  const bundle = reward.kind === "BUNDLE";
  // Deskripsi bawaan hanya mengulang nama reward
  const description = bundle
    ? "1 minuman, 1 snack, 1 makanan"
    : reward.description?.includes(reward.name)
      ? null
      : reward.description;
  return (
    <li className="flex items-center gap-3.5 py-2.5">
      <RewardArt
        name={reward.name}
        category={reward.category}
        className={`size-14 ${block ? "opacity-65 grayscale-[.85]" : ""}`}
      />
      <div className="min-w-0 flex-1">
        <h3 className="text-[15px] font-semibold leading-snug break-words">{reward.name}</h3>
        <p className="text-[13px] text-[var(--mut)]">
          {reward.pointCost.toLocaleString("id-ID")} poin
          {reward.stock !== null &&
            ` · stok${reward.kind === "MERCH" ? " outletmu" : ""} ${reward.stock.toLocaleString("id-ID")}`}
        </p>
        {description && (
          <p className="line-clamp-2 text-[13px] text-[var(--mut)]">{description}</p>
        )}
        {block && bundle && (
          <p className="text-[13px] font-semibold text-[var(--mut)]">{block}</p>
        )}
      </div>
      {block && !bundle ? (
        <span className="max-w-[104px] shrink-0 text-right text-[13px] font-semibold text-[var(--mut)]">
          {block}
        </span>
      ) : (
        <button
          type="button"
          onClick={() => onPick(reward)}
          aria-label={`${block ? "Lihat isi" : "Pilih"} ${reward.name}`}
          className={
            block ? `${btnSmall} bg-[var(--in)]! text-[var(--ink)]!` : btnSmall
          }
        >
          {block ? "Lihat isi" : "Pilih"}
        </button>
      )}
    </li>
  );
}

/** Pilih isi paket bila perlu, konfirmasi potong poin, lalu tampilkan QR voucher. */
export function RedeemFlow({
  reward,
  catalog,
  onClose,
  onCreated,
}: {
  reward: MemberReward | null;
  catalog: MemberRewardCatalog;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [picks, setPicks] = useState<Partial<Record<RewardCategory, string>>>({});
  const [busy, setBusy] = useState(false);
  const [voucher, setVoucher] = useState<MemberVoucherQrView | null>(null);
  const shown = useLast(reward);

  const bundle = shown?.kind === "BUNDLE";
  const block = shown && rewardBlock(shown, catalog);
  const complete = !bundle || SLOTS.every((slot) => picks[slot]);

  function close() {
    onClose();
    setPicks({});
  }

  async function confirm() {
    if (!reward || busy || !complete) return;
    setBusy(true);
    try {
      const res = await createMemberVoucherAction({
        rewardId: reward.id,
        bundleSelections: bundle
          ? SLOTS.map((slot) => ({ slot, rewardId: picks[slot]! }))
          : undefined,
      });
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      toast.success(`Voucher ${res.data.voucherCode} berhasil dibuat`);
      close();
      setVoucher({ ...res.data, brandName: catalog.brand?.name });
      onCreated();
    } catch {
      toast.error("Voucher belum bisa dibuat. Periksa koneksi, lalu cek Voucher saya.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <ConfirmDialog
        open={reward !== null}
        onClose={close}
        onConfirm={confirm}
        busy={busy}
        disabled={!!block || !complete}
        title={bundle ? "Pilih isi paket" : "Tukar reward ini?"}
        confirmLabel="Ambil voucher"
      >
        {shown && (
          <>
            <div className="flex items-center gap-3 rounded-[14px] bg-[var(--in)] p-3">
              <RewardArt name={shown.name} category={shown.category} />
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-bold leading-snug">{shown.name}</p>
                <p className="text-[13px] text-[var(--mut)]">
                  {block ??
                    `Saldo ${catalog.balance.toLocaleString("id-ID")} menjadi ${(
                      catalog.balance - shown.pointCost
                    ).toLocaleString("id-ID")} poin`}
                </p>
              </div>
              <span className="shrink-0 text-[16px] font-bold tabular-nums">
                −{shown.pointCost.toLocaleString("id-ID")}
              </span>
            </div>

            {bundle &&
              SLOTS.map((slot) => {
                const options = catalog.rewards.filter(
                  (r) => r.isBundleOption && r.category === slot
                );
                return (
                  <fieldset key={slot} className="mt-4">
                    <legend className="mb-2 text-[14px] font-bold">
                      {BUNDLE_SLOT_LABELS[slot]}
                    </legend>
                    {options.length === 0 && (
                      <p className="text-[13px] text-[var(--mut)]">Belum ada pilihan.</p>
                    )}
                    <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2">
                      {options.map((option) => (
                        <label
                          key={option.id}
                          className="flex min-h-[56px] cursor-pointer items-center gap-2 rounded-[12px] border border-[var(--line)] py-1.5 pr-2.5 pl-1.5 text-[13.5px] font-semibold leading-tight has-checked:border-[var(--brand)] has-checked:bg-[var(--mint)] has-disabled:cursor-not-allowed has-disabled:opacity-50 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-[var(--coral)]"
                        >
                          <input
                            type="radio"
                            name={slot}
                            value={option.id}
                            checked={picks[slot] === option.id}
                            disabled={option.stock !== null && option.stock <= 0}
                            onChange={() => setPicks((prev) => ({ ...prev, [slot]: option.id }))}
                            className="sr-only"
                          />
                          <RewardArt
                            name={option.name}
                            category={option.category}
                            className="size-10"
                          />
                          <span className="min-w-0 break-words">{option.name}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                );
              })}

            {shown.kind === "MERCH" && shown.stock !== null && shown.stock <= 0 && (
              <p className="mt-3 flex gap-2 rounded-[12px] bg-[var(--warnbg)] p-3">
                <AlertTriangle size={16} className="mt-0.5 shrink-0 text-[var(--warn)]" />
                <span>
                  Stok di {catalog.branchName || "outlet kamu"} sedang kosong. Voucher tetap bisa
                  dipakai di outlet lain yang masih punya stok.
                </span>
              </p>
            )}

            <p className="mt-3 leading-relaxed text-[var(--mut)]">
              Poin langsung dipotong dan voucher tersimpan. Kalau dibatalkan sebelum dipakai, poin
              kembali penuh.
            </p>
          </>
        )}
      </ConfirmDialog>
      <MemberVoucherQrModal voucher={voucher} onClose={() => setVoucher(null)} fresh />
    </>
  );
}
