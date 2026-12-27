"use client";

import { useState } from "react";
import { Store } from "lucide-react";
import { SortHeader, notchCardClass } from "@/components/ui/data-tools";
import {
  DataTable,
  EmptyState,
  SegmentedControl,
  StatusPill,
  SwitchToggle,
} from "@/components/ui/kopi-ui";
import {
  computeAvgBasket,
  computeComparisonTotal,
  computeSharePct,
  sortComparisonItems,
  type ComparisonMetric,
} from "@/lib/dashboard-comparisons-helpers";
import { formatRupiah } from "@/lib/format";

export interface BrandComparison {
  brandId: string;
  brandName: string;
  isActive: boolean;
  memberCount: number;
  txCount: number;
  omzet: number;
  pointsEarned: number;
}

export interface OutletComparison extends BrandComparison {
  branchId: string;
  branchName: string;
}

const METRICS: Array<{ value: ComparisonMetric; label: string }> = [
  { value: "omzet", label: "Belanja" },
  { value: "txCount", label: "Transaksi" },
  { value: "memberCount", label: "Member" },
];
const SHOWN = 5;
const num = (n: number) => n.toLocaleString("id-ID");

/** Brand atau outlet dalam satu tabel. Klik baris membuka dashboard-nya. */
export function GmComparisonCard({
  brands,
  brandItems,
  outletItems,
  oneBrand,
  periodLabel,
  onOpen,
}: {
  brands: Array<{ id: string; primaryColor: string }>;
  brandItems: BrandComparison[];
  outletItems: OutletComparison[];
  oneBrand: boolean;
  periodLabel: string;
  onOpen: (brandId: string, branchId: string) => void;
}) {
  // Membandingkan Brand baru berguna kalau lebih dari satu Brand sudah aktif
  const [view, setView] = useState<"BRAND" | "OUTLET">(
    brandItems.filter((b) => b.isActive).length > 1 ? "BRAND" : "OUTLET"
  );
  const [metric, setMetric] = useState<ComparisonMetric>("omzet");
  const [dir, setDir] = useState<"asc" | "desc">("desc");
  const [all, setAll] = useState(false);

  const byBrand = view === "BRAND" && !oneBrand;
  const items: Array<BrandComparison & Partial<OutletComparison>> = byBrand
    ? brandItems
    : outletItems;
  // Brand yang belum rilis tidak punya outlet aktif, jadi outletnya langsung ditampilkan
  const noneActive = !items.some((o) => o.isActive);
  const [onlyActive, setOnlyActive] = useState(true);
  const visible = items.filter((o) => o.isActive || !onlyActive || noneActive);

  const sorted = sortComparisonItems(visible, metric);
  if (dir === "asc") sorted.reverse();
  const rows = all ? sorted : sorted.slice(0, SHOWN);
  const total = computeComparisonTotal(items, metric);
  const colors = new Map(brands.map((b) => [b.id, b.primaryColor]));
  const noun = byBrand ? "Brand" : "outlet";

  function sortBy(next: ComparisonMetric) {
    setDir(next === metric && dir === "desc" ? "asc" : "desc");
    setMetric(next);
  }
  const header = (value: ComparisonMetric) => (
    <SortHeader
      key={value}
      label={METRICS.find((m) => m.value === value)!.label}
      dir={metric === value ? dir : null}
      onClick={() => sortBy(value)}
    />
  );
  const open = (o: (typeof items)[number]) => onOpen(o.brandId, o.branchId ?? "");
  const name = (o: (typeof items)[number]) => o.branchName ?? o.brandName;
  const status = (o: (typeof items)[number]) =>
    !o.isActive && <StatusPill variant="neutral">{byBrand ? "Belum rilis" : "Nonaktif"}</StatusPill>;
  const share = (o: (typeof items)[number]) => {
    const pct = computeSharePct(o[metric], total);
    return (
      <span className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className="h-2 w-full min-w-[60px] sm:max-w-[180px] overflow-hidden rounded-full bg-[var(--in)]"
        >
          <span
            className="block h-full rounded-full"
            style={{ width: `${pct}%`, backgroundColor: colors.get(o.brandId) }}
          />
        </span>
        <span className="shrink-0 text-[12.5px] text-[var(--mut)] tabular-nums">
          {pct.toLocaleString("id-ID")}%
        </span>
      </span>
    );
  };
  const value = (o: (typeof items)[number]) =>
    metric === "omzet" ? formatRupiah(o.omzet) : num(o[metric]);

  return (
    <section className={`${notchCardClass} notch-card-folder [--tab:260px] lg:col-span-12`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 className="text-[15.5px] font-bold tracking-[-0.015em]">Perbandingan {noun}</h2>
          <p className="mt-0.5 text-[12.5px] text-[var(--mut)]">
            {periodLabel} · {num(visible.length)} dari {num(items.length)} {noun}
          </p>
        </div>
        <div className="notch-side flex items-center gap-x-4 gap-y-2 max-sm:w-full max-sm:flex-wrap">
          {!noneActive && (
            <SwitchToggle
              label="Hanya yang aktif"
              checked={onlyActive}
              onToggle={() => setOnlyActive((v) => !v)}
            />
          )}
          {!oneBrand && (
            <SegmentedControl
              options={[
                { label: "Brand", value: "BRAND" },
                { label: "Outlet", value: "OUTLET" },
              ]}
              value={view}
              onChange={setView}
            />
          )}
        </div>
      </div>

      {items.length === 0 ? (
        <EmptyState icon={<Store size={24} />} title="Belum ada outlet" />
      ) : (
        <>
          <div className="sm:hidden">
            <SegmentedControl options={METRICS} value={metric} onChange={setMetric} />
            <ul className="mt-2 divide-y divide-[var(--line)]">
              {rows.map((o) => (
                <li key={o.branchId ?? o.brandId}>
                  <button
                    type="button"
                    onClick={() => open(o)}
                    className="w-full space-y-1.5 py-2.5 text-left cursor-pointer active:bg-[var(--in)]"
                  >
                    <span className="flex items-center justify-between gap-3">
                      <b className="truncate text-[13.5px] font-semibold">{name(o)}</b>
                      {status(o) || (
                        <span className="shrink-0 text-[13.5px] font-bold tabular-nums">
                          {value(o)}
                        </span>
                      )}
                    </span>
                    {o.isActive && share(o)}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="hidden sm:block">
            <DataTable
              columns={[
                byBrand ? "Brand" : "Outlet",
                header("omzet"),
                header("txCount"),
                header("memberCount"),
                "Rata-rata belanja",
                "Poin terbit",
                `Porsi ${METRICS.find((m) => m.value === metric)!.label.toLowerCase()}`,
              ]}
            >
              {rows.map((o) => (
                <tr
                  key={o.branchId ?? o.brandId}
                  onClick={() => open(o)}
                  className="cursor-pointer text-[13px] tabular-nums transition-colors hover:bg-[var(--bg)]/60"
                >
                  <td className="px-3.5 py-2.5">
                    <span className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          open(o);
                        }}
                        aria-label={`Buka dashboard ${name(o)}`}
                        className="rounded text-left font-bold cursor-pointer hover:underline"
                      >
                        {name(o)}
                      </button>
                      {status(o)}
                    </span>
                    {!byBrand && !oneBrand && (
                      <span className="block text-[12.5px] text-[var(--mut)]">{o.brandName}</span>
                    )}
                  </td>
                  <td className="px-3.5 py-2.5 font-semibold">{formatRupiah(o.omzet)}</td>
                  <td className="px-3.5 py-2.5">{num(o.txCount)}</td>
                  <td className="px-3.5 py-2.5">{num(o.memberCount)}</td>
                  <td className="px-3.5 py-2.5">
                    {formatRupiah(computeAvgBasket(o.omzet, o.txCount))}
                  </td>
                  <td className="px-3.5 py-2.5">{num(o.pointsEarned)}</td>
                  <td className="px-3.5 py-2.5">{share(o)}</td>
                </tr>
              ))}
            </DataTable>
          </div>

          {sorted.length > SHOWN && (
            <button
              type="button"
              onClick={() => setAll((v) => !v)}
              className="mt-2 min-h-[36px] w-full rounded-[10px] text-[13px] font-semibold text-[var(--brand)] cursor-pointer hover:bg-[var(--in)]"
            >
              {all ? `Tampilkan ${SHOWN} saja` : `Lihat semua ${num(sorted.length)} ${noun}`}
            </button>
          )}
        </>
      )}
    </section>
  );
}
