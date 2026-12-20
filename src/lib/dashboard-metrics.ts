/**
 * Pure formatting and safe derived-metric helpers for Admin Dashboard visualizations.
 */
import {
  WIB_TIME_ZONE,
  getWibDayBounds,
  toWibDateString,
} from "@/lib/format";

export function formatCompactRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (safe === 0) return "Rp 0";
  const sign = safe < 0 ? "-" : "";
  const abs = Math.abs(safe);

  if (abs >= 1_000_000_000) {
    const val = (abs / 1_000_000_000).toFixed(1).replace(".", ",");
    return `${sign}Rp ${val} M`;
  }
  if (abs >= 1_000_000) {
    const val = (abs / 1_000_000).toFixed(1).replace(".", ",");
    return `${sign}Rp ${val} jt`;
  }
  if (abs >= 1_000) {
    const val = Math.round(abs / 1_000);
    return `${sign}Rp ${val.toLocaleString("id-ID")} rb`;
  }
  return `${sign}Rp ${Math.round(abs).toLocaleString("id-ID")}`;
}

export function formatChartAxisRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (safe === 0) return "0";
  const abs = Math.abs(safe);
  if (abs >= 1_000_000_000) {
    return `${(safe / 1_000_000_000).toFixed(1).replace(".", ",")} M`;
  }
  if (abs >= 1_000_000) {
    return `${(safe / 1_000_000).toFixed(1).replace(".", ",")} jt`;
  }
  if (abs >= 1_000) {
    return `${Math.round(safe / 1_000)} rb`;
  }
  return String(Math.round(safe));
}

export function computeRedemptionRate(pointsRedeemed: number, pointsCirculating: number): number {
  if (!Number.isFinite(pointsRedeemed) || !Number.isFinite(pointsCirculating)) {
    return 0;
  }
  if (pointsCirculating <= 0 || pointsRedeemed <= 0) {
    return 0;
  }
  return Number(((pointsRedeemed / pointsCirculating) * 100).toFixed(1));
}

export function computeMemberWeekDelta(
  thisWeek: number,
  prevWeek: number
): {
  pct: number | null;
  label: string;
  tone: "up" | "down" | "neutral";
} {
  const curr = Number.isFinite(thisWeek) ? Math.max(0, thisWeek) : 0;
  const prev = Number.isFinite(prevWeek) ? Math.max(0, prevWeek) : 0;

  if (prev === 0) {
    if (curr === 0) {
      return { pct: 0, label: "0% vs minggu lalu", tone: "neutral" };
    }
    return {
      pct: null,
      label: `+${curr} baru (minggu lalu 0)`,
      tone: "up",
    };
  }

  const pct = Math.round(((curr - prev) / prev) * 100);
  if (pct > 0) {
    return { pct, label: `+${pct}% vs minggu lalu`, tone: "up" };
  }
  if (pct < 0) {
    return { pct, label: `${pct}% vs minggu lalu`, tone: "down" };
  }
  return { pct: 0, label: "0% vs minggu lalu", tone: "neutral" };
}

export function computeAverage7Days(values: number[]): number {
  if (!values.length) return 0;
  const total = values.reduce((sum, v) => sum + (Number.isFinite(v) ? v : 0), 0);
  return Math.round(total / values.length);
}

export function computeProportions(values: number[]): number[] {
  const safe = values.map((v) => (Number.isFinite(v) && v > 0 ? v : 0));
  const total = safe.reduce((sum, v) => sum + v, 0);
  if (total <= 0) return safe.map(() => 0);
  return safe.map((v) => Number(((v / total) * 100).toFixed(2)));
}

export type DashboardPeriodType = "HARIAN" | "MINGGUAN" | "BULANAN" | "CUSTOM";
export type DashboardChartGranularity = "HOUR" | "DAY" | "MONTH";

export interface DashboardPeriodInput {
  period?: string | null;
  from?: string | null;
  to?: string | null;
  now?: Date;
}

export interface ResolvedDashboardPeriod {
  period: DashboardPeriodType;
  fromStr: string;
  toStr: string;
  startDate: Date;
  endDate: Date;
  label: string;
  dayCount: number;
  granularity: DashboardChartGranularity;
}

export interface PeriodChartBucket {
  bucketKey: string;
  label: string;
  fullDateLabel: string;
  omzet: number;
  transaksi: number;
  poin: number;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Format Date ke kunci kalender YYYY-MM-DD pada zona waktu Asia/Jakarta.
 */
export function toWibDateKey(date: Date): string {
  return toWibDateString(date);
}

function getWibHour(date: Date): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: WIB_TIME_ZONE,
    hour: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const hourPart = parts.find((p) => p.type === "hour")?.value ?? "0";
  const parsed = Number(hourPart);
  return parsed === 24 ? 0 : parsed;
}

function isValidYmd(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function wibDateStartUtc(ymd: string): Date {
  return getWibDayBounds(ymd).start;
}

export function wibDateEndUtc(ymd: string): Date {
  return getWibDayBounds(ymd).end;
}

function shiftWibYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function formatWibShortDate(ymd: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    timeZone: WIB_TIME_ZONE,
  }).format(wibDateStartUtc(ymd));
}

function formatWibShortDateWithYear(ymd: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: WIB_TIME_ZONE,
  }).format(wibDateStartUtc(ymd));
}

function formatWibFullDate(ymd: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: WIB_TIME_ZONE,
  }).format(wibDateStartUtc(ymd));
}

const MAX_DASHBOARD_CUSTOM_DAYS = 731;

/**
 * Resolusi filter periode terpadu (HARIAN | MINGGUAN | BULANAN | CUSTOM)
 * ke rentang Date UTC yang tepat mewakili 00:00:00–23:59:59.999 WIB.
 */
export function resolveDashboardPeriod(
  input?: DashboardPeriodInput
): ResolvedDashboardPeriod {
  const now = input?.now ?? new Date();
  const todayStr = toWibDateKey(now);

  const rawPeriod = input?.period?.trim().toUpperCase();
  const validFrom = input?.from && isValidYmd(input.from) ? input.from : null;
  const validTo = input?.to && isValidYmd(input.to) ? input.to : null;

  let period: DashboardPeriodType = "MINGGUAN";
  if (
    rawPeriod === "HARIAN" ||
    rawPeriod === "MINGGUAN" ||
    rawPeriod === "BULANAN" ||
    rawPeriod === "CUSTOM"
  ) {
    period = rawPeriod;
  } else if (!rawPeriod && (validFrom || validTo)) {
    period = "CUSTOM";
  }

  let fromStr = shiftWibYmd(todayStr, -6);
  let toStr = todayStr;
  let label = "7 hari terakhir";

  if (period === "HARIAN") {
    fromStr = todayStr;
    toStr = todayStr;
    label = "Hari ini";
  } else if (period === "BULANAN") {
    fromStr = `${todayStr.slice(0, 8)}01`;
    toStr = todayStr;
    label = "Bulan ini";
  } else if (period === "CUSTOM") {
    fromStr = validFrom ?? validTo ?? shiftWibYmd(todayStr, -6);
    toStr = validTo ?? validFrom ?? todayStr;
    if (fromStr > toStr) {
      [fromStr, toStr] = [toStr, fromStr];
    }
    const [rawFy, rawFm, rawFd] = fromStr.split("-").map(Number);
    const [rawTy, rawTm, rawTd] = toStr.split("-").map(Number);
    const rawDays =
      Math.round(
        (Date.UTC(rawTy, rawTm - 1, rawTd) - Date.UTC(rawFy, rawFm - 1, rawFd)) /
          MS_PER_DAY
      ) + 1;
    if (rawDays > MAX_DASHBOARD_CUSTOM_DAYS) {
      fromStr = shiftWibYmd(toStr, -(MAX_DASHBOARD_CUSTOM_DAYS - 1));
    }
    label =
      fromStr === toStr
        ? formatWibShortDateWithYear(fromStr)
        : `${formatWibShortDate(fromStr)} – ${formatWibShortDateWithYear(toStr)}`;
  }

  const [fy, fm, fd] = fromStr.split("-").map(Number);
  const [ty, tm, td] = toStr.split("-").map(Number);
  const dayCount =
    Math.round(
      (Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / MS_PER_DAY
    ) + 1;

  const granularity: DashboardChartGranularity =
    dayCount === 1 ? "HOUR" : dayCount <= 62 ? "DAY" : "MONTH";

  return {
    period,
    fromStr,
    toStr,
    startDate: wibDateStartUtc(fromStr),
    endDate: wibDateEndUtc(toStr),
    label,
    dayCount,
    granularity,
  };
}

export function getChartBucketKey(
  date: Date,
  granularity: DashboardChartGranularity
): string {
  if (granularity === "HOUR") {
    return String(getWibHour(date)).padStart(2, "0");
  }
  const ymd = toWibDateKey(date);
  return granularity === "MONTH" ? ymd.slice(0, 7) : ymd;
}

export function buildPeriodChartSkeleton(
  resolved: ResolvedDashboardPeriod
): PeriodChartBucket[] {
  if (resolved.granularity === "HOUR") {
    const dayLabel = formatWibFullDate(resolved.fromStr);
    const buckets: PeriodChartBucket[] = [];
    for (let h = 0; h < 24; h++) {
      const hh = String(h).padStart(2, "0");
      buckets.push({
        bucketKey: hh,
        label: `${hh}:00`,
        fullDateLabel: `${dayLabel}, ${hh}:00 WIB`,
        omzet: 0,
        transaksi: 0,
        poin: 0,
      });
    }
    return buckets;
  }

  if (resolved.granularity === "DAY") {
    const buckets: PeriodChartBucket[] = [];
    for (let i = 0; i < resolved.dayCount; i++) {
      const ymd = shiftWibYmd(resolved.fromStr, i);
      buckets.push({
        bucketKey: ymd,
        label: formatWibShortDate(ymd),
        fullDateLabel: formatWibFullDate(ymd),
        omzet: 0,
        transaksi: 0,
        poin: 0,
      });
    }
    return buckets;
  }

  const buckets: PeriodChartBucket[] = [];
  const [fy, fm] = resolved.fromStr.split("-").map(Number);
  const [ty, tm] = resolved.toStr.split("-").map(Number);
  let y = fy;
  let m = fm;
  while (y < ty || (y === ty && m <= tm)) {
    const ym = `${y}-${String(m).padStart(2, "0")}`;
    const refDate = wibDateStartUtc(`${ym}-01`);
    buckets.push({
      bucketKey: ym,
      label: new Intl.DateTimeFormat("id-ID", {
        month: "short",
        year: "2-digit",
        timeZone: WIB_TIME_ZONE,
      }).format(refDate),
      fullDateLabel: new Intl.DateTimeFormat("id-ID", {
        month: "long",
        year: "numeric",
        timeZone: WIB_TIME_ZONE,
      }).format(refDate),
      omzet: 0,
      transaksi: 0,
      poin: 0,
    });
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return buckets;
}
