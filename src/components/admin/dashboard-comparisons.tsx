"use client";

import React, { useMemo, useState } from "react";
import Image from "next/image";
import { Building2, FlaskConical, Store } from "lucide-react";
import {
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import { formatRupiah } from "@/lib/format";
import {
  computeAvgBasket,
  computeBarRelativePct,
  computeComparisonTotal,
  computeSharePct,
  filterVisibleOutletComparisons,
  formatCompactComparisonCenterValue,
  getComparisonMetricValue,
  MOCK_BRAND_COMPARISONS,
  MOCK_OUTLET_COMPARISONS,
  sliceOutletsByRankScope,
  sortComparisonItems,
  type ComparisonMetric,
  type OutletRankScope,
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

const RANK_SCOPE_OPTIONS: Array<{ value: OutletRankScope; label: string }> = [
  { value: "top5", label: "Top 5" },
  { value: "bottom5", label: "Bottom 5" },
  { value: "all", label: "Semua" },
];

// Palet hijau gradasi harmonis tema Bento Group + warna teks kontras WCAG AA
const BRAND_DONUT_PALETTE: ReadonlyArray<{ fill: string; badgeText: string }> = [
  { fill: "#0D3B22", badgeText: "#FFFFFF" },
  { fill: "#1F6E43", badgeText: "#FFFFFF" },
  { fill: "#4A9D71", badgeText: "#12261A" },
  { fill: "#87C2A4", badgeText: "#12261A" },
  { fill: "#D1E5DB", badgeText: "#12261A" },
];

const OUTLET_BAR_COLORS: readonly string[] = [
  "#0D3B22",
  "#1F6E43",
  "#2E8555",
  "#4A9D71",
  "#6BB38E",
];

function getBrandSliceTone(index: number, hasValue: boolean) {
  if (!hasValue) {
    return {
      fill: "#E2EAE4",
      badgeBg: "#EFF3EE",
      badgeText: "#5E7064",
    };
  }
  const palette =
    BRAND_DONUT_PALETTE[index % BRAND_DONUT_PALETTE.length];
  return {
    fill: palette.fill,
    badgeBg: palette.fill,
    badgeText: palette.badgeText,
  };
}

function getOutletBarFill(rank: number, hasValue: boolean): string {
  if (!hasValue) return "#D8E2DB";
  const idx = Math.min(Math.max(rank - 1, 0), OUTLET_BAR_COLORS.length - 1);
  return OUTLET_BAR_COLORS[idx];
}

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

function PreviewSimToggle({
  active,
  onToggle,
  ariaLabel,
}: {
  active: boolean;
  onToggle: () => void;
  ariaLabel: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={ariaLabel}
      onClick={onToggle}
      title="Tampilkan simulasi data contoh untuk melihat preview multi-brand / 16 outlet"
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-semibold transition-colors cursor-pointer ${
        active
          ? "bg-[var(--warnbg)] text-[var(--warn)] border-[#8E8A22]/60"
          : "bg-[var(--bg)] text-[var(--mut)] border-[var(--line)] hover:text-[var(--ink)] hover:border-[var(--brand)]/40"
      }`}
    >
      <FlaskConical size={11} aria-hidden="true" />
      <span>{active ? "Simulasi" : "Preview"}</span>
    </button>
  );
}

function ComparisonCardShell({
  icon,
  title,
  periodLabel,
  toggleLabel,
  toggleChecked,
  onToggle,
  extraControls,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  periodLabel?: string;
  toggleLabel: string;
  toggleChecked: boolean;
  onToggle: () => void;
  extraControls?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div
      className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] px-5 py-[18px] min-w-0 flex flex-col h-full"
      style={{ boxShadow: "var(--sh)" }}
    >
      <div className="flex flex-wrap items-start justify-between gap-2.5 mb-3">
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
        <div className="flex flex-wrap items-center gap-2">
          {extraControls}
          <SwitchToggle
            label={toggleLabel}
            checked={toggleChecked}
            onToggle={onToggle}
          />
        </div>
      </div>
      {children}
    </div>
  );
}

interface BrandDonutDatum {
  brandId: string;
  name: string;
  value: number;
  sharePct: number;
  omzet: number;
  txCount: number;
  memberCount: number;
  fill: string;
}

function BrandDonutTooltip({
  active,
  payload,
  metric,
}: {
  active?: boolean;
  payload?: Array<{ payload: BrandDonutDatum }>;
  metric: ComparisonMetric;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0].payload;
  const metricLabel = getMetricLabel(metric);

  return (
    <div
      className="rounded-[12px] border border-[var(--line)] bg-[var(--side)] text-white px-3.5 py-2.5 text-[12px] shadow-md min-w-[190px]"
      style={{ boxShadow: "var(--sh)" }}
    >
      <div className="font-semibold text-[#EEF6F0] mb-1.5">{item.name}</div>
      <div className="flex items-center justify-between gap-4 tabular-nums">
        <span className="text-[#B8D2C0]">{metricLabel}</span>
        <span className="font-bold text-white">
          {formatMetricValue(metric, item.value)} ({formatSharePctLabel(item.sharePct)}%)
        </span>
      </div>
      {metric !== "omzet" && (
        <div className="flex items-center justify-between gap-4 tabular-nums mt-0.5">
          <span className="text-[#B8D2C0]">Omzet</span>
          <span className="font-medium text-[#DDF3E4]">
            {formatRupiah(item.omzet)}
          </span>
        </div>
      )}
      {metric !== "txCount" && (
        <div className="flex items-center justify-between gap-4 tabular-nums mt-0.5">
          <span className="text-[#B8D2C0]">Transaksi</span>
          <span className="font-medium text-[#DDF3E4]">
            {item.txCount.toLocaleString("id-ID")} tx
          </span>
        </div>
      )}
      {metric !== "memberCount" && (
        <div className="flex items-center justify-between gap-4 tabular-nums mt-0.5">
          <span className="text-[#B8D2C0]">Member</span>
          <span className="font-medium text-[#DDF3E4]">
            {item.memberCount.toLocaleString("id-ID")}
          </span>
        </div>
      )}
    </div>
  );
}

/**
 * Panel "Perbandingan antar brand" — Donut Chart + Compact Legend (split 2 kolom).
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
  const [previewMock, setPreviewMock] = useState(false);

  const sourceItems: BrandComparisonItem[] = useMemo(
    () => (previewMock ? [...MOCK_BRAND_COMPARISONS] : items),
    [previewMock, items]
  );

  const visibleItems = useMemo(() => {
    const filtered = onlyActive
      ? sourceItems.filter((b) => b.isActive)
      : sourceItems;
    return sortComparisonItems(filtered, metric);
  }, [sourceItems, onlyActive, metric]);

  const hiddenInactiveCount = useMemo(
    () => (onlyActive ? sourceItems.filter((b) => !b.isActive).length : 0),
    [sourceItems, onlyActive]
  );

  const metricLabel = getMetricLabel(metric);
  const groupTotal = computeComparisonTotal(visibleItems, metric);
  const centerValueText = formatCompactComparisonCenterValue(metric, groupTotal);

  const donutData: BrandDonutDatum[] = useMemo(() => {
    return visibleItems
      .map((b, idx) => {
        const value = getComparisonMetricValue(b, metric);
        const sharePct = computeSharePct(value, groupTotal);
        const tone = getBrandSliceTone(idx, value > 0);
        return {
          brandId: b.brandId,
          name: b.brandName,
          value,
          sharePct,
          omzet: b.omzet,
          txCount: b.txCount,
          memberCount: b.memberCount,
          fill: tone.fill,
        };
      })
      .filter((d) => d.value > 0);
  }, [visibleItems, metric, groupTotal]);

  const activeBrandCount = useMemo(
    () => sourceItems.filter((b) => b.isActive).length,
    [sourceItems]
  );

  const isSingleBrandFallback = visibleItems.length === 1;
  const singleBrand = isSingleBrandFallback ? visibleItems[0] : null;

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
      periodLabel={
        previewMock
          ? `${periodLabel ? `${periodLabel} · ` : ""}Simulasi 5 brand`
          : periodLabel
      }
      toggleLabel="Hanya brand aktif"
      toggleChecked={onlyActive}
      onToggle={() => setOnlyActive((v) => !v)}
      extraControls={
        <PreviewSimToggle
          active={previewMock}
          onToggle={() => setPreviewMock((v) => !v)}
          ariaLabel="Aktifkan preview simulasi 5 brand"
        />
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-4 border-b border-[var(--line)]">
        <ComparisonMetricSelector
          value={metric}
          onChange={setMetric}
          ariaLabel="Filter metrik perbandingan antar brand"
        />
        <span className="text-[12.5px] text-[var(--mut)] tabular-nums">
          Total {metricLabel}:{" "}
          <strong className="font-bold text-[var(--ink)]">
            {formatMetricValue(metric, groupTotal)}
          </strong>
        </span>
      </div>

      {visibleItems.length === 0 ? (
        <div className="flex-1 flex items-center justify-center">
          <EmptyState
            icon={<Store size={22} />}
            title="Belum ada brand aktif ditampilkan"
            description="Matikan filter 'Hanya brand aktif' untuk melihat semua brand."
          />
        </div>
      ) : (
        <div className="flex-1 flex flex-col justify-between gap-3">
          <div className="grid grid-cols-1 md:grid-cols-[215px_minmax(0,1fr)] items-center gap-5 flex-1">
            {/* Donut Chart (Kiri) */}
            <div className="relative h-[215px] w-full max-w-[220px] mx-auto">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  {donutData.length > 0 && groupTotal > 0 ? (
                    <>
                      <Pie
                        data={donutData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={64}
                        outerRadius={92}
                        paddingAngle={donutData.length > 1 ? 2 : 0}
                        startAngle={90}
                        endAngle={-270}
                        stroke={donutData.length > 1 ? "#FFFFFF" : "none"}
                        strokeWidth={donutData.length > 1 ? 2 : 0}
                        isAnimationActive={false}
                      >
                        {donutData.map((entry) => (
                          <Cell key={entry.brandId} fill={entry.fill} />
                        ))}
                      </Pie>
                      <Tooltip
                        content={<BrandDonutTooltip metric={metric} />}
                      />
                    </>
                  ) : (
                    <Pie
                      data={[{ name: "Kosong", value: 1 }]}
                      dataKey="value"
                      cx="50%"
                      cy="50%"
                      innerRadius={64}
                      outerRadius={92}
                      startAngle={90}
                      endAngle={-270}
                      stroke="none"
                      isAnimationActive={false}
                    >
                      <Cell fill="#E2EAE4" />
                    </Pie>
                  )}
                </PieChart>
              </ResponsiveContainer>

              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-6">
                <span className="text-[11px] font-medium text-[var(--mut)] leading-tight">
                  Total {metricLabel}
                </span>
                <span
                  className="text-[20px] font-bold tracking-[-0.025em] text-[var(--ink)] tabular-nums leading-tight mt-0.5 truncate max-w-full"
                  title={formatMetricValue(metric, groupTotal)}
                >
                  {centerValueText}
                </span>
                <span className="text-[11px] font-medium text-[var(--brand)] mt-0.5">
                  {previewMock
                    ? "+12,4% vs mgg lalu"
                    : `${activeBrandCount}/${sourceItems.length} brand aktif`}
                </span>
              </div>
            </div>

            {/* Compact Legend Peringkat (Kanan) */}
            <div className="min-w-0 flex flex-col justify-center">
              <ol
                aria-label="Legenda peringkat perbandingan brand"
                className="divide-y divide-[var(--line)]"
              >
                {visibleItems.map((b, idx) => {
                  const value = getComparisonMetricValue(b, metric);
                  const sharePct = computeSharePct(value, groupTotal);
                  const sharePctLabel = formatSharePctLabel(sharePct);
                  const tone = getBrandSliceTone(idx, value > 0);

                  return (
                    <li
                      key={b.brandId}
                      className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="inline-flex items-center justify-center h-5 min-w-[26px] px-1.5 rounded-full text-[11px] font-bold tabular-nums shrink-0"
                            style={{
                              backgroundColor: tone.badgeBg,
                              color: tone.badgeText,
                            }}
                          >
                            #{idx + 1}
                          </span>
                          <span
                            className="text-[13.5px] font-semibold text-[var(--ink)] truncate"
                            title={b.brandName}
                          >
                            {b.brandName}
                          </span>
                          {!b.isActive && (
                            <StatusPill variant="neutral">Tahap 2</StatusPill>
                          )}
                        </div>
                        <div className="mt-0.5 pl-[34px] text-[12px] text-[var(--mut)] tabular-nums">
                          <span className="font-semibold text-[var(--brand)]">
                            {sharePctLabel}%
                          </span>{" "}
                          <span aria-hidden="true">·</span>{" "}
                          <span>{formatMetricValue(metric, value)}</span>
                        </div>
                      </div>

                      {b.logoUrl && (
                        <span className="w-8 h-8 rounded-[8px] bg-white border border-[var(--line)] p-0.5 flex items-center justify-center shrink-0 overflow-hidden">
                          <Image
                            src={b.logoUrl}
                            alt={b.brandName}
                            width={26}
                            height={26}
                            className="object-contain w-full h-full"
                          />
                        </span>
                      )}
                    </li>
                  );
                })}
              </ol>

              {/* Ringkasan metrik seimbang saat hanya 1 brand aktif (100%) */}
              {singleBrand && (
                <dl className="grid grid-cols-3 gap-2 mt-3.5 pt-3 border-t border-[var(--line)]">
                  <div className="rounded-[10px] bg-[#F7FAF7] border border-[#DCE4DC] px-2.5 py-2 min-w-0">
                    <dt className="text-[11px] text-[var(--mut)]">Transaksi</dt>
                    <dd className="text-[13.5px] font-bold text-[var(--ink)] tabular-nums mt-0.5">
                      {singleBrand.txCount.toLocaleString("id-ID")} tx
                    </dd>
                  </div>
                  <div className="rounded-[10px] bg-[#F7FAF7] border border-[#DCE4DC] px-2.5 py-2 min-w-0">
                    <dt className="text-[11px] text-[var(--mut)]">Member</dt>
                    <dd className="text-[13.5px] font-bold text-[var(--ink)] tabular-nums mt-0.5">
                      {singleBrand.memberCount.toLocaleString("id-ID")}
                    </dd>
                  </div>
                  <div className="rounded-[10px] bg-[#F7FAF7] border border-[#DCE4DC] px-2.5 py-2 min-w-0">
                    <dt className="text-[11px] text-[var(--mut)] truncate">
                      Rata-rata / tx
                    </dt>
                    <dd className="text-[13.5px] font-bold text-[var(--ink)] tabular-nums mt-0.5 truncate">
                      {formatRupiah(
                        computeAvgBasket(singleBrand.omzet, singleBrand.txCount)
                      )}
                    </dd>
                  </div>
                </dl>
              )}

              {hiddenInactiveCount > 0 && (
                <p className="text-[11.5px] text-[var(--mut)] mt-3 pt-2 border-t border-[var(--line)]">
                  {hiddenInactiveCount} brand Tahap 2 disembunyikan.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </ComparisonCardShell>
  );
}

/**
 * Panel "Perbandingan antar outlet (16)" — Horizontal Bar Chart (Top 5 / Bottom 5 / Semua).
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
  const [rankScope, setRankScope] = useState<OutletRankScope>("top5");
  const [previewMock, setPreviewMock] = useState(false);

  const sourceItems: OutletComparisonItem[] = useMemo(
    () => (previewMock ? [...MOCK_OUTLET_COMPARISONS] : items),
    [previewMock, items]
  );

  const visibleItems = useMemo(() => {
    const filtered = filterVisibleOutletComparisons(
      sourceItems,
      onlyActive,
      previewMock ? undefined : selectedBranchId
    );
    return sortComparisonItems(filtered, metric);
  }, [sourceItems, onlyActive, previewMock, selectedBranchId, metric]);

  const displayedOutlets = useMemo(
    () => sliceOutletsByRankScope(visibleItems, rankScope),
    [visibleItems, rankScope]
  );

  const metricLabel = getMetricLabel(metric);
  const groupTotal = computeComparisonTotal(visibleItems, metric);
  const maxVisibleMetricValue =
    visibleItems.length > 0
      ? getComparisonMetricValue(visibleItems[0], metric)
      : 0;

  const titleText = `Perbandingan antar outlet (${visibleItems.length}${
    onlyActive && visibleItems.length !== sourceItems.length
      ? `/${sourceItems.length}`
      : ""
  })`;

  const isShowingFullAll = !onlyActive && rankScope === "all";
  const singleOutlet =
    displayedOutlets.length === 1 ? displayedOutlets[0].item : null;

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
      periodLabel={
        previewMock
          ? `${periodLabel ? `${periodLabel} · ` : ""}Simulasi 16 outlet`
          : periodLabel
      }
      toggleLabel="Hanya outlet aktif"
      toggleChecked={onlyActive}
      onToggle={() => setOnlyActive((v) => !v)}
      extraControls={
        <PreviewSimToggle
          active={previewMock}
          onToggle={() => setPreviewMock((v) => !v)}
          ariaLabel="Aktifkan preview simulasi 16 outlet"
        />
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3.5 border-b border-[var(--line)]">
        <ComparisonMetricSelector
          value={metric}
          onChange={setMetric}
          ariaLabel="Filter metrik perbandingan antar outlet"
        />

        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="group"
            aria-label="Filter urutan peringkat outlet"
            className="inline-flex items-center bg-[var(--bg)] border border-[var(--line)] rounded-[10px] p-[3px] gap-0.5"
          >
            {RANK_SCOPE_OPTIONS.map((opt) => {
              const active = opt.value === rankScope;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setRankScope(opt.value)}
                  className={`px-2 py-0.5 rounded-[7px] text-[11.5px] font-semibold transition-colors cursor-pointer ${
                    active
                      ? "bg-[var(--card)] text-[var(--ink)] shadow-xs"
                      : "text-[var(--mut)] hover:text-[var(--ink)]"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <span className="text-[12.5px] text-[var(--mut)] tabular-nums">
            Total {metricLabel}:{" "}
            <strong className="font-bold text-[var(--ink)]">
              {formatMetricValue(metric, groupTotal)}
            </strong>
          </span>
        </div>
      </div>

      {displayedOutlets.length === 0 ? (
        <div className="flex-1 flex items-center justify-center">
          <EmptyState
            icon={<Store size={22} />}
            title="Tidak ada outlet aktif pada filter ini"
            description="Matikan filter 'Hanya outlet aktif' untuk melihat outlet berstatus nonaktif."
          />
        </div>
      ) : (
        <div className="flex-1 flex flex-col justify-between gap-3">
          <div className="space-y-3.5">
            <ol
              aria-label="Grafik batang horizontal perbandingan outlet"
              className={`space-y-3 ${
                rankScope === "all"
                  ? "max-h-[300px] overflow-y-auto pr-1"
                  : ""
              }`}
            >
              {displayedOutlets.map(({ item: o, rank }) => {
                const value = getComparisonMetricValue(o, metric);
                const sharePct = computeSharePct(value, groupTotal);
                const sharePctLabel = formatSharePctLabel(sharePct);
                const barWidthPct = computeBarRelativePct(
                  value,
                  maxVisibleMetricValue
                );
                const barColor = getOutletBarFill(rank, value > 0);
                const isSelected = !previewMock && selectedBranchId === o.branchId;

                const rowContent = (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[12px] font-bold text-[var(--mut)] tabular-nums shrink-0">
                          #{rank}
                        </span>
                        {o.brandLogoUrl && (
                          <span className="w-5 h-5 rounded-[5px] bg-white border border-[var(--line)] p-0.5 flex items-center justify-center shrink-0 overflow-hidden">
                            <Image
                              src={o.brandLogoUrl}
                              alt={o.brandName}
                              width={16}
                              height={16}
                              className="object-contain w-full h-full"
                            />
                          </span>
                        )}
                        <span
                          className="text-[13px] font-semibold text-[var(--ink)] truncate"
                          title={`${o.branchName} — ${o.brandName}`}
                        >
                          {o.branchName}
                        </span>
                        {!o.isActive && (
                          <StatusPill variant="neutral">Nonaktif</StatusPill>
                        )}
                      </div>

                      <div className="text-[12.5px] font-semibold text-[var(--ink)] tabular-nums shrink-0">
                        {formatMetricValue(metric, value)}
                        <span
                          className="mx-1 text-[var(--mut)]"
                          aria-hidden="true"
                        >
                          ·
                        </span>
                        <span className="text-[var(--brand)]">
                          {sharePctLabel}%
                        </span>
                      </div>
                    </div>

                    <div
                      role="progressbar"
                      aria-valuenow={Math.round(sharePct)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`${o.branchName}: ${formatMetricValue(metric, value)} (${sharePctLabel}%)`}
                      className="h-3 w-full rounded-full bg-[#EFF3EE] overflow-hidden"
                    >
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${barWidthPct}%`,
                          backgroundColor: barColor,
                        }}
                      />
                    </div>
                  </div>
                );

                return (
                  <li key={o.branchId}>
                    {onSelectOutlet && !previewMock ? (
                      <button
                        type="button"
                        onClick={() => onSelectOutlet(o.brandId, o.branchId)}
                        className={`w-full text-left rounded-[10px] px-2 py-1.5 -mx-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] ${
                          isSelected
                            ? "bg-[var(--mint)]/60"
                            : "hover:bg-[var(--in)]/65"
                        }`}
                      >
                        {rowContent}
                      </button>
                    ) : (
                      <div className="py-0.5">{rowContent}</div>
                    )}
                  </li>
                );
              })}
            </ol>

            {/* Ringkasan metrik seimbang saat hanya 1 outlet aktif (100%) */}
            {singleOutlet && (
              <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-3 border-t border-[var(--line)]">
                <div className="rounded-[10px] bg-[#F7FAF7] border border-[#DCE4DC] px-2.5 py-2 min-w-0">
                  <dt className="text-[11px] text-[var(--mut)]">Transaksi</dt>
                  <dd className="text-[13.5px] font-bold text-[var(--ink)] tabular-nums mt-0.5">
                    {singleOutlet.txCount.toLocaleString("id-ID")} tx
                  </dd>
                </div>
                <div className="rounded-[10px] bg-[#F7FAF7] border border-[#DCE4DC] px-2.5 py-2 min-w-0">
                  <dt className="text-[11px] text-[var(--mut)]">Member</dt>
                  <dd className="text-[13.5px] font-bold text-[var(--ink)] tabular-nums mt-0.5">
                    {singleOutlet.memberCount.toLocaleString("id-ID")}
                  </dd>
                </div>
                <div className="rounded-[10px] bg-[#F7FAF7] border border-[#DCE4DC] px-2.5 py-2 min-w-0">
                  <dt className="text-[11px] text-[var(--mut)] truncate">
                    Rata-rata / tx
                  </dt>
                  <dd className="text-[13.5px] font-bold text-[var(--ink)] tabular-nums mt-0.5 truncate">
                    {formatRupiah(
                      computeAvgBasket(singleOutlet.omzet, singleOutlet.txCount)
                    )}
                  </dd>
                </div>
                <div className="rounded-[10px] bg-[#F7FAF7] border border-[#DCE4DC] px-2.5 py-2 min-w-0">
                  <dt className="text-[11px] text-[var(--mut)]">Poin Terbit</dt>
                  <dd className="text-[13.5px] font-bold text-[var(--brand)] tabular-nums mt-0.5">
                    {singleOutlet.pointsEarned.toLocaleString("id-ID")} poin
                  </dd>
                </div>
              </dl>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              if (isShowingFullAll) {
                setOnlyActive(true);
                setRankScope("top5");
              } else {
                setOnlyActive(false);
                setRankScope("all");
              }
            }}
            className="w-full rounded-[12px] border border-[var(--line)] bg-[var(--card)] hover:bg-[var(--in)]/70 px-3.5 py-2 text-[12px] font-medium text-[var(--mut)] hover:text-[var(--ink)] flex items-center justify-center gap-1 transition-colors cursor-pointer"
          >
            {isShowingFullAll ? (
              <>
                <span>Menampilkan semua {sourceItems.length} outlet</span>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-[var(--brand)]">
                  Ringkas ke Top 5
                </span>
              </>
            ) : (
              <>
                <span>
                  Menampilkan {displayedOutlets.length} dari {sourceItems.length} outlet
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-[var(--ink)]">
                  Lihat semua {sourceItems.length} outlet →
                </span>
              </>
            )}
          </button>
        </div>
      )}
    </ComparisonCardShell>
  );
}
