"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import {
  ScanLine,
  Camera,
  Search,
  RotateCcw,
  Loader2,
  CheckCircle2,
  Save,
  AlertTriangle,
  ArrowRight,
} from "lucide-react";
import { Shift } from "@prisma/client";
import {
  findMemberForCashier,
  submitCashierTransaction,
  CashierMemberProfile,
} from "@/app/actions/transaction";
import { CameraScannerModal } from "@/components/camera-scanner-modal";
import { formatRupiah, getDefaultWibShift } from "@/lib/format";
import { formatPhoneDisplay } from "@/lib/phone";
import { toast } from "sonner";
import {
  PageHeader,
  SegmentedControl,
  StatusPill,
  EmptyState,
  FormField,
} from "@/components/ui/kopi-ui";

const QUICK_AMOUNTS = [10000, 20000, 50000, 100000] as const;

export default function KasirPage() {
  const [shift, setShift] = useState<Shift>(getDefaultWibShift);
  const [scanInput, setScanInput] = useState("");
  const [scanning, setScanning] = useState(false);
  const [cameraModalOpen, setCameraModalOpen] = useState(false);

  const [member, setMember] = useState<CashierMemberProfile | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [detectedVoucherCode, setDetectedVoucherCode] = useState<string | null>(null);

  const [amountStr, setAmountStr] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [lastSuccess, setLastSuccess] = useState<{
    memberName: string;
    memberCode: string;
    amount: number;
    pointsEarned: number;
  } | null>(null);

  const scanInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!member && scanInputRef.current) {
      scanInputRef.current.focus();
    }
  }, [member]);

  const amountNum = parseInt(amountStr.replace(/\D/g, ""), 10) || 0;
  const estimatedPoints = Math.floor(amountNum / 10000) * 5;

  async function handleSearchMember(query: string) {
    const target = query.trim();
    if (!target) return;

    const normalized = target.toUpperCase().replace(/\s+/g, "");
    if (normalized.startsWith("VCR-")) {
      setDetectedVoucherCode(normalized);
      setSearchError(null);
      setMember(null);
      setLastSuccess(null);
      toast.info(
        `Kode Voucher ${normalized} terdeteksi. Gunakan menu Scan Voucher untuk ACC penukaran.`
      );
      return;
    }

    setDetectedVoucherCode(null);
    setScanning(true);
    setSearchError(null);
    setLastSuccess(null);

    try {
      const res = await findMemberForCashier(target);
      if (res.success && res.member) {
        setMember(res.member);
        setScanInput("");
      } else {
        setSearchError(res.error || "Member tidak ditemukan");
        setMember(null);
        toast.error(res.error || "Member tidak ditemukan");
        setTimeout(() => scanInputRef.current?.focus(), 100);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Terjadi kesalahan saat mencari member";
      setSearchError(msg);
      toast.error(msg);
    } finally {
      setScanning(false);
    }
  }

  function handleScanKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      handleSearchMember(scanInput);
    }
  }

  function resetForm() {
    setMember(null);
    setAmountStr("");
    setSearchError(null);
    setScanInput("");
    setTimeout(() => scanInputRef.current?.focus(), 50);
  }

  async function handleTransactionSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!member) return;

    const amount = parseInt(amountStr.replace(/\D/g, ""), 10) || 0;
    if (amount <= 0) {
      toast.error("Masukkan total belanja lebih dari Rp 0");
      return;
    }

    setSubmitting(true);
    const idempotencyKey = `tx-${member.id}-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

    try {
      const res = await submitCashierTransaction({
        memberId: member.id,
        amount,
        shift,
        idempotencyKey,
      });

      setLastSuccess({
        memberName: member.name,
        memberCode: member.code,
        amount,
        pointsEarned: res.pointsEarned,
      });
      toast.success(
        `Transaksi Rp ${amount.toLocaleString("id-ID")} berhasil! +${res.pointsEarned} poin untuk ${member.name}`
      );
      resetForm();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Gagal menyimpan transaksi";
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  function levelVariant(level: string) {
    if (level === "Platinum") return "success" as const;
    if (level === "Gold") return "warn" as const;
    return "neutral" as const;
  }

  return (
    <div>
      <PageHeader
        title="Terminal kasir"
        subtitle="Scan QR & catat transaksi poin"
        actions={
          <SegmentedControl
            value={shift}
            onChange={setShift}
            options={[
              { label: "Pagi", value: "PAGI" },
              { label: "Siang", value: "SIANG" },
              { label: "Malam", value: "MALAM" },
            ]}
          />
        }
      />

      {/* Banner transaksi sukses terakhir */}
      {lastSuccess && (
        <div className="mb-4 bg-[var(--mint)] border border-[var(--brand)]/30 text-[var(--brand)] rounded-[16px] px-4 py-3 flex flex-wrap sm:flex-nowrap items-start sm:items-center justify-between gap-2.5">
          <div className="flex items-start sm:items-center gap-2.5 text-[13.5px] font-semibold min-w-0 flex-1">
            <CheckCircle2 size={18} className="shrink-0 mt-0.5 sm:mt-0" />
            <span className="min-w-0">
              Transaksi {lastSuccess.memberName} ({lastSuccess.memberCode}) sebesar{" "}
              {formatRupiah(lastSuccess.amount)} tercatat: +{lastSuccess.pointsEarned} poin.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setLastSuccess(null)}
            className="min-h-[36px] px-2.5 py-1 rounded-lg text-[12px] font-bold underline cursor-pointer shrink-0 ml-auto"
          >
            Tutup
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[1.3fr_1fr] gap-4">
        {/* Panel Kiri: Scan QR */}
        <div
          className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 sm:px-5 sm:py-[18px] min-w-0"
          style={{ boxShadow: "var(--sh)" }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
            <h2 className="text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ink)]">
              Scan QR member
            </h2>
            <StatusPill variant="neutral">Scanner 2D siap</StatusPill>
          </div>

          <input
            ref={scanInputRef}
            type="text"
            value={scanInput}
            onChange={(e) => setScanInput(e.target.value)}
            onKeyDown={handleScanKeyDown}
            disabled={scanning}
            placeholder="Arahkan scanner atau ketik MBR-000001 / no. HP, lalu tekan Enter"
            className="w-full min-w-0 text-[15px] sm:text-[17px] px-3.5 sm:px-[18px] py-3.5 sm:py-4 border-2 border-[var(--brand)] bg-[var(--in)] text-[var(--ink)] rounded-[16px] focus:outline-none focus:ring-3 focus:ring-[var(--mint)]"
          />

          {detectedVoucherCode && (
            <div className="mt-3 px-3.5 py-2.5 rounded-[12px] bg-[var(--warnbg)] border border-[var(--warn)]/30 text-[var(--ink)] text-[13px] flex flex-wrap items-center justify-between gap-2">
              <span className="min-w-0">
                Kode <b className="font-mono">{detectedVoucherCode}</b> adalah Voucher Member.
              </span>
              <Link
                href={`/kasir/voucher?code=${encodeURIComponent(detectedVoucherCode)}`}
                className="min-h-[40px] inline-flex items-center gap-1 bg-[var(--btn)] text-white rounded-[10px] px-3 py-1.5 text-[12px] font-bold"
              >
                Buka Scan Voucher
                <ArrowRight size={13} />
              </Link>
            </div>
          )}

          {searchError && (
            <div className="mt-3 px-3.5 py-2.5 rounded-[12px] bg-[var(--badbg)] text-[var(--bad)] text-[13px] font-semibold flex items-center gap-2">
              <AlertTriangle size={16} className="shrink-0" />
              <span className="min-w-0">{searchError}</span>
            </div>
          )}

          <div className="flex flex-wrap gap-2 mt-3.5">
            <button
              type="button"
              onClick={() => handleSearchMember(scanInput)}
              disabled={scanning || !scanInput.trim()}
              className="min-h-[44px] flex-1 min-[380px]:flex-initial inline-flex items-center justify-center gap-2 border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px] font-semibold cursor-pointer disabled:opacity-50"
              style={{ boxShadow: "var(--sh)" }}
            >
              {scanning ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}
              Cari manual
            </button>
            <button
              type="button"
              onClick={() => setCameraModalOpen(true)}
              className="min-h-[44px] flex-1 min-[380px]:flex-initial inline-flex items-center justify-center gap-2 bg-[var(--btn)] text-white rounded-[12px] px-3.5 py-2.5 text-[14px] font-semibold cursor-pointer hover:opacity-95"
            >
              <Camera size={16} />
              Scan dengan kamera
            </button>
          </div>
        </div>

        {/* Panel Kanan: Member Terpilih + Input Nominal */}
        <div
          className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 sm:px-5 sm:py-[18px] min-w-0"
          style={{ boxShadow: "var(--sh)" }}
        >
          {!member ? (
            <EmptyState
              icon={<ScanLine size={24} />}
              title="Belum ada member terpilih"
              description="Scan QR pada kartu digital member untuk memulai transaksi."
            />
          ) : (
            <form onSubmit={handleTransactionSubmit} className="space-y-4">
              {/* Info Member */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--line)]">
                <div className="flex items-center gap-3 min-w-0 flex-1 basis-[210px]">
                  <div className="w-10 h-10 rounded-full bg-[var(--olive)] text-[#10331F] grid place-items-center font-bold shrink-0">
                    {member.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <b className="block text-[14px] font-semibold text-[var(--ink)] truncate">{member.name}</b>
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11.5px] font-normal text-[var(--mut)] mt-0.5">
                      <span className="font-mono">{member.code}</span>
                      <span aria-hidden="true">·</span>
                      <span className="whitespace-nowrap">{formatPhoneDisplay(member.phone)}</span>
                      <StatusPill variant={levelVariant(member.levelInfo.level)}>
                        {member.levelInfo.level}
                      </StatusPill>
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0 ml-auto">
                  <span className="text-[29px] font-bold tracking-[-0.025em] text-[var(--brand)] leading-none tabular-nums">
                    {member.balance.toLocaleString("id-ID")}
                  </span>
                  <small className="block text-[11.5px] font-normal text-[var(--mut)]">poin</small>
                </div>
              </div>

              {/* Input Nominal */}
              <FormField
                label="Nominal belanja (Rp)"
                hint="Setiap Rp 10.000 mendapat 5 poin (pembulatan ke bawah)"
              >
                <input
                  type="number"
                  min={0}
                  step={500}
                  autoFocus
                  value={amountStr}
                  onChange={(e) => setAmountStr(e.target.value)}
                  placeholder="50000"
                  className="w-full min-w-0 border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[16px] font-bold focus:outline-none focus:border-[var(--brand)]"
                />
              </FormField>

              {/* Tombol Cepat Nominal */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {QUICK_AMOUNTS.map((amt) => {
                  const active = amountNum === amt;
                  return (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setAmountStr(String(amt))}
                      className={`min-h-[44px] px-2.5 py-2 rounded-[12px] border text-[12.5px] font-semibold tabular-nums transition-colors cursor-pointer ${
                        active
                          ? "bg-[var(--mint)] border-[var(--brand)] text-[var(--brand)]"
                          : "bg-[var(--in)] border-[var(--line)] text-[var(--ink)] hover:border-[var(--brand)]/50"
                      }`}
                    >
                      {formatRupiah(amt)}
                    </button>
                  );
                })}
              </div>

              {/* Pratinjau Poin */}
              <div>
                <p className="text-[12.5px] font-medium text-[var(--mut)]">Poin yang didapat</p>
                <div className="text-[29px] font-bold text-[var(--brand)] tracking-[-0.025em] leading-[1.15] tabular-nums">
                  +{estimatedPoints.toLocaleString("id-ID")} poin
                </div>
              </div>

              <div className="flex flex-wrap sm:flex-nowrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={resetForm}
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] rounded-[12px] px-4 py-2.5 text-[14px] font-semibold cursor-pointer hover:bg-[var(--in)]"
                >
                  <RotateCcw size={16} />
                  Ganti
                </button>
                <button
                  type="submit"
                  disabled={submitting || amountNum <= 0}
                  className="min-h-[44px] flex-1 min-w-[160px] inline-flex items-center justify-center gap-2 bg-[var(--btn)] text-white rounded-[12px] px-4 py-2.5 text-[14px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  {submitting ? <Loader2 size={17} className="animate-spin" /> : <Save size={17} />}
                  Catat transaksi
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {cameraModalOpen && (
        <CameraScannerModal
          onScan={(code) => {
            setCameraModalOpen(false);
            setScanInput(code);
            handleSearchMember(code);
          }}
          onClose={() => setCameraModalOpen(false)}
        />
      )}
    </div>
  );
}
