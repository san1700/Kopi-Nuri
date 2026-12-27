"use client";

import { useState, type TransitionStartFunction } from "react";
import { useRouter } from "next/navigation";
import { useGmScope } from "@/components/admin/gm-scope";
import { CalendarRange } from "lucide-react";
import type { DashboardData } from "@/components/admin/dashboard-client";
import { PeriodFields, orderedPeriod } from "@/components/ui/data-tools";
import { SegmentedControl } from "@/components/ui/kopi-ui";
import { Overlay, btnPrimary, btnSecondary } from "@/components/ui/overlay";
import type { DashboardPeriodType } from "@/lib/dashboard-metrics";
import { formatTanggal } from "@/lib/format";

const PERIODS: Array<{ label: string; value: DashboardPeriodType }> = [
  { label: "Harian", value: "HARIAN" },
  { label: "Mingguan", value: "MINGGUAN" },
  { label: "Bulanan", value: "BULANAN" },
  { label: "Dari–Sampai", value: "CUSTOM" },
];

export function periodDates({ fromStr, toStr }: DashboardData["period"]) {
  return fromStr === toStr
    ? formatTanggal(fromStr)
    : `${formatTanggal(fromStr)} – ${formatTanggal(toStr)}`;
}

/** Pilihan periode dashboard. Rentang bebas dipilih lewat modal, lalu tampil sebagai badge. */
export function DashboardPeriod({
  period,
  pending,
  startTransition,
}: {
  period: DashboardData["period"];
  pending: boolean;
  startTransition: TransitionStartFunction;
}) {
  const router = useRouter();
  const gm = useGmScope();
  const [target, setTarget] = useState(period.period);
  const [range, setRange] = useState({ startDate: period.fromStr, endDate: period.toStr });
  const [rangeOpen, setRangeOpen] = useState(false);

  function go(next: DashboardPeriodType, from?: string, to?: string) {
    const query = new URLSearchParams(window.location.search);
    query.set("period", next);
    query.delete("from");
    query.delete("to");
    if (from) query.set("from", from);
    if (to) query.set("to", to);
    setTarget(next);
    const href = gm?.href("/admin", Object.fromEntries(query)) ?? `/admin?${query}`;
    startTransition(() => router.push(href));
  }

  function openRange() {
    setRange({ startDate: period.fromStr, endDate: period.toStr });
    setRangeOpen(true);
  }

  function applyRange() {
    const { startDate, endDate } = orderedPeriod(range);
    setRangeOpen(false);
    go("CUSTOM", startDate, endDate);
  }

  return (
    <div className="flex w-full flex-col items-end gap-1.5 sm:w-auto">
      <SegmentedControl
        options={PERIODS}
        value={pending ? target : period.period}
        onChange={(next) => (next === "CUSTOM" ? openRange() : go(next))}
      />
      {period.period === "CUSTOM" && (
        <button
          type="button"
          onClick={openRange}
          aria-label={`Rentang ${periodDates(period)}, ubah`}
          className="inline-flex min-h-[28px] items-center gap-1.5 rounded-full bg-[var(--mint)] px-3 text-[12.5px] font-semibold text-[var(--brand)] tabular-nums cursor-pointer hover:bg-[var(--brand)]/20 max-sm:min-h-[36px]"
        >
          <CalendarRange size={14} aria-hidden="true" />
          {period.label}
        </button>
      )}
      <Overlay
        open={rangeOpen}
        onClose={() => setRangeOpen(false)}
        title="Pilih rentang tanggal"
        footer={
          <>
            <button type="button" className={btnSecondary} onClick={() => setRangeOpen(false)}>
              Batal
            </button>
            <button type="button" className={btnPrimary} onClick={applyRange}>
              Terapkan
            </button>
          </>
        }
      >
        <PeriodFields value={range} onChange={setRange} />
      </Overlay>
    </div>
  );
}
