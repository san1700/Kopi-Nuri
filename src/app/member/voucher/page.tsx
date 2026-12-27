"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type { RewardCategory } from "@prisma/client";
import { Ticket } from "lucide-react";
import { toast } from "sonner";
import { cancelMemberVoucherAction, getMemberVouchers } from "@/app/actions/member-portal";
import { MemberVoucherQrModal } from "@/components/member/member-voucher-qr-modal";
import {
  Chips,
  LoadFailed,
  MemberPage,
  RewardArt,
  btnSmall,
  formatKapan,
  memberCard,
} from "@/components/member/parts";
import { useCached } from "@/components/member/use-cached";
import { EmptyState, StatusPill } from "@/components/ui/kopi-ui";
import { ConfirmDialog, btnPrimary, useLast } from "@/components/ui/overlay";
import { ListSkeleton } from "@/components/ui/skeleton";

type VoucherStatus = "UNUSED" | "USED" | "CANCELLED";
type Tab = VoucherStatus | "ALL";

interface VoucherRow {
  id: string;
  voucherCode: string;
  status: VoucherStatus;
  pointsSpent: number;
  usedAt: string | Date | null;
  cancelledAt: string | Date | null;
  cancelReason: string | null;
  createdAt: string | Date;
  branchName: string;
  qrDataUrl: string | null;
  reward: { name: string; category: RewardCategory | null };
  items: Array<{ slot: string; name: string }>;
}

const TABS: ReadonlyArray<{ value: Tab; label: string }> = [
  { value: "UNUSED", label: "Siap ditukar" },
  { value: "USED", label: "Dipakai" },
  { value: "CANCELLED", label: "Batal" },
  { value: "ALL", label: "Semua" },
];

function statusLine(v: VoucherRow) {
  if (v.status === "USED")
    return `Dipakai ${v.usedAt ? `${formatKapan(v.usedAt)} ` : ""}di ${v.branchName}`;
  if (v.status === "CANCELLED")
    return `Dibatalkan${v.cancelledAt ? ` ${formatKapan(v.cancelledAt)}` : ""}${
      v.cancelReason ? `. ${v.cancelReason}` : ""
    }`;
  return `Dibuat ${formatKapan(v.createdAt)}`;
}

export default function MemberVoucherPage() {
  const [vouchers, setVouchers] = useCached<VoucherRow[] | null>("voucher", null);
  const [balance, setBalance] = useCached<number | null>("saldo", null);
  const [brandName, setBrandName] = useCached<string | null>("brand", null);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState<Tab>("UNUSED");
  const [opened, setOpened] = useState<VoucherRow | null>(null);
  const [cancelling, setCancelling] = useState<VoucherRow | null>(null);
  const [busy, setBusy] = useState(false);
  const target = useLast(cancelling);

  const load = useCallback(async () => {
    const res = await getMemberVouchers().catch(() => null);
    if (res?.data) {
      setVouchers(res.data);
      setBalance(res.balance ?? null);
      setBrandName(res.brand?.name ?? null);
    }
    setFailed(!res?.data);
  }, [setVouchers, setBalance, setBrandName]);

  useEffect(() => {
    const id = setTimeout(load);
    return () => clearTimeout(id);
  }, [load]);

  const all = vouchers ?? [];
  const count = (value: Tab) =>
    value === "ALL" ? all.length : all.filter((v) => v.status === value).length;
  // Data sudah urut dari yang terbaru; di Semua, yang siap ditukar tetap di atas
  const shown =
    tab === "ALL"
      ? [...all].sort((a, b) => Number(b.status === "UNUSED") - Number(a.status === "UNUSED"))
      : all.filter((v) => v.status === tab);

  async function confirmCancel() {
    if (!cancelling || busy) return;
    setBusy(true);
    try {
      const res = await cancelMemberVoucherAction({ redemptionId: cancelling.id });
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      toast.success(
        `Voucher dibatalkan. ${cancelling.pointsSpent.toLocaleString("id-ID")} poin kembali.`
      );
      setCancelling(null);
      await load();
    } catch {
      toast.error("Voucher belum bisa dibatalkan. Periksa koneksi, lalu coba lagi.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <MemberPage
      title="Voucher saya"
      sub={balance === null ? undefined : `Saldo ${balance.toLocaleString("id-ID")} poin`}
      action={
        <Link href="/member/reward" className={btnSmall}>
          Buat voucher
        </Link>
      }
      bar={
        <Chips
          label="Status voucher"
          options={TABS.map(({ value, label }) => ({
            value,
            label: vouchers ? `${label} (${count(value)})` : label,
          }))}
          value={tab}
          onChange={setTab}
        />
      }
    >
      {failed && !vouchers ? (
        <div className="my-auto">
          <LoadFailed onRetry={load} />
        </div>
      ) : !vouchers ? (
        <div className={memberCard}>
          <ListSkeleton rows={4} />
        </div>
      ) : shown.length === 0 ? (
        <div className="my-auto">
          <EmptyState
            icon={<Ticket size={24} />}
            title={tab === "UNUSED" ? "Belum ada voucher aktif" : "Belum ada voucher di sini"}
            description="Pilih reward, lalu voucher muncul di halaman ini."
            action={
              <Link href="/member/reward" className={btnPrimary}>
                Lihat reward
              </Link>
            }
          />
        </div>
      ) : (
        <ul className="content-enter space-y-2.5">
          {shown.map((v) => (
            <li key={v.id} className={`${memberCard} flex items-center gap-3 px-3! py-3`}>
              <RewardArt
                name={v.reward.name}
                category={v.reward.category}
                className={`size-14 ${v.status === "UNUSED" ? "" : "opacity-65 grayscale-[.85]"}`}
              />
              <div className="min-w-0 flex-1">
                <h2 className="text-[15px] font-semibold leading-snug break-words">
                  {v.reward.name}
                </h2>
                {v.items.length > 0 && (
                  <p className="text-[13px] break-words text-[var(--mut)]">
                    {v.items.map((item) => item.name).join(", ")}
                  </p>
                )}
                <p className="text-[13px] break-words text-[var(--mut)]">{statusLine(v)}</p>
                <p className="text-[13px] text-[var(--mut)]">
                  <span className="font-mono select-all">{v.voucherCode}</span> ·{" "}
                  {v.pointsSpent.toLocaleString("id-ID")} poin
                </p>
              </div>
              {v.status === "UNUSED" ? (
                <button
                  type="button"
                  className={btnSmall}
                  onClick={() => setOpened(v)}
                  aria-label={`Tunjukkan QR ${v.reward.name}`}
                >
                  Buka QR
                </button>
              ) : (
                <StatusPill variant={v.status === "USED" ? "success" : "danger"}>
                  {v.status === "USED" ? "Dipakai" : "Batal"}
                </StatusPill>
              )}
            </li>
          ))}
        </ul>
      )}

      <MemberVoucherQrModal
        voucher={opened && { ...opened, rewardName: opened.reward.name, brandName }}
        onClose={() => setOpened(null)}
        onCancel={() => {
          setCancelling(opened);
          setOpened(null);
        }}
      />

      <ConfirmDialog
        open={cancelling !== null}
        onClose={() => setCancelling(null)}
        onConfirm={confirmCancel}
        busy={busy}
        danger
        title="Batalkan voucher?"
        description={
          target &&
          `${target.reward.name} (${target.voucherCode}) tidak bisa dipakai lagi. ${target.pointsSpent.toLocaleString("id-ID")} poin kembali ke saldomu.`
        }
        cancelLabel="Simpan voucher"
        confirmLabel="Batalkan voucher"
      />
    </MemberPage>
  );
}
