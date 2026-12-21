"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { formatRupiah } from "@/lib/format";
import { voidTransaction } from "@/app/actions/transaction";
import { toast } from "sonner";
import type { LaporanRepeatVisitData } from "@/app/actions/laporan";
import type { RepeatVisitAlertStatus } from "@/lib/outlet-metrics";
import {
  FileSpreadsheet,
  Download,
  Search,
  Ban,
  Loader2,
  X,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";
import {
  PageHeader,
  DataTable,
  StatusPill,
  EmptyState,
  FormField,
  FilterChips,
} from "@/components/ui/kopi-ui";

interface LaporanProps {
  data: {
    role: "GM" | "SM" | "CASHIER";
    brands: Array<{ id: string; name: string; isActive: boolean }>;
    outlets: Array<{ id: string; name: string; brandId: string; isActive: boolean }>;
    filters: {
      from: string;
      to: string;
      shift: string;
      brandId: string;
      branchId: string;
    };
    shiftSummary: Record<
      "PAGI" | "SIANG" | "MALAM",
      { count: number; omzet: number; points: number }
    >;
    transactions: Array<{
      id: string;
      shift: "PAGI" | "SIANG" | "MALAM";
      amount: number;
      pointsEarned: number;
      isVoided: boolean;
      voidedAt: string | Date | null;
      voidReason: string | null;
      voidedBy?: { name: string } | null;
      createdAt: string | Date;
      member: { code: string; name: string };
      cashier: { name: string };
    }>;
    ledgerEntries: Array<{
      id: string;
      type: "EARN" | "REDEEM" | "BONUS" | "ADJUST";
      points: number;
      note: string | null;
      createdAt: string | Date;
      member: { code: string; name: string };
      transaction: { shift: string } | null;
      createdBy: { name: string } | null;
    }>;
    redemptions?: Array<{
      id: string;
      voucherCode: string;
      pointsSpent: number;
      status: "UNUSED" | "USED" | "CANCELLED";
      shift: "PAGI" | "SIANG" | "MALAM" | null;
      createdAt: string | Date;
      cancelReason: string | null;
      member: { code: string; name: string };
      reward: { id: string; name: string; kind: string; category: string | null };
      items: Array<{
        slot: string;
        reward: { id: string; name: string; category: string | null };
      }>;
    }>;
    redemptionShiftSummary?: Record<
      "PAGI" | "SIANG" | "MALAM" | "UNSPECIFIED",
      { count: number; pointsSpent: number }
    >;
    redemptionByItem?: Array<{
      rewardId: string;
      name: string;
      category: string | null;
      singleCount: number;
      bundleCount: number;
      totalCount: number;
      byShift: Record<"PAGI" | "SIANG" | "MALAM", number>;
    }>;
    repeatVisitReport?: LaporanRepeatVisitData | null;
  };
}

const ALERT_THEME: Record<
  RepeatVisitAlertStatus,
  {
    pillVariant: "danger" | "warn" | "success";
    badgeLabel: string;
    borderClass: string;
    softBgClass: string;
    accentTextClass: string;
    barClass: string;
    dotClass: string;
    headline: string;
  }
> = {
  RED: {
    pillVariant: "danger",
    badgeLabel: "Merah (0–2)",
    borderClass: "border-[var(--bad)]/40",
    softBgClass: "bg-[var(--badbg)]",
    accentTextClass: "text-[var(--bad)]",
    barClass: "bg-[var(--bad)]",
    dotClass: "bg-[var(--bad)]",
    headline: "Kunjungan ulang hari ini masih di bawah target",
  },
  YELLOW: {
    pillVariant: "warn",
    badgeLabel: "Kuning (3–4)",
    borderClass: "border-[var(--warn)]/40",
    softBgClass: "bg-[var(--warnbg)]",
    accentTextClass: "text-[var(--warn)]",
    barClass: "bg-[var(--warn)]",
    dotClass: "bg-[var(--warn)]",
    headline: "Mendekati target kunjungan ulang harian",
  },
  GREEN: {
    pillVariant: "success",
    badgeLabel: "Hijau (≥ 5)",
    borderClass: "border-[var(--brand)]/40",
    softBgClass: "bg-[var(--mint)]",
    accentTextClass: "text-[var(--brand)]",
    barClass: "bg-[var(--brand)]",
    dotClass: "bg-[var(--brand)]",
    headline: "Target kunjungan ulang harian tercapai",
  },
};

function formatShortDateId(yyyyMmDd: string): string {
  const [y, m, d] = yyyyMmDd.split("-").map(Number);
  if (!y || !m || !d) return yyyyMmDd;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    timeZone: "UTC",
  });
}

function RepeatVisitAlertBanner({ report }: { report: LaporanRepeatVisitData }) {
  const { today, periodDays, greenDaysCount, branchName } = report;
  const theme = ALERT_THEME[today.status];
  const progressPct = Math.min(100, Math.round((today.count / today.target) * 100));
  const remaining = Math.max(0, today.target - today.count);
  const recentPeriodDays = periodDays.slice(-14);

  const guidance =
    today.status === "GREEN"
      ? `Selamat! Sudah ada ${today.count} member yang kembali bertransaksi hari ini (minimal ${today.target}/hari).`
      : today.status === "YELLOW"
        ? `Butuh ${remaining} member kembali lagi hari ini agar status outlet menjadi Hijau.`
        : `Baru ${today.count} dari ${today.target} target member kembali hari ini. Dorong staf untuk mengajak pelanggan lama mampir kembali.`;

  const StatusIcon =
    today.status === "GREEN"
      ? CheckCircle2
      : today.status === "YELLOW"
        ? AlertCircle
        : AlertTriangle;

  return (
    <section
      aria-label="Peringatan Kunjungan Ulang Member"
      className={`bg-[var(--card)] border ${theme.borderClass} rounded-[20px] p-4 sm:px-5 sm:py-4 mt-4 min-w-0`}
      style={{ boxShadow: "var(--sh)" }}
    >
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div
            className={`w-11 h-11 rounded-[14px] ${theme.softBgClass} ${theme.accentTextClass} grid place-items-center shrink-0`}
          >
            <StatusIcon size={22} />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[12px] font-semibold uppercase tracking-wide text-[var(--mut)]">
                Target Kunjungan Ulang Harian • {branchName}
              </span>
              <StatusPill variant={theme.pillVariant}>
                <span className={`w-2 h-2 rounded-full ${theme.dotClass}`} />
                {theme.badgeLabel}
              </StatusPill>
            </div>
            <h2 className="text-[16.5px] font-bold tracking-[-0.015em] text-[var(--ink)]">
              {theme.headline}
            </h2>
            <p className="text-[13px] text-[var(--mut)] leading-relaxed">{guidance}</p>
          </div>
        </div>

        <div className="w-full lg:w-auto lg:min-w-[260px] rounded-[14px] bg-[var(--in)] border border-[var(--line)] px-4 py-3 shrink-0">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-[12px] font-medium text-[var(--mut)]">
              Hari ini ({formatShortDateId(today.date)})
            </span>
            <span className="text-[11.5px] text-[var(--mut)]">Target {today.target}/hari</span>
          </div>
          <div className="flex items-baseline gap-1.5 mt-1">
            <span className={`text-[28px] font-bold leading-none tabular-nums ${theme.accentTextClass}`}>
              {today.count}
            </span>
            <span className="text-[13.5px] font-semibold text-[var(--mut)] tabular-nums">
              / {today.target} member kembali
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-[var(--card)] border border-[var(--line)] overflow-hidden mt-2.5">
            <div
              className={`h-full rounded-full transition-all ${theme.barClass}`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>

      {recentPeriodDays.length > 0 && (
        <div className="mt-4 pt-3.5 border-t border-[var(--line)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[12px] font-medium text-[var(--mut)] mr-1">
              Status harian periode:
            </span>
            {recentPeriodDays.map((day) => {
              const dayTheme = ALERT_THEME[day.status];
              return (
                <span
                  key={day.date}
                  title={`${day.date}: ${day.count} member kembali (${day.label})`}
                  className={`inline-flex items-center gap-1.5 text-[11.5px] font-semibold px-2.5 py-1 rounded-full border ${dayTheme.borderClass} ${dayTheme.softBgClass} ${dayTheme.accentTextClass} tabular-nums`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${dayTheme.dotClass}`} />
                  {formatShortDateId(day.date)}: {day.count}
                </span>
              );
            })}
          </div>
          <div className="text-[12px] text-[var(--mut)] shrink-0 tabular-nums">
            Hari Hijau periode ini:{" "}
            <b className="text-[var(--ink)]">
              {greenDaysCount} / {periodDays.length} hari
            </b>
          </div>
        </div>
      )}
    </section>
  );
}

export function LaporanClient({ data }: LaporanProps) {
  const router = useRouter();
  const [from, setFrom] = useState(data.filters.from);
  const [to, setTo] = useState(data.filters.to);
  const [shift, setShift] = useState(data.filters.shift);
  const [brandId, setBrandId] = useState(data.filters.brandId || "ALL");
  const [branchId, setBranchId] = useState(data.filters.branchId || "ALL");
  const [tab, setTab] = useState<"transactions" | "ledger" | "redemptions">("transactions");
  const [voidTarget, setVoidTarget] = useState<{
    id: string;
    memberName: string;
    amount: number;
    pointsEarned: number;
  } | null>(null);
  const [voidReason, setVoidReason] = useState("");
  const [isPendingVoid, startVoidTransition] = useTransition();

  const isGM = data.role === "GM";

  function handleVoidSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!voidTarget) return;
    if (voidReason.trim().length < 3) {
      toast.error("Alasan pembatalan wajib diisi (minimal 3 karakter)");
      return;
    }

    startVoidTransition(async () => {
      try {
        await voidTransaction({
          transactionId: voidTarget.id,
          reason: voidReason.trim(),
        });
        toast.success("Transaksi berhasil dibatalkan (void), omzet & poin telah dikembalikan");
        setVoidTarget(null);
        setVoidReason("");
        router.refresh();
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : "Gagal membatalkan transaksi");
      }
    });
  }
  const visibleOutlets =
    brandId !== "ALL"
      ? data.outlets.filter((o) => o.brandId === brandId)
      : data.outlets;

  function applyFilter(e: React.FormEvent) {
    e.preventDefault();
    const params = new URLSearchParams({ from, to, shift });
    if (isGM) {
      if (brandId !== "ALL") params.set("brandId", brandId);
      if (branchId !== "ALL") params.set("branchId", branchId);
    }
    router.push(`/admin/laporan?${params.toString()}`);
  }

  function exportCsv(type: "transactions" | "ledger") {
    const params = new URLSearchParams({ type, from, to, shift });
    if (isGM) {
      if (brandId !== "ALL") params.set("brandId", brandId);
      if (branchId !== "ALL") params.set("branchId", branchId);
    }
    const link = document.createElement("a");
    link.href = `/api/admin/export?${params.toString()}`;
    link.download = "";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  function shiftPill(s: string) {
    if (s === "SIANG") return <StatusPill variant="warn">Siang</StatusPill>;
    if (s === "PAGI") return <StatusPill variant="success">Pagi</StatusPill>;
    return <StatusPill variant="neutral">Malam</StatusPill>;
  }

  return (
    <div>
      <PageHeader
        title="Laporan & export"
        subtitle="Rekap shift, void transaksi & export CSV"
        actions={
          <>
            <button
              type="button"
              onClick={() => exportCsv("transactions")}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-[var(--btn)] text-white rounded-[12px] px-4 py-2.5 min-h-[40px] text-[13.5px] sm:text-[14px] font-semibold cursor-pointer hover:opacity-95"
            >
              <Download size={16} />
              Export transaksi (CSV)
            </button>
            <button
              type="button"
              onClick={() => exportCsv("ledger")}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-[var(--side)] text-white rounded-[12px] px-4 py-2.5 min-h-[40px] text-[13.5px] sm:text-[14px] font-semibold cursor-pointer hover:opacity-95"
            >
              <Download size={16} />
              Export riwayat poin (CSV)
            </button>
          </>
        }
      />

      {/* Filter Bar */}
      <form
        onSubmit={applyFilter}
        className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 sm:px-5 sm:py-4 min-w-0"
        style={{ boxShadow: "var(--sh)" }}
      >
        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-end gap-3">
          <FormField label="Dari tanggal" className="w-full sm:w-auto flex-1 min-w-0 sm:min-w-[155px]">
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="w-full min-w-0 min-h-[42px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
            />
          </FormField>

          <FormField label="Sampai tanggal" className="w-full sm:w-auto flex-1 min-w-0 sm:min-w-[155px]">
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="w-full min-w-0 min-h-[42px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
            />
          </FormField>

          <FormField label="Shift" className="w-full sm:w-auto flex-1 min-w-0 sm:min-w-[155px]">
            <select
              value={shift}
              onChange={(e) => setShift(e.target.value)}
              className="w-full min-w-0 min-h-[42px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
            >
              <option value="ALL">Semua shift</option>
              <option value="PAGI">Pagi (06–14)</option>
              <option value="SIANG">Siang (14–22)</option>
              <option value="MALAM">Malam (22–06)</option>
            </select>
          </FormField>

          {isGM && (
            <>
              <FormField label="Brand" className="w-full sm:w-auto flex-1 min-w-0 sm:min-w-[165px]">
                <select
                  value={brandId}
                  onChange={(e) => {
                    setBrandId(e.target.value);
                    setBranchId("ALL");
                  }}
                  className="w-full min-w-0 min-h-[42px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
                >
                  <option value="ALL">Semua brand</option>
                  {data.brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField label="Outlet" className="w-full sm:w-auto flex-1 min-w-0 sm:min-w-[165px]">
                <select
                  value={branchId}
                  onChange={(e) => setBranchId(e.target.value)}
                  className="w-full min-w-0 min-h-[42px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
                >
                  <option value="ALL">Semua outlet</option>
                  {visibleOutlets.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </FormField>
            </>
          )}

          <button
            type="submit"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-[var(--btn)] text-white rounded-[12px] px-4 py-2.5 min-h-[42px] text-[14px] font-semibold cursor-pointer shrink-0"
          >
            <Search size={16} />
            Terapkan filter
          </button>
        </div>
      </form>

      {data.repeatVisitReport && (
        <RepeatVisitAlertBanner report={data.repeatVisitReport} />
      )}

      {/* 3 Kartu Ringkasan Per Shift */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 mt-4">
        {(["PAGI", "SIANG", "MALAM"] as const).map((s) => {
          const item = data.shiftSummary[s];
          return (
            <div
              key={s}
              className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 sm:px-5 sm:py-[18px] min-w-0"
              style={{ boxShadow: "var(--sh)" }}
            >
              <div className="flex flex-wrap items-center justify-between gap-1 text-[var(--mut)] text-[13px] font-medium">
                <span>Shift {s.toLowerCase()}</span>
                <span className="text-[11.5px] font-normal">{item.count} transaksi</span>
              </div>
              <div
                className="text-[24px] sm:text-[20px] md:text-[23px] xl:text-[29px] font-bold tracking-[-0.025em] leading-[1.15] mt-2 mb-1 text-[var(--ink)] tabular-nums truncate"
                title={formatRupiah(item.omzet)}
              >
                {formatRupiah(item.omzet)}
              </div>
              <div className="text-[11.5px] font-normal text-[var(--mut)]">
                Poin diberikan: <span className="font-semibold text-[var(--ink)]">{item.points} poin</span>
              </div>
            </div>
          );
        })}
      </section>

      {/* Tab Transaksi / Riwayat Poin */}
      <div
        className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 sm:px-5 sm:py-[18px] mt-4 min-w-0"
        style={{ boxShadow: "var(--sh)" }}
      >
        <div className="mb-3.5">
          <FilterChips
            value={tab}
            onChange={setTab}
            options={[
              { label: `Transaksi (${data.transactions.length})`, value: "transactions" },
              { label: `Riwayat poin (${data.ledgerEntries.length})`, value: "ledger" },
              { label: `Penukaran reward (${data.redemptions?.length ?? 0})`, value: "redemptions" },
            ]}
          />
        </div>

        {tab === "transactions" ? (
          <DataTable
            columns={
              isGM
                ? ["Waktu", "Shift", "Member", "Kasir", "Nominal", "Poin", "Status"]
                : ["Waktu", "Shift", "Member", "Kasir", "Nominal", "Poin", "Status", "Aksi"]
            }
            isEmpty={data.transactions.length === 0}
            empty={
              <EmptyState
                icon={<FileSpreadsheet size={24} />}
                title="Tidak ada transaksi"
                description="Tidak ada transaksi pada rentang tanggal dan shift ini."
              />
            }
          >
            {data.transactions.map((tx) => (
              <tr key={tx.id} className={tx.isVoided ? "opacity-65" : undefined}>
                <td className="px-3.5 py-3 text-[13px] text-[var(--mut)] whitespace-nowrap">
                  {new Date(tx.createdAt).toLocaleString("id-ID", {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </td>
                <td className="px-3.5 py-3">{shiftPill(tx.shift)}</td>
                <td className="px-3.5 py-3 font-medium text-[var(--ink)]">
                  {tx.member.name}{" "}
                  <span className="text-[12px] font-mono text-[var(--mut)]">
                    ({tx.member.code})
                  </span>
                  {tx.isVoided && tx.voidReason && (
                    <div className="text-[11.5px] text-[var(--bad)] mt-0.5">
                      Alasan void: {tx.voidReason}
                    </div>
                  )}
                </td>
                <td className="px-3.5 py-3 text-[13px] text-[var(--mut)]">
                  {tx.cashier.name}
                </td>
                <td
                  className={`px-3.5 py-3 font-semibold whitespace-nowrap ${
                    tx.isVoided ? "line-through text-[var(--mut)]" : "text-[var(--ink)]"
                  }`}
                >
                  {formatRupiah(tx.amount)}
                </td>
                <td
                  className={`px-3.5 py-3 font-bold whitespace-nowrap ${
                    tx.isVoided ? "line-through text-[var(--mut)]" : "text-[var(--brand)]"
                  }`}
                >
                  +{tx.pointsEarned}
                </td>
                <td className="px-3.5 py-3">
                  {tx.isVoided ? (
                    <StatusPill variant="danger">VOID</StatusPill>
                  ) : (
                    <StatusPill variant="success">Aktif</StatusPill>
                  )}
                </td>
                {!isGM && (
                  <td className="px-3.5 py-3">
                    {!tx.isVoided ? (
                      <button
                        type="button"
                        onClick={() => {
                          setVoidTarget({
                            id: tx.id,
                            memberName: tx.member.name,
                            amount: tx.amount,
                            pointsEarned: tx.pointsEarned,
                          });
                          setVoidReason("");
                        }}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-2 rounded-[10px] border border-[var(--bad)]/30 bg-[var(--badbg)] text-[var(--bad)] text-[12px] font-semibold hover:opacity-90 cursor-pointer whitespace-nowrap"
                      >
                        <Ban size={13} />
                        Void
                      </button>
                    ) : (
                      <span className="text-[11.5px] text-[var(--mut)]">Dibatalkan</span>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </DataTable>
        ) : tab === "ledger" ? (
          <DataTable
            columns={["Waktu", "Member", "Tipe", "Catatan", "Poin"]}
            isEmpty={data.ledgerEntries.length === 0}
            empty={
              <EmptyState
                icon={<FileSpreadsheet size={24} />}
                title="Tidak ada riwayat poin"
                description="Tidak ada mutasi poin pada rentang tanggal ini."
              />
            }
          >
            {data.ledgerEntries.map((row) => (
              <tr key={row.id}>
                <td className="px-3.5 py-3 text-[13px] text-[var(--mut)] whitespace-nowrap">
                  {new Date(row.createdAt).toLocaleString("id-ID", {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </td>
                <td className="px-3.5 py-3 font-medium text-[var(--ink)]">
                  {row.member.name}{" "}
                  <span className="text-[12px] font-mono text-[var(--mut)]">
                    ({row.member.code})
                  </span>
                </td>
                <td className="px-3.5 py-3 text-[13px] font-semibold">{row.type}</td>
                <td className="px-3.5 py-3 text-[13px] text-[var(--mut)]">
                  {row.note || "—"}
                </td>
                <td
                  className={`px-3.5 py-3 font-bold whitespace-nowrap ${
                    row.points >= 0 ? "text-[var(--brand)]" : "text-[var(--bad)]"
                  }`}
                >
                  {row.points >= 0 ? "+" : ""}
                  {row.points}
                </td>
              </tr>
            ))}
          </DataTable>
        ) : (
          <div className="space-y-6 min-w-0">
            {/* Ringkasan Penukaran Per Shift */}
            {data.redemptionShiftSummary && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {(["PAGI", "SIANG", "MALAM"] as const).map((s) => {
                  const rs = data.redemptionShiftSummary![s];
                  return (
                    <div
                      key={s}
                      className="rounded-[14px] bg-[var(--in)] border border-[var(--line)] px-4 py-3 min-w-0"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1 text-[12px] font-medium text-[var(--mut)]">
                        <span>Penukaran Shift {s.toLowerCase()}</span>
                        <span className="font-semibold text-[var(--ink)]">{rs.count} voucher</span>
                      </div>
                      <div className="text-[21px] font-bold tracking-[-0.02em] text-[var(--ink)] mt-1 tabular-nums">
                        {rs.pointsSpent.toLocaleString("id-ID")} poin
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Tabel Agregasi Per Item yang Dipilih & Per Shift */}
            <div className="min-w-0">
              <h3 className="text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ink)] mb-2">
                Jumlah Penukaran per Item Dipilih &amp; per Shift (Aktif)
              </h3>
              <DataTable
                columns={["Item Dipilih", "Kategori", "Tunggal", "Dari Paket", "Total", "Pagi / Siang / Malam"]}
                isEmpty={(data.redemptionByItem?.length ?? 0) === 0}
                empty={
                  <EmptyState
                    icon={<FileSpreadsheet size={24} />}
                    title="Belum ada item penukaran"
                    description="Belum ada penukaran reward aktif pada rentang tanggal & shift ini."
                  />
                }
              >
                {(data.redemptionByItem ?? []).map((it) => (
                  <tr key={it.rewardId}>
                    <td className="px-3.5 py-3 font-semibold text-[var(--ink)]">{it.name}</td>
                    <td className="px-3.5 py-3 text-[12.5px] text-[var(--mut)]">{it.category ?? "—"}</td>
                    <td className="px-3.5 py-3 tabular-nums">{it.singleCount}</td>
                    <td className="px-3.5 py-3 tabular-nums">{it.bundleCount}</td>
                    <td className="px-3.5 py-3 font-bold text-[var(--brand)] tabular-nums">
                      {it.totalCount}
                    </td>
                    <td className="px-3.5 py-3 text-[12.5px] text-[var(--mut)] tabular-nums">
                      {it.byShift.PAGI} / {it.byShift.SIANG} / {it.byShift.MALAM}
                    </td>
                  </tr>
                ))}
              </DataTable>
            </div>

            {/* Tabel Detail Penukaran */}
            <div className="min-w-0">
              <h3 className="text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ink)] mb-2">
                Daftar Penukaran &amp; Isi Paket
              </h3>
              <DataTable
                columns={["Waktu", "Shift", "Member", "Reward & Isi Paket", "Poin", "Status"]}
                isEmpty={(data.redemptions?.length ?? 0) === 0}
                empty={
                  <EmptyState
                    icon={<FileSpreadsheet size={24} />}
                    title="Tidak ada data penukaran"
                    description="Belum ada penukaran pada rentang tanggal ini."
                  />
                }
              >
                {(data.redemptions ?? []).map((r) => (
                  <tr key={r.id}>
                    <td className="px-3.5 py-3 text-[13px] text-[var(--mut)] whitespace-nowrap">
                      {new Date(r.createdAt).toLocaleString("id-ID", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </td>
                    <td className="px-3.5 py-3">{r.shift ? shiftPill(r.shift) : "—"}</td>
                    <td className="px-3.5 py-3 font-medium text-[var(--ink)]">
                      {r.member.name}{" "}
                      <span className="text-[12px] font-mono text-[var(--mut)]">
                        ({r.member.code})
                      </span>
                    </td>
                    <td className="px-3.5 py-3 text-[13px]">
                      <b className="text-[var(--ink)]">{r.reward.name}</b>{" "}
                      <span className="font-mono text-[11.5px] text-[var(--mut)]">
                        ({r.voucherCode})
                      </span>
                      {r.items && r.items.length > 0 && (
                        <div className="text-[12px] text-[var(--brand)] mt-0.5">
                          Isi: {r.items.map((it) => it.reward.name).join(" + ")}
                        </div>
                      )}
                      {r.cancelReason && (
                        <div className="text-[11.5px] text-[var(--bad)] mt-0.5">
                          Alasan batal: {r.cancelReason}
                        </div>
                      )}
                    </td>
                    <td className="px-3.5 py-3 font-bold text-[var(--bad)] whitespace-nowrap tabular-nums">
                      -{r.pointsSpent}
                    </td>
                    <td className="px-3.5 py-3">
                      {r.status === "CANCELLED" ? (
                        <StatusPill variant="danger">Dibatalkan</StatusPill>
                      ) : r.status === "USED" ? (
                        <StatusPill variant="success">Selesai</StatusPill>
                      ) : (
                        <StatusPill variant="warn">Belum dipakai</StatusPill>
                      )}
                    </td>
                  </tr>
                ))}
              </DataTable>
            </div>
          </div>
        )}
      </div>

      {voidTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 min-[380px]:p-4 bg-black/60 backdrop-blur-xs">
          <form
            onSubmit={handleVoidSubmit}
            className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] max-w-md w-full p-4 min-[380px]:p-5 space-y-4 max-h-[90dvh] overflow-y-auto"
            style={{ boxShadow: "var(--sh)" }}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[16px] font-bold text-[var(--ink)]">
                Void Transaksi Belanja
              </h3>
              <button
                type="button"
                aria-label="Tutup dialog void"
                onClick={() => setVoidTarget(null)}
                className="w-10 h-10 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-[var(--mut)] hover:text-[var(--ink)] hover:bg-[var(--in)] cursor-pointer shrink-0"
              >
                <X size={18} />
              </button>
            </div>

            <div className="rounded-[12px] bg-[var(--in)] border border-[var(--line)] p-3 text-[13px] space-y-1">
              <div>
                Member: <b>{voidTarget.memberName}</b>
              </div>
              <div>
                Nominal yang dibatalkan: <b>{formatRupiah(voidTarget.amount)}</b>
              </div>
              <div>
                Poin ditarik kembali: <b className="text-[var(--bad)]">-{voidTarget.pointsEarned} poin</b>
              </div>
            </div>

            <FormField
              label="Alasan pembatalan (wajib)"
              hint="Minimal 3 karakter, akan tercatat di Log Audit"
            >
              <textarea
                required
                minLength={3}
                rows={3}
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                placeholder="Contoh: Kasir salah ketik nominal Rp500.000 seharusnya Rp50.000"
                className="w-full border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[13.5px]"
              />
            </FormField>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isPendingVoid}
                onClick={() => setVoidTarget(null)}
                className="w-full sm:w-auto min-h-[42px] px-4 py-2 rounded-[12px] border border-[var(--line)] text-[13.5px] font-semibold text-[var(--ink)] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isPendingVoid}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 py-2 rounded-[12px] bg-[var(--bad)] text-white text-[13.5px] font-semibold cursor-pointer disabled:opacity-50"
              >
                {isPendingVoid && <Loader2 size={15} className="animate-spin" />}
                Konfirmasi Void Transaksi
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
