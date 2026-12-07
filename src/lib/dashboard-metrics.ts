/**
 * Pure formatting and safe derived-metric helpers for Admin Dashboard visualizations.
 */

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
