"use client";

import React, { useMemo, useState } from "react";
import Image from "next/image";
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
  logoUrl?: string | null;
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
  brandLogoUrl?: string | null;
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
      className="inline-flex items-center bg-[var(--bg)] border border-[var(--line)] rounded-[10px] p-[3px] gap-0.5"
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

function ModernSpotlightCard({
  name,
  subtitle,
  logoUrl,
  isActive,
  inactiveLabel,
  omzet,
  txCount,
  memberCount,
  pointsEarned,
  isSelected = false,
  onSelect,
}: {
  name: string;
  subtitle?: string;
  logoUrl?: string | null;
  isActive: boolean;
  inactiveLabel: string;
  omzet: number;
  txCount: number;
  memberCount: number;
  pointsEarned: number;
  isSelected?: boolean;
  onSelect?: () => void;
}) {
  const avgBasket = computeAvgBasket(omzet, txCount);

  const heroContent = (
    <div className="flex flex-col justify-between gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {logoUrl && (
            <span className="w-11 h-10 rounded-[11px] bg-white border border-white/20 px-1.5 py-1 flex items-center justify-center shrink-0 overflow-hidden shadow-xs">
              <Image
                src={logoUrl}
                alt={name}
                width={36}
                height={32}
                className="object-contain w-full h-full"
              />
            </span>
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="text-[16px] font-bold tracking-[-0.015em] text-white truncate"
                title={name}
              >
                {name}
              </span>
              {!isActive && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-white/15 text-[#E8F3EB] text-[11px] font-semibold">
                  {inactiveLabel}
                </span>
              )}
            </div>
            {subtitle && (
              <div
                className="text-[12px] font-medium text-[#B8D2C0] mt-0.5 truncate"
                title={subtitle}
              >
                {subtitle}
              </div>
            )}
          </div>
        </div>

        {onSelect && (
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11.5px] font-semibold shrink-0 transition-colors ${
              isSelected
                ? "bg-[#DDF3E4] text-[#0E4A22]"
                : "bg-white/12 text-[#E8F3EB] group-hover:bg-white/20"
            }`}
          >
            {isSelected ? (
              <>
                <Check size={12} aria-hidden="true" />
                <span>Terpilih</span>
              </>
            ) : (
              <>
                <span>Filter outlet</span>
                <ArrowUpRight size={12} aria-hidden="true" />
              </>
            )}
          </span>
        )}
      </div>

      <div>
        <div className="text-[11.5px] font-medium text-[#B8D2C0]">Omzet</div>
        <div className="text-[26px] font-bold tracking-[-0.025em] leading-tight text-white tabular-nums mt-0.5">
          {formatRupiah(omzet)}
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex-1 flex flex-col justify-between gap-3">
      {onSelect ? (
        <button
          type="button"
          onClick={onSelect}
          className={`group w-full text-left rounded-[18px] bg-gradient-to-br from-[#10331F] to-[#174A2E] border p-4 text-white transition-all cursor-pointer hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] ${
            isSelected ? "border-[#9FD5AE]" : "border-[#1E6B35]"
          }`}
        >
          {heroContent}
        </button>
      ) : (
        <div className="rounded-[18px] bg-gradient-to-br from-[#10331F] to-[#174A2E] border border-[#1E6B35] p-4 text-white">
          {heroContent}
        </div>
      )}

      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-[14px] bg-[#F7FAF7] border border-[#DCE4DC] px-3 py-2.5 min-w-0">
          <dt className="text-[11.5px] font-medium text-[var(--mut)]">
            Transaksi
          </dt>
          <dd className="text-[15px] font-bold text-[var(--ink)] tabular-nums mt-0.5">
            {txCount.toLocaleString("id-ID")} tx
          </dd>
        </div>
        <div className="rounded-[14px] bg-[#F7FAF7] border border-[#DCE4DC] px-3 py-2.5 min-w-0">
          <dt className="text-[11.5px] font-medium text-[var(--mut)]">
            Member
          </dt>
          <dd className="text-[15px] font-bold text-[var(--ink)] tabular-nums mt-0.5">
            {memberCount.toLocaleString("id-ID")}
          </dd>
        </div>
        <div className="rounded-[14px] bg-[#F7FAF7] border border-[#DCE4DC] px-3 py-2.5 min-w-0">
          <dt className="text-[11.5px] font-medium text-[var(--mut)] whitespace-nowrap">
            Rata-rata / tx
          </dt>
          <dd className="text-[15px] font-bold text-[var(--ink)] tabular-nums mt-0.5">
            {formatRupiah(avgBasket)}
          </dd>
        </div>
        <div className="rounded-[14px] bg-[#F7FAF7] border border-[#DCE4DC] px-3 py-2.5 min-w-0">
          <dt className="text-[11.5px] font-medium text-[var(--mut)] whitespace-nowrap">
            Poin Terbit
          </dt>
          <dd className="text-[15px] font-bold text-[var(--brand)] tabular-nums mt-0.5">
            {pointsEarned.toLocaleString("id-ID")} poin
          </dd>
        </div>
      </dl>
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
        Rata-rata / tx{" "}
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
  logoUrl?: string | null;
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
      <div className="flex flex-wrap items-start justify-between gap-2.5 mb-3.5">
        <div className="min-w-0">
          <h2 className="text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ink)] flex items-center gap-2 min-w-0">
            {icon}
            <span className="truncate" title={title}>
              {title}
            </span>
          </h2>
          {periodLabel && (
            <p className="text-[12px] font-normal text-[var(--mut)] mt-0.5">
              {periodLabel}
            </p>
          )}
        </div>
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
  scrollable = false,
}: {
  rows: ComparativeEntityRow[];
  metric: ComparisonMetric;
  onMetricChange: (metric: ComparisonMetric) => void;
  selectorAriaLabel: string;
  inactiveBadgeLabel: string;
  scrollable?: boolean;
}) {
  const groupTotal = computeComparisonTotal(rows, metric);
  const metricLabel = getMetricLabel(metric);

  return (
    <div className="flex-1 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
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
        className={`space-y-2 ${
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
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-bold tabular-nums px-1.5 py-0.5 rounded-[6px] bg-[var(--card)] border border-[var(--line)] text-[var(--mut)] shrink-0">
                      #{idx + 1}
                    </span>
                    {row.logoUrl && (
                      <span className="w-8 h-7 rounded-[7px] bg-white border border-[var(--line)] px-1 py-0.5 flex items-center justify-center shrink-0 overflow-hidden">
                        <Image
                          src={row.logoUrl}
                          alt={row.name}
                          width={26}
                          height={22}
                          className="object-contain w-full h-full"
                        />
                      </span>
                    )}
                    <span
                      className="font-semibold text-[13.5px] text-[var(--ink)] truncate"
                      title={row.name}
                    >
                      {row.name}
                    </span>
                    {!row.isActive && (
                      <StatusPill variant="neutral">
                        {inactiveBadgeLabel}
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
                          <span>Filter outlet</span>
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
            <li key={row.id}>
              {row.onSelect ? (
                <button
                  type="button"
                  onClick={row.onSelect}
                  className={`w-full text-left rounded-[14px] border px-3.5 py-3 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] ${
                    row.isSelected
                      ? "bg-[var(--mint)]/55 border-[var(--brand)]/40"
                      : "bg-[#F7FAF7] border-[#DCE4DC] hover:bg-[var(--card)] hover:border-[var(--brand)]"
                  }`}
                >
                  {body}
                </button>
              ) : (
                <div className="rounded-[14px] border border-[#DCE4DC] bg-[#F7FAF7] px-3.5 py-3">
                  {body}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * Perbandingan antar brand adaptif dengan gaya kartu modern:
 * - 1 entitas terlihat -> Kartu sorotan ringkas tanpa teks berlebihan
 * - >= 2 entitas terlihat -> Mode Komparatif dengan pemilih metrik & Share-of-Total Bar
 */
export function BrandComparisonCard({
  items,
  periodLabel,
}: {
  items: BrandComparisonItem[];
  periodLabel?: string;
}) {
  const [onlyActive, setOnlyActive] = useState(true);
  const [metric, setMetric] = useState<ComparisonMetric>("omzet");

  const visibleItems = useMemo(() => {
    const filtered = onlyActive ? items.filter((b) => b.isActive) : items;
    return sortComparisonItems(filtered, metric);
  }, [items, onlyActive, metric]);

  const mode = resolveComparisonDisplayMode(visibleItems.length);

  const comparativeRows: ComparativeEntityRow[] = useMemo(
    () =>
      visibleItems.map((b) => ({
        id: b.brandId,
        name: b.brandName,
        logoUrl: b.logoUrl,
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
      toggleLabel="Hanya brand aktif"
      toggleChecked={onlyActive}
      onToggle={() => setOnlyActive((v) => !v)}
    >
      {mode === "empty" && (
        <div className="flex-1 flex items-center justify-center">
          <EmptyState
            icon={<Store size={22} />}
            title="Belum ada brand aktif ditampilkan"
            description="Matikan filter 'Hanya brand aktif' untuk melihat semua brand."
          />
        </div>
      )}

      {mode === "spotlight" && (() => {
        const b = visibleItems[0];
        return (
          <ModernSpotlightCard
            name={b.brandName}
            logoUrl={b.logoUrl}
            isActive={b.isActive}
            inactiveLabel="Tahap 2"
            omzet={b.omzet}
            txCount={b.txCount}
            memberCount={b.memberCount}
            pointsEarned={b.pointsEarned}
          />
        );
      })()}

      {mode === "comparative" && (
        <ComparativeEntityList
          rows={comparativeRows}
          metric={metric}
          onMetricChange={setMetric}
          selectorAriaLabel="Urutkan perbandingan brand berdasarkan metrik"
          inactiveBadgeLabel="Tahap 2"
        />
      )}
    </ComparisonCardShell>
  );
}

/**
 * Perbandingan antar outlet adaptif dengan gaya kartu modern:
 * - 1 outlet terlihat -> Kartu sorotan ringkas tanpa duplikasi Omzet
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
  const titleText = `Perbandingan antar outlet (${visibleItems.length}${
    onlyActive && visibleItems.length !== items.length ? `/${items.length}` : ""
  })`;

  const comparativeRows: ComparativeEntityRow[] = useMemo(
    () =>
      visibleItems.map((o) => ({
        id: o.branchId,
        name: o.branchName,
        subtitle: o.brandName,
        logoUrl: o.brandLogoUrl,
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
        return (
          <ModernSpotlightCard
            name={o.branchName}
            subtitle={o.brandName}
            logoUrl={o.brandLogoUrl}
            isActive={o.isActive}
            inactiveLabel="Nonaktif"
            omzet={o.omzet}
            txCount={o.txCount}
            memberCount={o.memberCount}
            pointsEarned={o.pointsEarned}
            isSelected={selectedBranchId === o.branchId}
            onSelect={
              onSelectOutlet
                ? () => onSelectOutlet(o.brandId, o.branchId)
                : undefined
            }
          />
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
