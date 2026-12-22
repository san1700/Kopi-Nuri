"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  TicketCheck,
  Camera,
  Search,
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
import { CameraScannerModal } from "@/components/camera-scanner-modal";
import { VoucherCardModal } from "@/components/voucher-card-modal";
import { formatTanggalWaktu, getDefaultWibShift } from "@/lib/format";
import { formatPhoneDisplay } from "@/lib/phone";
import { BUNDLE_SLOT_LABELS } from "@/lib/reward-tiers";
import { toast } from "sonner";
import {
  PageHeader,
  StatusPill,
  SegmentedControl,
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

function normalizeScannedVoucherCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, "");
}

function KasirScanVoucherContent() {
  const searchParams = useSearchParams();
  const initialQueryCode = searchParams.get("code");
  const normalizedInitialCode = initialQueryCode
    ? normalizeScannedVoucherCode(initialQueryCode)
    : "";

  const [shift, setShift] = useState<Shift>(getDefaultWibShift);
  const [codeInput, setCodeInput] = useState(normalizedInitialCode);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [voucher, setVoucher] = useState<VoucherDetailData | null>(null);
  const [validating, setValidating] = useState(false);
  const [justApproved, setJustApproved] = useState(false);
  const [cameraModalOpen, setCameraModalOpen] = useState(false);
  const [showReceiptModal, setShowReceiptModal] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const initialQueryHandledRef = useRef(false);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const handleCheckVoucher = useCallback(
    async (codeToCheck?: string) => {
      const normalized = normalizeScannedVoucherCode(codeToCheck ?? codeInput);
      if (!normalized) {
        toast.error("Masukkan kode voucher atau scan QR voucher");
        inputRef.current?.focus();
        return;
      }

      if (normalized.startsWith("MBR-")) {
        const msg =
          "Kode yang dipindai adalah kode Member (MBR-...), bukan kode Voucher (VCR-...). Gunakan menu Kasir transaksi atau Tukar reward.";
        setSearchError(msg);
        setVoucher(null);
        setJustApproved(false);
        toast.error(msg);
        inputRef.current?.focus();
        return;
      }

      setSearching(true);
      setSearchError(null);
      setJustApproved(false);

      try {
        const res = await getVoucherDetail(normalized);
        if (res.success && res.voucher) {
          setVoucher(res.voucher as VoucherDetailData);
          setCodeInput("");
          toast.success(`Voucher "${res.voucher.voucherCode}" ditemukan`);
        } else {
          const errMsg = res.error || "Voucher tidak ditemukan";
          setSearchError(errMsg);
          setVoucher(null);
          toast.error(errMsg);
          inputRef.current?.focus();
        }
      } catch (err: unknown) {
        const errMsg =
          err instanceof Error ? err.message : "Terjadi kesalahan sistem";
        setSearchError(errMsg);
        setVoucher(null);
        toast.error(errMsg);
      } finally {
        setSearching(false);
      }
    },
    [codeInput]
  );

  useEffect(() => {
    if (initialQueryHandledRef.current || !normalizedInitialCode) return;
    initialQueryHandledRef.current = true;
    const raf = requestAnimationFrame(() => {
      void handleCheckVoucher(normalizedInitialCode);
    });
    return () => cancelAnimationFrame(raf);
  }, [normalizedInitialCode, handleCheckVoucher]);

  function handleCameraScanSuccess(decodedText: string) {
    setCameraModalOpen(false);
    const normalized = normalizeScannedVoucherCode(decodedText);
    setCodeInput(normalized);
    void handleCheckVoucher(normalized);
  }

  function handleReset() {
    setVoucher(null);
    setSearchError(null);
    setJustApproved(false);
    setCodeInput("");
    setTimeout(() => inputRef.current?.focus(), 50);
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
          `ACC Penukaran berhasil! Voucher "${voucher.voucherCode}" (${voucher.reward.name}) ditandai USED.`
        );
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
    }
  }

  const canApprove = Boolean(
    voucher && voucher.status === "UNUSED" && voucher.outletStock.isAvailable
  );

  return (
    <div>
      <PageHeader
        title="Scan Voucher"
        subtitle="Validasi QR Voucher member dan ACC penukaran di outlet"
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

      {/* Panel Scan / Input Kode Voucher */}
      <div
        className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 sm:p-5 max-w-[900px] min-w-0"
        style={{ boxShadow: "var(--sh)" }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="text-[16px] font-bold tracking-[-0.02em] text-[var(--ink)]">
            Pindai atau masukkan kode voucher
          </h2>
          <StatusPill variant="neutral">Scanner 2D siap (VCR-...)</StatusPill>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            ref={inputRef}
            type="text"
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void handleCheckVoucher();
              }
            }}
            disabled={searching}
            placeholder="Scan QR Voucher atau ketik kode (mis. VCR-XXXXXX), lalu tekan Enter"
            className="w-full min-w-0 sm:w-auto sm:flex-1 sm:min-w-[240px] border-2 border-[var(--brand)] bg-[var(--in)] text-[var(--ink)] rounded-[14px] px-3.5 sm:px-4 py-3 text-[14px] sm:text-[15px] font-mono font-semibold focus:outline-none focus:ring-3 focus:ring-[var(--mint)]"
          />
          <button
            type="button"
            onClick={() => void handleCheckVoucher()}
            disabled={searching}
            className="min-h-[44px] flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 bg-[var(--btn)] text-white rounded-[12px] px-4 py-2.5 text-[14px] font-semibold cursor-pointer disabled:opacity-50"
          >
            {searching ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <Search size={16} />
            )}
            Cek voucher
          </button>
          <button
            type="button"
            onClick={() => setCameraModalOpen(true)}
            className="min-h-[44px] flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] rounded-[12px] px-4 py-2.5 text-[14px] font-semibold cursor-pointer hover:bg-[var(--in)]"
            style={{ boxShadow: "var(--sh)" }}
          >
            <Camera size={16} />
            Kamera
          </button>
        </div>

        {searchError && (
          <div className="mt-3.5 px-4 py-3 rounded-[12px] bg-[var(--badbg)] border border-[var(--bad)]/20 text-[var(--bad)] text-[13px] font-semibold flex items-start sm:items-center gap-2">
            <AlertTriangle size={16} className="shrink-0 mt-0.5 sm:mt-0" />
            <span className="min-w-0">{searchError}</span>
          </div>
        )}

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
                className="min-h-[44px] sm:min-h-[36px] flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-[10px] bg-white border border-[var(--brand)]/25 text-[var(--brand)] text-[12.5px] font-bold cursor-pointer"
              >
                <Printer size={14} />
                Struk / Cetak
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="min-h-[44px] sm:min-h-[36px] flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-[10px] bg-[var(--brand)] text-white text-[12.5px] font-bold cursor-pointer"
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
              description="Minta member menunjukkan QR Code Voucher (VCR-...) dari menu Voucher di portal Member, lalu pindai atau ketik kodenya di atas."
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
                      <CheckCircle2 size={13} /> Siap Ditukar (UNUSED)
                    </StatusPill>
                  ) : voucher.status === "CANCELLED" ? (
                    <StatusPill variant="danger">
                      <XCircle size={13} /> Dibatalkan (CANCELLED)
                    </StatusPill>
                  ) : (
                    <StatusPill variant="neutral">
                      <CheckCircle2 size={13} /> Sudah Dipakai (USED)
                    </StatusPill>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleReset}
                  className="min-h-[44px] sm:min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 sm:py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] text-[12.5px] font-semibold cursor-pointer hover:bg-[var(--in)]"
                >
                  <RotateCcw size={13} />
                  Reset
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
                      onClick={() => void handleApproveVoucher()}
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
                      Shift tercatat: <b className="text-[var(--ink)]">{shift}</b>
                    </span>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Tautan jalur cadangan tukar langsung 1 langkah */}
      <div className="mt-4 max-w-[900px] flex flex-wrap items-center justify-between gap-2.5 px-4 py-3 rounded-[14px] bg-[var(--in)] border border-[var(--line)] text-[13px] text-[var(--mut)]">
        <span className="min-w-0">
          Member belum menyiapkan Voucher di portal Member? Gunakan jalur cadangan penukaran langsung di kasir.
        </span>
        <Link
          href="/kasir/tukar"
          className="min-h-[40px] inline-flex items-center gap-1 font-bold text-[var(--brand)] hover:underline shrink-0"
        >
          Tukar reward (1 langkah)
          <ArrowRight size={14} />
        </Link>
      </div>

      {cameraModalOpen && (
        <CameraScannerModal
          hint="Arahkan kamera ke QR Code pada Voucher Member."
          onScan={handleCameraScanSuccess}
          onClose={() => setCameraModalOpen(false)}
        />
      )}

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
        <div className="p-8 text-center text-[var(--mut)]">
          Memuat halaman Scan Voucher...
        </div>
      }
    >
      <KasirScanVoucherContent />
    </Suspense>
  );
}
