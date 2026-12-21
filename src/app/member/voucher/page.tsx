"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import {
  getMemberVouchers,
  cancelMemberVoucherAction,
} from "@/app/actions/member-portal";
import { BottomNav } from "@/components/member/bottom-nav";
import {
  MemberVoucherQrModal,
  MemberVoucherQrView,
} from "@/components/member/member-voucher-qr-modal";
import { formatTanggalWaktu } from "@/lib/format";
import { BUNDLE_SLOT_LABELS } from "@/lib/reward-tiers";
import { toast } from "sonner";
import {
  Loader2,
  Ticket,
  QrCode,
  Copy,
  Check,
  XCircle,
  Plus,
  AlertTriangle,
  Store,
} from "lucide-react";

type VoucherStatus = "UNUSED" | "USED" | "CANCELLED";
type FilterTab = "ALL" | VoucherStatus;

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
  reward: {
    name: string;
    pointCost: number;
    kind: string;
  };
  items: Array<{ slot: string; name: string }>;
}

interface BrandInfo {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  primaryColor: string;
}

const STATUS_BADGE: Record<VoucherStatus, { label: string; cls: string }> = {
  UNUSED: {
    label: "Siap Ditukar",
    cls: "bg-[var(--mint)] text-[var(--brand)] border border-[var(--brand)]/20",
  },
  USED: {
    label: "Sudah Dipakai",
    cls: "bg-[var(--in)] text-[var(--mut)] border border-[var(--line)]",
  },
  CANCELLED: {
    label: "Dibatalkan",
    cls: "bg-[var(--badbg)] text-[var(--bad)] border border-[var(--bad)]/15",
  },
};

export default function MemberVoucherPage() {
  const [vouchers, setVouchers] = useState<VoucherRow[]>([]);
  const [balance, setBalance] = useState<number | null>(null);
  const [brand, setBrand] = useState<BrandInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<FilterTab>("ALL");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [qrVoucher, setQrVoucher] = useState<MemberVoucherQrView | null>(null);
  const [confirmCancel, setConfirmCancel] = useState<VoucherRow | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const loadVouchers = useCallback(async () => {
    const res = await getMemberVouchers();
    if (res.success && res.data) {
      setVouchers(res.data as VoucherRow[]);
      setBalance(typeof res.balance === "number" ? res.balance : null);
      setBrand((res.brand as BrandInfo | null) ?? null);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    getMemberVouchers().then((res) => {
      if (!active) return;
      if (res.success && res.data) {
        setVouchers(res.data as VoucherRow[]);
        setBalance(typeof res.balance === "number" ? res.balance : null);
        setBrand((res.brand as BrandInfo | null) ?? null);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const counts = useMemo(() => {
    const c = { ALL: vouchers.length, UNUSED: 0, USED: 0, CANCELLED: 0 };
    for (const v of vouchers) {
      c[v.status]++;
    }
    return c;
  }, [vouchers]);

  const filteredVouchers = useMemo(() => {
    const list =
      filter === "ALL" ? vouchers : vouchers.filter((v) => v.status === filter);
    // Pastikan voucher aktif (UNUSED) selalu berada di bagian atas pada tab Semua
    if (filter !== "ALL") return list;
    return [...list].sort((a, b) => {
      if (a.status === "UNUSED" && b.status !== "UNUSED") return -1;
      if (a.status !== "UNUSED" && b.status === "UNUSED") return 1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [vouchers, filter]);

  function handleCopyCode(v: VoucherRow) {
    navigator.clipboard.writeText(v.voucherCode);
    setCopiedId(v.id);
    toast.success(`Kode voucher ${v.voucherCode} disalin`);
    setTimeout(() => setCopiedId((prev) => (prev === v.id ? null : prev)), 2000);
  }

  async function handleConfirmCancel() {
    if (!confirmCancel || cancellingId) return;
    setCancellingId(confirmCancel.id);
    try {
      const res = await cancelMemberVoucherAction({
        redemptionId: confirmCancel.id,
      });
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      toast.success(
        `Voucher dibatalkan. +${confirmCancel.pointsSpent.toLocaleString("id-ID")} poin dikembalikan!`
      );
      setConfirmCancel(null);
      await loadVouchers();
    } finally {
      setCancellingId(null);
    }
  }

  const tabs: Array<{ value: FilterTab; label: string; count: number }> = [
    { value: "ALL", label: "Semua", count: counts.ALL },
    { value: "UNUSED", label: "Aktif", count: counts.UNUSED },
    { value: "USED", label: "Dipakai", count: counts.USED },
    { value: "CANCELLED", label: "Batal", count: counts.CANCELLED },
  ];

  return (
    <>
      <MemberVoucherQrModal
        voucher={qrVoucher}
        onClose={() => setQrVoucher(null)}
      />

      {/* Modal Konfirmasi Pembatalan Mandiri */}
      {confirmCancel && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4"
          onClick={() => !cancellingId && setConfirmCancel(null)}
        >
          <div
            className="bg-[var(--card)] border border-[var(--line)] rounded-[22px] max-w-sm w-full max-h-[90dvh] overflow-y-auto p-4 min-[360px]:p-5 shadow-2xl space-y-3.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-[12px] bg-[var(--badbg)] text-[var(--bad)] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-[15.5px] font-extrabold text-[var(--ink)]">
                  Batalkan Voucher ini?
                </h2>
                <p className="text-[12.5px] text-[var(--mut)] mt-1 leading-relaxed">
                  Voucher <b>{confirmCancel.reward.name}</b> (
                  <span className="font-mono font-bold">{confirmCancel.voucherCode}</span>)
                  akan dibatalkan dan tidak bisa dipakai di kasir.
                </p>
              </div>
            </div>

            <div className="bg-[var(--mint)] border border-[var(--brand)]/20 rounded-[14px] p-3 text-[12px] text-[var(--brand)] font-semibold">
              +{confirmCancel.pointsSpent.toLocaleString("id-ID")} poin akan langsung
              dikembalikan ke saldo Anda.
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                disabled={!!cancellingId}
                onClick={() => setConfirmCancel(null)}
                className="flex-1 min-h-[44px] py-2.5 rounded-[12px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] text-[13px] font-bold cursor-pointer disabled:opacity-50"
              >
                Kembali
              </button>
              <button
                type="button"
                disabled={!!cancellingId}
                onClick={handleConfirmCancel}
                className="flex-1 min-h-[44px] py-2.5 rounded-[12px] bg-[var(--bad)] text-white text-[13px] font-bold cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
              >
                {cancellingId ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Membatalkan...
                  </>
                ) : (
                  "Ya, Batalkan"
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
                Voucher Saya
              </h1>
              {brand && (
                <p className="text-[11px] font-semibold text-[var(--mut)] truncate">
                  {brand.name}
                  {balance !== null
                    ? ` · Saldo ${balance.toLocaleString("id-ID")} poin`
                    : ""}
                </p>
              )}
            </div>
            <Link
              href="/member/reward"
              className="inline-flex items-center gap-1 min-h-[38px] px-3 py-1.5 rounded-full bg-[var(--btn)] text-white text-[12px] font-bold shadow-xs active:scale-95 transition-transform shrink-0 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Buat Voucher
            </Link>
          </div>

          {/* Filter Chips */}
          <div className="flex gap-2 mt-2.5 overflow-x-auto pb-0.5 scrollbar-none">
            {tabs.map((tab) => {
              const active = filter === tab.value;
              return (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => setFilter(tab.value)}
                  className={`flex-shrink-0 min-h-[36px] px-3 py-1.5 rounded-full text-[12px] font-bold transition-all cursor-pointer ${
                    active
                      ? "bg-[var(--btn)] text-white shadow-xs"
                      : "bg-[var(--card)] text-[var(--mut)] border border-[var(--line)] hover:text-[var(--ink)]"
                  }`}
                >
                  {tab.label} ({tab.count})
                </button>
              );
            })}
          </div>
        </header>

        {loading ? (
          <div className="flex-1 flex flex-col items-center justify-center min-h-[50vh] gap-3">
            <Loader2 className="w-7 h-7 animate-spin text-[var(--brand)]" />
            <span className="text-[12.5px] text-[var(--mut)]">
              Memuat daftar voucher...
            </span>
          </div>
        ) : filteredVouchers.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <div className="w-14 h-14 rounded-2xl bg-[var(--in)] flex items-center justify-center mb-3 text-[var(--mut)]">
              <Ticket className="w-7 h-7" />
            </div>
            <p className="text-[14px] font-bold text-[var(--ink)]">
              {filter === "ALL"
                ? "Belum ada voucher"
                : `Tidak ada voucher berstatus ${
                    tabs.find((t) => t.value === filter)?.label.toLowerCase() ?? ""
                  }`}
            </p>
            <p className="text-[12px] text-[var(--mut)] mt-1 max-w-xs">
              Pilih reward di Katalog Reward dan simpan menjadi Voucher untuk ditunjukkan
              ke kasir.
            </p>
            <Link
              href="/member/reward"
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2.5 rounded-[12px] bg-[var(--btn)] text-white text-[13px] font-bold shadow-xs"
            >
              <Plus className="w-4 h-4" />
              Pilih Reward
            </Link>
          </div>
        ) : (
          <div className="px-4 pt-3.5 space-y-3">
            {filteredVouchers.map((v) => {
              const badge = STATUS_BADGE[v.status];
              const isUnused = v.status === "UNUSED";
              const isCopied = copiedId === v.id;

              return (
                <article
                  key={v.id}
                  className={`bg-[var(--card)] border rounded-[20px] p-4 shadow-xs space-y-3 ${
                    isUnused
                      ? "border-[var(--brand)]/35"
                      : "border-[var(--line)] opacity-90"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10.5px] font-bold ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                      <h2 className="text-[15px] font-extrabold text-[var(--ink)] mt-1.5 leading-snug">
                        {v.reward.name}
                      </h2>
                    </div>
                    <span className="text-[13px] font-black text-[var(--brand)] tabular-nums shrink-0">
                      {v.pointsSpent.toLocaleString("id-ID")} poin
                    </span>
                  </div>

                  {v.items.length > 0 && (
                    <div className="bg-[var(--in)] border border-[var(--line)] rounded-[12px] px-3 py-2 text-[11.5px] text-[var(--ink)] space-y-0.5">
                      {v.items.map((it, idx) => (
                        <p key={idx} className="truncate">
                          • {BUNDLE_SLOT_LABELS[it.slot] ?? it.slot}: <b>{it.name}</b>
                        </p>
                      ))}
                    </div>
                  )}

                  {/* Kode Voucher */}
                  <div className="flex items-center justify-between gap-2 bg-[var(--in)] border border-[var(--line)] rounded-[14px] px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-[var(--mut)]">
                        Kode Voucher
                      </span>
                      <span className="font-mono text-[14px] min-[360px]:text-[15.5px] font-black tracking-wider min-[360px]:tracking-widest text-[var(--ink)] select-all block truncate">
                        {v.voucherCode}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopyCode(v)}
                      className="inline-flex items-center gap-1 min-h-[40px] px-3 py-2 rounded-[10px] bg-[var(--card)] border border-[var(--line)] text-[11.5px] font-bold text-[var(--ink)] cursor-pointer shrink-0"
                    >
                      {isCopied ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {isCopied ? "Tersalin" : "Salin"}
                    </button>
                  </div>

                  {/* Info status & waktu */}
                  <div className="text-[11px] text-[var(--mut)] space-y-1">
                    <p>Dibuat: {formatTanggalWaktu(v.createdAt)}</p>
                    {isUnused && (
                      <p className="inline-flex items-center gap-1 text-[var(--brand)] font-semibold">
                        <Store className="w-3.5 h-3.5 shrink-0" />
                        Berlaku di semua outlet aktif {brand?.name || "brand"} (tanpa kedaluwarsa)
                      </p>
                    )}
                    {v.status === "USED" && v.usedAt && (
                      <p>
                        Dipakai pada {formatTanggalWaktu(v.usedAt)} di{" "}
                        <b>{v.branchName}</b>
                      </p>
                    )}
                    {v.status === "CANCELLED" && (
                      <p className="text-[var(--bad)]">
                        Dibatalkan
                        {v.cancelledAt ? ` pada ${formatTanggalWaktu(v.cancelledAt)}` : ""}
                        {v.cancelReason ? ` · ${v.cancelReason}` : ""}
                      </p>
                    )}
                  </div>

                  {/* Tombol Aksi untuk Voucher UNUSED */}
                  {isUnused && (
                    <div className="flex flex-wrap min-[360px]:flex-nowrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          setQrVoucher({
                            voucherCode: v.voucherCode,
                            rewardName: v.reward.name,
                            pointsSpent: v.pointsSpent,
                            qrDataUrl: v.qrDataUrl,
                            items: v.items,
                            brandName: brand?.name,
                          })
                        }
                        className="flex-1 min-w-[140px] min-h-[44px] inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-[12px] bg-[var(--btn)] text-white text-[13px] font-bold shadow-xs active:scale-[0.99] transition-transform cursor-pointer"
                      >
                        <QrCode className="w-4 h-4 shrink-0" />
                        <span>Tunjukkan QR</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmCancel(v)}
                        className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-[12px] border border-[var(--bad)]/25 bg-[var(--badbg)] text-[var(--bad)] text-[12.5px] font-bold cursor-pointer shrink-0"
                      >
                        <XCircle className="w-4 h-4 shrink-0" />
                        <span>Batalkan</span>
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>

      <BottomNav />
    </>
  );
}
