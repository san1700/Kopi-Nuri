import { AlertCircle, AlertTriangle, CheckCircle2 } from "lucide-react";
import type { LaporanRepeatVisitData } from "@/app/actions/laporan";
import { notchCardClass, notchHeaderClass } from "@/components/ui/data-tools";
import { StatusPill } from "@/components/ui/kopi-ui";
import type { RepeatVisitAlertStatus } from "@/lib/outlet-metrics";

const STATUS: Record<
  RepeatVisitAlertStatus,
  {
    icon: typeof AlertCircle;
    pill: "danger" | "warn" | "success";
    label: string;
    /** Pakai ! karena .notch-corner punya warna sendiri. */
    tint: string;
    bar: string;
  }
> = {
  RED: {
    icon: AlertTriangle,
    pill: "danger",
    label: "Merah (0–2)",
    tint: "bg-[var(--badbg)]! text-[var(--bad)]!",
    bar: "bg-[var(--bad)]",
  },
  YELLOW: {
    icon: AlertCircle,
    pill: "warn",
    label: "Kuning (3–4)",
    tint: "bg-[var(--warnbg)]! text-[var(--warn)]!",
    bar: "bg-[var(--warn)]",
  },
  GREEN: {
    icon: CheckCircle2,
    pill: "success",
    label: "Hijau (≥ 5)",
    tint: "bg-[var(--mint)]! text-[var(--brand)]!",
    bar: "bg-[var(--brand)]",
  },
};

const shortDate = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
/** Lebih dari ini kotak hariannya terlalu sempit. */
const MAX_DAYS = 14;

/** Target kunjungan ulang satu outlet, untuk GM. SM memakai tombol target melayang. */
export function RepeatVisitCard({
  report,
  className,
}: {
  /** `null` selama dimuat. */
  report: LaporanRepeatVisitData | null;
  className: string;
}) {
  if (!report) {
    return (
      <div
        aria-hidden="true"
        className={`${notchCardClass} min-h-[232px] animate-pulse motion-reduce:animate-none ${className}`}
      />
    );
  }

  const { today, periodDays, greenDaysCount, branchName } = report;
  const status = STATUS[today.status];
  const Icon = status.icon;
  const remaining = today.target - today.count;
  const days = periodDays.slice(-MAX_DAYS);

  return (
    <section
      aria-label={`Kunjungan ulang ${branchName}`}
      className={`${notchCardClass} notch-card-stat flex flex-col justify-between gap-5 ${className}`}
    >
      <span aria-hidden="true" className={`notch-corner ${status.tint}`}>
        <Icon size={18} />
      </span>
      <div>
        <div className={`flex flex-wrap items-center gap-x-2.5 gap-y-1 ${notchHeaderClass}`}>
          <h2 className="text-[13.5px] text-[var(--mut)]">Kunjungan ulang hari ini</h2>
          <StatusPill variant={status.pill}>{status.label}</StatusPill>
        </div>
        <p className="mt-2 flex items-baseline gap-2 tabular-nums">
          <strong className="text-[34px] font-bold leading-none tracking-[-0.03em]">
            {today.count}
          </strong>
          <span className="text-[13.5px] text-[var(--mut)]">dari target {today.target} member</span>
        </p>
        <div aria-hidden="true" className="mt-3 h-2.5 overflow-hidden rounded-full bg-[var(--in)]">
          <div
            className={`h-full rounded-full ${status.bar}`}
            style={{ width: `${Math.min(100, (today.count / today.target) * 100)}%` }}
          />
        </div>
        <p className="mt-2.5 text-[13px] text-[var(--mut)] text-pretty">
          {remaining > 0
            ? `Kurang ${remaining} member lagi. Dorong staf mengajak pelanggan lama mampir kembali.`
            : "Target hari ini tercapai."}
        </p>
      </div>
      {days.length > 0 && (
        <div>
          <div className="mb-2 flex items-baseline justify-between gap-3 text-[12.5px] text-[var(--mut)]">
            <h3>{periodDays.length > MAX_DAYS ? `${MAX_DAYS} hari terakhir` : "Per hari"}</h3>
            <span className="tabular-nums">
              Hari Hijau{" "}
              <b className="text-[var(--ink)]">
                {greenDaysCount} dari {periodDays.length}
              </b>
            </span>
          </div>
          <ol className="grid auto-cols-fr grid-flow-col gap-1 sm:gap-1.5">
            {days.map((day) => {
              const date = shortDate.format(new Date(day.date));
              const [dayOfMonth, month] = date.split(" ");
              return (
                <li
                  key={day.date}
                  title={`${date}: ${day.count} member kembali (${day.label})`}
                  className="min-w-0 text-center tabular-nums"
                >
                  <span
                    className={`grid h-9 place-items-center rounded-[10px] text-[13px] font-bold ${STATUS[day.status].tint}`}
                  >
                    {day.count}
                  </span>
                  <span className="mt-1 block truncate text-[11.5px] text-[var(--mut)]">
                    {dayOfMonth}
                    {days.length <= 7 && <span className="lg:max-xl:hidden"> {month}</span>}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </section>
  );
}
