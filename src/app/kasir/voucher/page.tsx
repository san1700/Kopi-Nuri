"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  TicketCheck,
  CheckCircle2,
  XCircle,
  Loader2,
  ShieldCheck,
  AlertTriangle,
  PackageCheck,
  RotateCcw,
  Printer,
  ArrowRight,
} from "lucide-react";
import { Shift } from "@prisma/client";
import {
  getVoucherDetail,
  validateAndUseVoucher,
} from "@/app/actions/redemption";
import { getWaitingVouchers } from "@/app/actions/cashier";
import {
  ScanBox,
  ShiftPicker,
  card,
  cardTitle,
  useShift,
} from "@/components/kasir/parts";
import { ConfirmDialog } from "@/components/ui/overlay";
import type { WaitingVoucher } from "@/lib/cashier";
import { VoucherCardModal } from "@/components/voucher-card-modal";
import { formatTanggalWaktu } from "@/lib/format";
import { formatPhoneDisplay } from "@/lib/phone";
import { BUNDLE_SLOT_LABELS } from "@/lib/reward-tiers";
import { ListSkeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import {
  PageHeader,
  StatusPill,
  EmptyState,
} from "@/components/ui/kopi-ui";

interface VoucherOutletStock {
  branchId: string | null;
  availableStock: number | null;
  source: "OUTLET" | "GLOBAL" | "UNLIMITED";
  isAvailable: boolean;
  insufficientReason: string | null;
}

interface VoucherDetailData {
  id: string;
  voucherCode: string;
  pointsSpent: number;
  status: "UNUSED" | "USED" | "CANCELLED";
  shift: Shift | null;
  createdAt: Date | string;
  usedAt: Date | string | null;
  cancelledAt: Date | string | null;
  cancelReason: string | null;
  qrDataUrl: string;
  outletStock: VoucherOutletStock;
  branch?: {
    id: string;
    name: string;
  } | null;
  member: {
    id: string;
    code: string;
    name: string;
    phone: string;
  };
  reward: {
    id: string;
    name: string;
    description: string | null;
    pointsCost: number;
    kind: string;
    stock: number | null;
    category: string | null;
  };
  items?: Array<{
    slot: string;
    reward: {
      id: string;
      name: string;
      category: string | null;
      stock: number | null;
    };
  }>;
  usedBy: {
    id: string;
    name: string;
  } | null;
  cancelledBy?: {
    id: string;
    name: string;
  } | null;
}

const SHIFT_LABEL: Record<Shift, string> = { PAGI: "Pagi", SIANG: "Siang", MALAM: "Malam" };

function normalizeScannedVoucherCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, "");
}

function KasirScanVoucherContent() {
  const searchParams = useSearchParams();
  const initialQueryCode = searchParams.get("code");
  const normalizedInitialCode = initialQueryCode
    ? normalizeScannedVoucherCode(initialQueryCode)
    : "";

  const router = useRouter();
  const [shift, setShift] = useShift();
  const [searchError, setSearchError] = useState<string | null>(null);
  const [voucher, setVoucher] = useState<VoucherDetailData | null>(null);
  const [validating, setValidating] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [justApproved, setJustApproved] = useState(false);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  // Naik = kolom scan dipasang ulang dan fokus lagi, siap untuk alat scan
  const [scanRound, setScanRound] = useState(0);
  const [waiting, setWaiting] = useState<{ total: number; items: WaitingVoucher[] } | null>(null);
  const [waitingFailed, setWaitingFailed] = useState(false);

  const loadWaiting = useCallback(() => {
    getWaitingVouchers()
      .then((res) => {
        setWaiting(res);
        setWaitingFailed(false);
      })
      .catch(() => setWaitingFailed(true));
  }, []);

  useEffect(() => {
    loadWaiting();
  }, [loadWaiting]);

  const handleCheckVoucher = useCallback(
    async (raw: string): Promise<boolean> => {
      const code = normalizeScannedVoucherCode(raw);
      if (code.startsWith("MBR-")) {
        toast.info("Ini kode member. Membuka Kasir transaksi.");
        router.push(`/kasir?member=${encodeURIComponent(code)}`);
        return true;
      }
      setJustApproved(false);
      try {
        const res = await getVoucherDetail(code);
        if (res.success && res.voucher) {
          setSearchError(null);
          setVoucher(res.voucher as VoucherDetailData);
          return true;
        }
        setSearchError(res.error || "Voucher tidak ditemukan");
      } catch {
        setSearchError("Gagal memeriksa voucher. Periksa koneksi, lalu coba lagi.");
      }
      setVoucher(null);
      return false;
    },
    [router]
  );

  const handledCode = useRef<string | null>(null);
  useEffect(() => {
    if (!normalizedInitialCode || handledCode.current === normalizedInitialCode) return;
    handledCode.current = normalizedInitialCode;
    void handleCheckVoucher(normalizedInitialCode);
  }, [normalizedInitialCode, handleCheckVoucher]);

  function handleReset() {
    setVoucher(null);
    setSearchError(null);
    setJustApproved(false);
    setScanRound((n) => n + 1);
  }

  async function handleApproveVoucher() {
    if (!voucher) return;
    if (voucher.status !== "UNUSED") {
      toast.error(
        voucher.status === "USED"
          ? "Voucher ini sudah dipakai sebelumnya dan tidak dapat di-ACC ulang."
          : "Voucher ini sudah dibatalkan."
      );
      return;
    }
    if (!voucher.outletStock.isAvailable) {
      toast.error(
        voucher.outletStock.insufficientReason ||
          "Stok outlet tidak mencukupi untuk ACC penukaran."
      );
      return;
    }

    setValidating(true);
    try {
      const res = await validateAndUseVoucher({
        voucherCode: voucher.voucherCode,
        shift,
      });

      if (res.success && res.voucher) {
        toast.success(
          `Penukaran ${voucher.reward.name} untuk ${voucher.member.name} di-ACC.`
        );
        loadWaiting();
        setJustApproved(true);
        setVoucher((prev) =>
          prev
            ? {
                ...prev,
                status: "USED",
                shift: res.voucher.shift,
                usedAt: res.voucher.usedAt,
                usedBy: res.voucher.usedBy ?? prev.usedBy,
                branch: res.voucher.branch ?? prev.branch,
                outletStock:
                  prev.outletStock.availableStock !== null
                    ? {
                        ...prev.outletStock,
                        availableStock: Math.max(
                          0,
                          prev.outletStock.availableStock - 1
                        ),
                      }
                    : prev.outletStock,
              }
            : null
        );
      }
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal melakukan ACC penukaran"
      );
      // Segarkan detail voucher agar status/stok terbaru terlihat
      void handleCheckVoucher(voucher.voucherCode);
    } finally {
      setValidating(false);
      setConfirmOpen(false);
      // Setelah animasi tutup dialog selesai mengembalikan fokus
      setTimeout(() => setScanRound((n) => n + 1), 300);
    }
  }

  const canApprove = Boolean(
    voucher && voucher.status === "UNUSED" && voucher.outletStock.isAvailable
  );

  return (
    <div>
      <PageHeader
        title="Scan Voucher"
        subtitle="Cek voucher member, lalu ACC penukarannya"
        actions={
          <ShiftPicker value={shift} onChange={setShift} />
        }
      />

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(280px,1fr)]">
      <ScanBox
        key={scanRound}
        title="Scan QR voucher"
        placeholder="Scan QR, atau ketik kode VCR-..."
        cameraHint="Arahkan kamera ke QR voucher member."
        onCode={handleCheckVoucher}
        error={searchError}
        onError={setSearchError}
      >
        {/* Banner sukses setelah ACC */}
        {justApproved && voucher && (
          <div className="mt-4 px-4 py-3 rounded-[14px] bg-[var(--mint)] border border-[var(--brand)]/30 text-[var(--brand)] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-2.5 text-[13.5px] font-semibold min-w-0 flex-1 basis-[220px]">
              <CheckCircle2 size={18} className="shrink-0 mt-0.5 sm:mt-0" />
              <span className="min-w-0">
                Penukaran voucher <b>{voucher.voucherCode}</b> ({voucher.reward.name}) telah di-ACC untuk{" "}
                <b>{voucher.member.name}</b>.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setShowReceiptModal(true)}
                className="min-h-[44px] sm:min-h-[36px] flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-[10px] bg-[var(--card)] border border-[var(--brand)]/25 text-[var(--brand)] text-[12.5px] font-bold cursor-pointer"
              >
                <Printer size={14} />
                Struk / Cetak
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="min-h-[44px] sm:min-h-[36px] flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-[10px] bg-[var(--btn)] text-white text-[12.5px] font-bold cursor-pointer"
              >
                <RotateCcw size={14} />
                Scan berikutnya
              </button>
            </div>
          </div>
        )}

        {/* Detail Voucher */}
        {!voucher ? (
          <div className="mt-6 pt-5 border-t border-[var(--line)]">
            <EmptyState
              icon={<TicketCheck size={24} />}
              title="Belum ada voucher dipindai"
              description="Minta member membuka menu Voucher di portal Member, lalu scan QR-nya."
            />
          </div>
        ) : (
          <div className="mt-6 pt-5 border-t border-[var(--line)] flex flex-col sm:flex-row gap-4 sm:gap-5 items-start">
            <div className="bg-white p-2.5 rounded-[16px] border border-[var(--line)] shrink-0 mx-auto sm:mx-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={voucher.qrDataUrl}
                alt={`QR ${voucher.voucherCode}`}
                className="w-32 h-32 block"
              />
            </div>

            <div className="flex-1 space-y-3 min-w-0 w-full">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="font-mono text-[18px] sm:text-[20px] font-extrabold text-[var(--ink)] tracking-wide break-all">
                    {voucher.voucherCode}
                  </span>
                  {voucher.status === "UNUSED" ? (
                    <StatusPill variant="success">
                      <CheckCircle2 size={13} /> Siap ditukar
                    </StatusPill>
                  ) : voucher.status === "CANCELLED" ? (
                    <StatusPill variant="danger">
                      <XCircle size={13} /> Dibatalkan
                    </StatusPill>
                  ) : (
                    <StatusPill variant="neutral">
                      <CheckCircle2 size={13} /> Sudah dipakai
                    </StatusPill>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleReset}
                  className="min-h-[44px] sm:min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 sm:py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] text-[12.5px] font-semibold cursor-pointer hover:bg-[var(--in)]"
                >
                  <RotateCcw size={13} />
                  Tutup
                </button>
              </div>

              <div>
                <div className="text-[18px] font-bold text-[var(--brand)] leading-snug">
                  {voucher.reward.name}
                </div>
                <div className="text-[13px] font-semibold text-[var(--mut)] mt-0.5">
                  {voucher.pointsSpent.toLocaleString("id-ID")} poin ·{" "}
                  {voucher.reward.kind === "MERCH"
                    ? "Merchandise"
                    : voucher.reward.kind === "BUNDLE"
                    ? "Paket 1000 Poin"
                    : "Produk Satuan"}
                </div>
              </div>

              {voucher.items && voucher.items.length > 0 && (
                <div className="bg-[var(--in)] border border-[var(--line)] rounded-[12px] p-3 text-[13px] space-y-1">
                  <div className="font-bold text-[var(--ink)]">
                    Rincian pilihan paket:
                  </div>
                  <ul className="space-y-0.5 text-[var(--mut)]">
                    {voucher.items.map((it, idx) => (
                      <li key={idx}>
                        • {BUNDLE_SLOT_LABELS[it.slot] ?? it.slot}:{" "}
                        <b className="text-[var(--ink)]">{it.reward.name}</b>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-3 text-[13px] text-[var(--mut)] bg-[var(--in)] border border-[var(--line)] rounded-[12px] p-3">
                <div className="min-w-0 break-words">
                  <span className="block text-[11px] uppercase tracking-wider font-semibold">
                    Member
                  </span>
                  <b className="text-[var(--ink)]">{voucher.member.name}</b>
                  <div className="text-[12px] font-mono break-all">
                    {voucher.member.code} · {formatPhoneDisplay(voucher.member.phone)}
                  </div>
                </div>
                <div className="min-w-0 break-words">
                  <span className="block text-[11px] uppercase tracking-wider font-semibold">
                    Riwayat Voucher
                  </span>
                  <div>Dibuat: {formatTanggalWaktu(voucher.createdAt)}</div>
                  {voucher.usedAt && (
                    <div className="text-[var(--ink)] font-semibold">
                      Dipakai: {formatTanggalWaktu(voucher.usedAt)}
                      {voucher.usedBy ? ` oleh ${voucher.usedBy.name}` : ""}
                      {voucher.branch ? ` di ${voucher.branch.name}` : ""}
                    </div>
                  )}
                  {voucher.cancelledAt && (
                    <div className="text-[var(--bad)] font-semibold">
                      Dibatalkan: {formatTanggalWaktu(voucher.cancelledAt)}
                      {voucher.cancelReason ? ` — ${voucher.cancelReason}` : ""}
                    </div>
                  )}
                </div>
              </div>

              {/* Status Stok Outlet (Merchandise / Produk Terbatas) */}
              {voucher.status === "UNUSED" && (
                <>
                  {!voucher.outletStock.isAvailable ? (
                    <div className="px-4 py-3 rounded-[12px] bg-[var(--badbg)] border border-[var(--bad)]/25 text-[var(--bad)] text-[13px] font-semibold flex items-start gap-2.5">
                      <AlertTriangle size={17} className="shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <div>
                          {voucher.outletStock.insufficientReason ||
                            "Stok outlet tidak mencukupi untuk voucher ini."}
                        </div>
                        <div className="text-[12px] font-normal mt-0.5">
                          ACC Penukaran ditahan sampai stok outlet tersedia atau member memilih outlet lain.
                        </div>
                      </div>
                    </div>
                  ) : voucher.reward.kind === "MERCH" ? (
                    <div className="px-4 py-3 rounded-[12px] bg-[var(--mint)] border border-[var(--brand)]/25 text-[var(--brand)] text-[13px] font-semibold flex items-center gap-2.5">
                      <PackageCheck size={17} className="shrink-0" />
                      <span>
                        Stok merchandise di outlet ini tersedia:{" "}
                        <b>{voucher.outletStock.availableStock} unit</b> (akan berkurang 1 setelah ACC).
                      </span>
                    </div>
                  ) : voucher.outletStock.availableStock !== null ? (
                    <div className="px-4 py-2.5 rounded-[12px] bg-[var(--in)] border border-[var(--line)] text-[var(--ink)] text-[13px] font-semibold flex items-center gap-2">
                      <PackageCheck size={16} className="text-[var(--brand)] shrink-0" />
                      <span>
                        Sisa stok produk: <b>{voucher.outletStock.availableStock} unit</b>
                      </span>
                    </div>
                  ) : null}

                  <div className="pt-1 flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setConfirmOpen(true)}
                      disabled={validating || !canApprove}
                      className="min-h-[44px] w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-[var(--btn)] text-white rounded-[12px] px-5 py-3 text-[14px] font-bold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed hover:opacity-95"
                    >
                      {validating ? (
                        <Loader2 size={17} className="animate-spin" />
                      ) : (
                        <ShieldCheck size={17} />
                      )}
                      ACC Penukaran
                    </button>
                    <span className="text-[12px] text-[var(--mut)]">
                      Dicatat di shift <b className="text-[var(--ink)]">{SHIFT_LABEL[shift]}</b>
                    </span>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </ScanBox>

      <section className={card}>
        <div className="flex items-center justify-between gap-2">
          <h2 className={cardTitle}>Voucher menunggu</h2>
          {waiting && waiting.total > 0 && (
            <StatusPill variant="warn">{waiting.total.toLocaleString("id-ID")}</StatusPill>
          )}
        </div>
        {waitingFailed && !waiting ? (
          <p className="mt-3 text-[13px] text-[var(--mut)]">
            Gagal memuat daftar.{" "}
            <button
              type="button"
              onClick={loadWaiting}
              className="font-semibold text-[var(--brand)] underline cursor-pointer"
            >
              Coba lagi
            </button>
          </p>
        ) : !waiting ? (
          <ListSkeleton />
        ) : waiting.items.length === 0 ? (
          <p className="mt-3 text-[13px] text-[var(--mut)]">
            Tidak ada voucher member outlet ini yang menunggu.
          </p>
        ) : (
          <>
            <ul className="mt-2 divide-y divide-[var(--line)]">
              {waiting.items.map((v) => (
                <li key={v.voucherCode}>
                  <button
                    type="button"
                    onClick={() => void handleCheckVoucher(v.voucherCode)}
                    className="-mx-2 flex w-[calc(100%+16px)] min-h-[52px] items-center gap-3 rounded-[12px] px-2 py-2 text-left cursor-pointer hover:bg-[var(--in)]"
                  >
                    <TicketCheck size={18} className="shrink-0 text-[var(--brand)]" />
                    <span className="min-w-0 flex-1">
                      <b className="block truncate text-[13.5px]">{v.rewardName}</b>
                      <span className="block truncate text-[12px] text-[var(--mut)]">
                        {v.memberName} · {v.voucherCode}
                      </span>
                    </span>
                    <ArrowRight size={15} className="shrink-0 text-[var(--mut)]" />
                  </button>
                </li>
              ))}
            </ul>
            {waiting.total > waiting.items.length && (
              <p className="mt-2 text-[12px] text-[var(--mut)]">
                {waiting.items.length} terbaru dari {waiting.total.toLocaleString("id-ID")}. Yang
                lain bisa dibuka dengan scan.
              </p>
            )}
          </>
        )}
      </section>
      </div>

      {/* Tautan jalur cadangan tukar langsung 1 langkah */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 px-4 py-3 rounded-[14px] bg-[var(--in)] border border-[var(--line)] text-[13px] text-[var(--mut)]">
        <span className="min-w-0">
          Member belum membuat voucher? Tukarkan langsung di sini.
        </span>
        <Link
          href="/kasir/tukar"
          className="min-h-[40px] inline-flex items-center gap-1 font-bold text-[var(--brand)] hover:underline shrink-0"
        >
          Tukar reward
          <ArrowRight size={14} />
        </Link>
      </div>

      <ConfirmDialog
        open={confirmOpen && Boolean(voucher)}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => void handleApproveVoucher()}
        busy={validating}
        title="ACC penukaran ini?"
        description={
          voucher && (
            <>
              Serahkan <b className="text-[var(--ink)]">{voucher.reward.name}</b> kepada{" "}
              <b className="text-[var(--ink)]">{voucher.member.name}</b>. Voucher tidak bisa dipakai
              lagi setelah di-ACC.
            </>
          )
        }
        confirmLabel="Ya, ACC penukaran"
      />

      {showReceiptModal && voucher && (
        <VoucherCardModal
          voucher={{
            voucherCode: voucher.voucherCode,
            rewardName: voucher.reward.name,
            pointsSpent: voucher.pointsSpent,
            status: voucher.status,
            items: voucher.items?.map((it) => ({
              slot: it.slot,
              name: it.reward.name,
            })),
            memberName: voucher.member.name,
            memberCode: voucher.member.code,
            createdAt: voucher.createdAt,
            usedAt: voucher.usedAt,
            qrDataUrl: voucher.qrDataUrl,
          }}
          onClose={() => setShowReceiptModal(false)}
        />
      )}
    </div>
  );
}

export default function KasirVoucherPage() {
  return (
    <Suspense
      fallback={
        <ListSkeleton />
      }
    >
      <KasirScanVoucherContent />
    </Suspense>
  );
}
