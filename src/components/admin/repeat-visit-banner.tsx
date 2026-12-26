import { AlertCircle, AlertTriangle, CheckCircle2 } from "lucide-react";
import type { LaporanRepeatVisitData } from "@/app/actions/laporan";
import type { RepeatVisitAlertStatus } from "@/lib/outlet-metrics";
import { StatusPill } from "@/components/ui/kopi-ui";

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

/** Status kunjungan ulang satu outlet, untuk GM. SM memakai tombol target melayang. */
export function RepeatVisitAlertBanner({ report }: { report: LaporanRepeatVisitData }) {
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
      className={`bg-[var(--card)] border ${theme.borderClass} rounded-[20px] p-4 sm:px-5 sm:py-4 mb-4 min-w-0`}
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
