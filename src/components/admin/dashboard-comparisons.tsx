"use client";

import React, { useMemo, useState } from "react";
import { ArrowUpRight, Building2, Check, Store } from "lucide-react";
import { formatRupiah } from "@/lib/format";
import {
  computeAvgBasket,
  computeComparisonTotal,
  computeSharePct,
  filterVisibleOutletComparisons,
  getComparisonMetricValue,
  resolveComparisonDisplayMode,
  sortComparisonItems,
  type ComparisonMetric,
  type ComparisonMetricsBase,
} from "@/lib/dashboard-comparisons-helpers";
import { EmptyState, StatusPill, SwitchToggle } from "@/components/ui/kopi-ui";

export interface BrandComparisonItem {
  brandId: string;
  brandName: string;
  isActive: boolean;
  memberCount: number;
  txCount: number;
  omzet: number;
  pointsEarned: number;
}

export interface OutletComparisonItem {
  branchId: string;
  branchName: string;
  brandId: string;
  brandName: string;
  isActive: boolean;
  memberCount: number;
  txCount: number;
  omzet: number;
  pointsEarned: number;
}

const METRIC_OPTIONS: Array<{ value: ComparisonMetric; label: string }> = [
  { value: "omzet", label: "Omzet" },
  { value: "txCount", label: "Transaksi" },
  { value: "memberCount", label: "Member" },
];

function getMetricLabel(metric: ComparisonMetric): string {
  return (
    METRIC_OPTIONS.find((opt) => opt.value === metric)?.label ?? "Omzet"
  );
}

function formatMetricValue(metric: ComparisonMetric, value: number): string {
  switch (metric) {
    case "txCount":
      return `${value.toLocaleString("id-ID")} tx`;
    case "memberCount":
      return `${value.toLocaleString("id-ID")} member`;
    case "omzet":
    default:
      return formatRupiah(value);
  }
}

function formatSharePctLabel(sharePct: number): string {
  return sharePct.toLocaleString("id-ID", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  });
}

function ComparisonMetricSelector({
  value,
  onChange,
  ariaLabel,
}: {
  value: ComparisonMetric;
  onChange: (metric: ComparisonMetric) => void;
  ariaLabel: string;
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="inline-flex items-center bg-[var(--bg)] rounded-[10px] p-[3px] gap-0.5"
    >
      {METRIC_OPTIONS.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
            className={`px-2.5 py-1 rounded-[7px] text-[12px] font-semibold transition-colors cursor-pointer ${
              active
                ? "bg-[var(--btn)] text-white"
                : "text-[var(--mut)] hover:text-[var(--ink)]"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

function SpotlightMetricsBody({
  omzet,
  txCount,
  memberCount,
  pointsEarned,
  statusNote,
}: {
  omzet: number;
  txCount: number;
  memberCount: number;
  pointsEarned: number;
  statusNote: string;
}) {
  const avgBasket = computeAvgBasket(omzet, txCount);

  return (
    <div className="flex-1 flex flex-col justify-between gap-4">
      <div className="space-y-3">
        <div className="rounded-[14px] bg-[var(--in)]/75 px-4 py-3.5 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <div className="text-[11.5px] font-medium text-[var(--mut)]">
              Omzet
            </div>
            <div className="text-[24px] font-bold tracking-[-0.02em] leading-tight text-[var(--ink)] tabular-nums mt-0.5">
              {formatRupiah(omzet)}
            </div>
          </div>
          <span className="text-[11.5px] font-semibold text-[var(--brand)] bg-[var(--mint)] px-2.5 py-1 rounded-full">
            Sorotan Pilot
          </span>
        </div>

        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-[12px] bg-[var(--bg)]/80 px-3 py-2.5 min-w-0">
            <dt className="text-[11.5px] font-medium text-[var(--mut)]">
              Transaksi
            </dt>
            <dd className="text-[15px] font-bold text-[var(--ink)] tabular-nums mt-0.5">
              {txCount.toLocaleString("id-ID")} tx
            </dd>
          </div>
          <div className="rounded-[12px] bg-[var(--bg)]/80 px-3 py-2.5 min-w-0">
            <dt className="text-[11.5px] font-medium text-[var(--mut)]">
              Member
            </dt>
            <dd className="text-[15px] font-bold text-[var(--ink)] tabular-nums mt-0.5">
              {memberCount.toLocaleString("id-ID")}
            </dd>
          </div>
          <div className="rounded-[12px] bg-[var(--bg)]/80 px-3 py-2.5 min-w-0">
            <dt
              className="text-[11.5px] font-medium text-[var(--mut)] truncate"
              title="Rata-rata/Transaksi"
            >
              Rata-rata/Transaksi
            </dt>
            <dd className="text-[15px] font-bold text-[var(--ink)] tabular-nums mt-0.5">
              {formatRupiah(avgBasket)}
            </dd>
          </div>
          <div className="rounded-[12px] bg-[var(--bg)]/80 px-3 py-2.5 min-w-0">
            <dt className="text-[11.5px] font-medium text-[var(--mut)]">
              Poin Terbit
            </dt>
            <dd className="text-[15px] font-bold text-[var(--brand)] tabular-nums mt-0.5">
              {pointsEarned.toLocaleString("id-ID")} poin
            </dd>
          </div>
        </dl>
      </div>

      <p className="text-[12px] leading-relaxed text-[var(--mut)] border-t border-[var(--line)] pt-2.5">
        {statusNote}
      </p>
    </div>
  );
}

function ComparativeInlineMetrics({
  item,
  activeMetric,
}: {
  item: ComparisonMetricsBase & { pointsEarned: number };
  activeMetric: ComparisonMetric;
}) {
  const avgBasket = computeAvgBasket(item.omzet, item.txCount);

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[var(--mut)] tabular-nums">
      {activeMetric !== "omzet" && (
        <span>
          Omzet{" "}
          <strong className="font-semibold text-[var(--ink)]">
            {formatRupiah(item.omzet)}
          </strong>
        </span>
      )}
      {activeMetric !== "memberCount" && (
        <span>
          Member{" "}
          <strong className="font-semibold text-[var(--ink)]">
            {item.memberCount.toLocaleString("id-ID")}
          </strong>
        </span>
      )}
      {activeMetric !== "txCount" && (
        <span>
          Transaksi{" "}
          <strong className="font-semibold text-[var(--ink)]">
            {item.txCount.toLocaleString("id-ID")}
          </strong>
        </span>
      )}
      <span>
        Rata-rata/Tx{" "}
        <strong className="font-semibold text-[var(--ink)]">
          {formatRupiah(avgBasket)}
        </strong>
      </span>
      <span>
        Poin Terbit{" "}
        <strong className="font-semibold text-[var(--brand)]">
          {item.pointsEarned.toLocaleString("id-ID")}
        </strong>
      </span>
    </div>
  );
}

interface ComparativeEntityRow extends ComparisonMetricsBase {
  id: string;
  name: string;
  subtitle?: string;
  isActive: boolean;
  pointsEarned: number;
  isSelected?: boolean;
  onSelect?: () => void;
}

function ComparisonCardShell({
  icon,
  title,
  periodLabel,
  toggleLabel,
  toggleChecked,
  onToggle,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  periodLabel?: string;
  toggleLabel: string;
  toggleChecked: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] px-5 py-[18px] min-w-0 flex flex-col h-full"
      style={{ boxShadow: "var(--sh)" }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5 mb-3.5">
        <h2 className="text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ink)] flex items-center gap-2 min-w-0">
          {icon}
          <span className="truncate" title={title}>
            {title}
          </span>
          {periodLabel && (
            <span className="text-[11.5px] font-medium text-[var(--mut)] shrink-0">
              · {periodLabel}
            </span>
          )}
        </h2>
        <SwitchToggle
          label={toggleLabel}
          checked={toggleChecked}
          onToggle={onToggle}
        />
      </div>
      {children}
    </div>
  );
}

function ComparativeEntityList({
  rows,
  metric,
  onMetricChange,
  selectorAriaLabel,
  inactiveBadgeLabel,
  alwaysShowStatusPill = false,
  scrollable = false,
}: {
  rows: ComparativeEntityRow[];
  metric: ComparisonMetric;
  onMetricChange: (metric: ComparisonMetric) => void;
  selectorAriaLabel: string;
  inactiveBadgeLabel: string;
  alwaysShowStatusPill?: boolean;
  scrollable?: boolean;
}) {
  const groupTotal = computeComparisonTotal(rows, metric);
  const metricLabel = getMetricLabel(metric);

  return (
    <div className="flex-1 flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--line)]">
        <ComparisonMetricSelector
          value={metric}
          onChange={onMetricChange}
          ariaLabel={selectorAriaLabel}
        />
        <span className="text-[12px] text-[var(--mut)] tabular-nums">
          Total {metricLabel}:{" "}
          <strong className="font-semibold text-[var(--ink)]">
            {formatMetricValue(metric, groupTotal)}
          </strong>
        </span>
      </div>

      <ul
        className={`divide-y divide-[var(--line)] ${
          scrollable ? "max-h-[520px] overflow-y-auto pr-0.5" : ""
        }`}
      >
        {rows.map((row, idx) => {
          const metricValue = getComparisonMetricValue(row, metric);
          const sharePct = computeSharePct(metricValue, groupTotal);
          const sharePctLabel = formatSharePctLabel(sharePct);

          const body = (
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold tabular-nums px-1.5 py-0.5 rounded-[6px] bg-[var(--in)] text-[var(--mut)] shrink-0">
                      #{idx + 1}
                    </span>
                    <span
                      className="font-semibold text-[13.5px] text-[var(--ink)] truncate"
                      title={row.name}
                    >
                      {row.name}
                    </span>
                    {(alwaysShowStatusPill || !row.isActive) && (
                      <StatusPill variant={row.isActive ? "success" : "neutral"}>
                        {row.isActive ? "Aktif" : inactiveBadgeLabel}
                      </StatusPill>
                    )}
                  </div>
                  {row.subtitle && (
                    <div
                      className="text-[12px] text-[var(--mut)] mt-0.5 truncate"
                      title={row.subtitle}
                    >
                      {row.subtitle}
                    </div>
                  )}
                </div>

                <div className="text-right shrink-0 tabular-nums">
                  <div>
                    <span className="text-[13.5px] font-bold text-[var(--ink)]">
                      {formatMetricValue(metric, metricValue)}
                    </span>
                    <span className="ml-1.5 text-[12px] font-semibold text-[var(--brand)]">
                      {sharePctLabel}%
                    </span>
                  </div>
                  {row.onSelect && (
                    <div className="text-[11px] font-medium text-[var(--brand)] inline-flex items-center gap-0.5 mt-0.5">
                      {row.isSelected ? (
                        <>
                          <Check size={11} aria-hidden="true" />
                          <span>Terpilih</span>
                        </>
                      ) : (
                        <>
                          <span>Filter</span>
                          <ArrowUpRight size={11} aria-hidden="true" />
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div
                role="progressbar"
                aria-valuenow={Math.round(sharePct)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`Kontribusi ${metricLabel} ${row.name}: ${sharePctLabel}%`}
                className="h-2 w-full rounded-full bg-[var(--in)] overflow-hidden"
              >
                <div
                  className="h-full rounded-full bg-[var(--brand)] transition-all duration-300"
                  style={{ width: `${sharePct}%` }}
                />
              </div>

              <ComparativeInlineMetrics item={row} activeMetric={metric} />
            </div>
          );

          return (
            <li key={row.id} className="py-1.5 first:pt-2 last:pb-0">
              {row.onSelect ? (
                <button
                  type="button"
                  onClick={row.onSelect}
                  className={`w-full text-left rounded-[12px] px-2.5 py-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] ${
                    row.isSelected
                      ? "bg-[var(--mint)]/55"
                      : "hover:bg-[var(--in)]/65"
                  }`}
                >
                  {body}
                </button>
              ) : (
                <div className="py-1.5">{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * Perbandingan antar brand adaptif:
 * - 1 entitas terlihat -> Sorotan Pilot tanpa bar 100% semu
 * - >= 2 entitas terlihat -> Mode Komparatif dengan pemilih metrik & Share-of-Total Bar
 */
export function BrandComparisonCard({
  items,
  periodLabel,
}: {
  items: BrandComparisonItem[];
  periodLabel?: string;
}) {
  const [hideInactive, setHideInactive] = useState(true);
  const [metric, setMetric] = useState<ComparisonMetric>("omzet");

  const visibleItems = useMemo(() => {
    const filtered = hideInactive ? items.filter((b) => b.isActive) : items;
    return sortComparisonItems(filtered, metric);
  }, [items, hideInactive, metric]);

  const mode = resolveComparisonDisplayMode(visibleItems.length);
  const inactiveCount = useMemo(
    () => items.filter((b) => !b.isActive).length,
    [items]
  );

  const comparativeRows: ComparativeEntityRow[] = useMemo(
    () =>
      visibleItems.map((b) => ({
        id: b.brandId,
        name: b.brandName,
        isActive: b.isActive,
        memberCount: b.memberCount,
        txCount: b.txCount,
        omzet: b.omzet,
        pointsEarned: b.pointsEarned,
      })),
    [visibleItems]
  );

  return (
    <ComparisonCardShell
      icon={
        <Building2
          size={17}
          strokeWidth={1.75}
          className="text-[var(--brand)] shrink-0"
          aria-hidden="true"
        />
      }
      title="Perbandingan antar brand"
      periodLabel={periodLabel}
      toggleLabel="Sembunyikan brand non-aktif / Tahap 2"
      toggleChecked={hideInactive}
      onToggle={() => setHideInactive((v) => !v)}
    >
      {mode === "empty" && (
        <div className="flex-1 flex items-center justify-center">
          <EmptyState
            icon={<Store size={22} />}
            title="Belum ada brand aktif ditampilkan"
            description="Nonaktifkan filter Tahap 2 untuk melihat seluruh daftar brand."
          />
        </div>
      )}

      {mode === "spotlight" && (() => {
        const b = visibleItems[0];
        const statusNote =
          hideInactive && inactiveCount > 0
            ? `${inactiveCount} brand Tahap 2 belum diaktifkan. Mode komparatif otomatis muncul saat ≥ 2 brand aktif.`
            : "Menampilkan ringkasan brand tunggal. Mode komparatif otomatis muncul saat ≥ 2 brand ditampilkan.";

        return (
          <div className="flex-1 flex flex-col justify-between gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--line)]">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="font-semibold text-[15px] text-[var(--ink)] truncate"
                  title={b.brandName}
                >
                  {b.brandName}
                </span>
                <StatusPill variant={b.isActive ? "success" : "neutral"}>
                  {b.isActive ? "Aktif" : "Tahap 2"}
                </StatusPill>
              </div>
              <span className="text-[12px] text-[var(--mut)]">
                1 brand ditampilkan
              </span>
            </div>

            <SpotlightMetricsBody
              omzet={b.omzet}
              txCount={b.txCount}
              memberCount={b.memberCount}
              pointsEarned={b.pointsEarned}
              statusNote={statusNote}
            />
          </div>
        );
      })()}

      {mode === "comparative" && (
        <ComparativeEntityList
          rows={comparativeRows}
          metric={metric}
          onMetricChange={setMetric}
          selectorAriaLabel="Urutkan perbandingan brand berdasarkan metrik"
          inactiveBadgeLabel="Tahap 2"
          alwaysShowStatusPill
        />
      )}
    </ComparisonCardShell>
  );
}

/**
 * Perbandingan antar outlet adaptif:
 * - 1 outlet terlihat -> Sorotan Pilot tanpa duplikasi Omzet / heatmap seragam
 * - >= 2 outlet terlihat -> Share-of-Total Bar + pemilih metrik
 * - Outlet dapat diklik untuk memfilter scope Dashboard GM ke outlet terkait
 */
export function OutletComparisonCard({
  items,
  periodLabel,
  onSelectOutlet,
  selectedBranchId,
}: {
  items: OutletComparisonItem[];
  periodLabel?: string;
  onSelectOutlet?: (brandId: string, branchId: string) => void;
  selectedBranchId?: string;
}) {
  const [onlyActive, setOnlyActive] = useState(true);
  const [metric, setMetric] = useState<ComparisonMetric>("omzet");

  const visibleItems = useMemo(() => {
    const filtered = filterVisibleOutletComparisons(
      items,
      onlyActive,
      selectedBranchId
    );
    return sortComparisonItems(filtered, metric);
  }, [items, onlyActive, selectedBranchId, metric]);

  const mode = resolveComparisonDisplayMode(visibleItems.length);
  const inactiveCount = useMemo(
    () => items.filter((o) => !o.isActive).length,
    [items]
  );
  const titleText = `Perbandingan antar outlet (${visibleItems.length}${
    onlyActive && visibleItems.length !== items.length ? `/${items.length}` : ""
  })`;

  const comparativeRows: ComparativeEntityRow[] = useMemo(
    () =>
      visibleItems.map((o) => ({
        id: o.branchId,
        name: o.branchName,
        subtitle: o.brandName,
        isActive: o.isActive,
        memberCount: o.memberCount,
        txCount: o.txCount,
        omzet: o.omzet,
        pointsEarned: o.pointsEarned,
        isSelected: selectedBranchId === o.branchId,
        onSelect: onSelectOutlet
          ? () => onSelectOutlet(o.brandId, o.branchId)
          : undefined,
      })),
    [visibleItems, selectedBranchId, onSelectOutlet]
  );

  return (
    <ComparisonCardShell
      icon={
        <Store
          size={17}
          strokeWidth={1.75}
          className="text-[var(--brand)] shrink-0"
          aria-hidden="true"
        />
      }
      title={titleText}
      periodLabel={periodLabel}
      toggleLabel="Hanya outlet aktif"
      toggleChecked={onlyActive}
      onToggle={() => setOnlyActive((v) => !v)}
    >
      {mode === "empty" && (
        <div className="flex-1 flex items-center justify-center">
          <EmptyState
            icon={<Store size={22} />}
            title="Tidak ada outlet aktif pada filter ini"
            description="Matikan filter 'Hanya outlet aktif' untuk melihat outlet berstatus nonaktif."
          />
        </div>
      )}

      {mode === "spotlight" && (() => {
        const o = visibleItems[0];
        const isSelected = selectedBranchId === o.branchId;
        const statusNote =
          onlyActive && inactiveCount > 0
            ? `${inactiveCount} outlet Tahap 2 berstatus nonaktif. Mode komparatif otomatis aktif saat ≥ 2 outlet beroperasi.`
            : "Menampilkan ringkasan outlet tunggal. Mode komparatif otomatis aktif saat ≥ 2 outlet ditampilkan.";

        const headerMeta = (
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="font-semibold text-[15px] text-[var(--ink)] truncate"
                title={o.branchName}
              >
                {o.branchName}
              </span>
              <StatusPill variant={o.isActive ? "success" : "neutral"}>
                {o.isActive ? "Aktif" : "Nonaktif"}
              </StatusPill>
            </div>
            <div
              className="text-[12px] text-[var(--mut)] mt-0.5 truncate"
              title={o.brandName}
            >
              {o.brandName}
            </div>
          </div>
        );

        return (
          <div className="flex-1 flex flex-col justify-between gap-3">
            {onSelectOutlet ? (
              <button
                type="button"
                onClick={() => onSelectOutlet(o.brandId, o.branchId)}
                className={`w-full text-left flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--line)] rounded-[10px] px-2 py-1.5 -mx-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] ${
                  isSelected
                    ? "bg-[var(--mint)]/60"
                    : "hover:bg-[var(--in)]/70"
                }`}
              >
                {headerMeta}
                <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--brand)] shrink-0">
                  {isSelected ? (
                    <>
                      <Check size={14} aria-hidden="true" />
                      <span>Terpilih</span>
                    </>
                  ) : (
                    <>
                      <span>Filter outlet</span>
                      <ArrowUpRight size={14} aria-hidden="true" />
                    </>
                  )}
                </span>
              </button>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--line)]">
                {headerMeta}
              </div>
            )}

            <SpotlightMetricsBody
              omzet={o.omzet}
              txCount={o.txCount}
              memberCount={o.memberCount}
              pointsEarned={o.pointsEarned}
              statusNote={statusNote}
            />
          </div>
        );
      })()}

      {mode === "comparative" && (
        <ComparativeEntityList
          rows={comparativeRows}
          metric={metric}
          onMetricChange={setMetric}
          selectorAriaLabel="Urutkan perbandingan outlet berdasarkan metrik"
          inactiveBadgeLabel="Nonaktif"
          scrollable
        />
      )}
    </ComparisonCardShell>
  );
}
