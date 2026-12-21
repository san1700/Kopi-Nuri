"use client";

import React, { useId } from "react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from "recharts";
import { formatRupiah } from "@/lib/format";
import {
  formatChartAxisRupiah,
  formatCompactRupiah,
  computeProportions,
} from "@/lib/dashboard-metrics";

/**
 * Sparkline SVG ringan tanpa dependensi chart eksternal.
 * Aman terhadap array kosong atau semua nilai identik (termasuk 0).
 */
export function MiniSparkline({
  data,
  ariaLabel,
  strokeColor = "var(--brand)",
  flatStrokeColor,
  width = 60,
  height = 28,
}: {
  data: number[];
  ariaLabel: string;
  strokeColor?: string;
  flatStrokeColor?: string;
  width?: number;
  height?: number;
}) {
  const gradId = useId();
  const safeValues = data.length > 0 ? data.map((v) => (Number.isFinite(v) ? v : 0)) : [0, 0];
  const points = safeValues.length === 1 ? [safeValues[0], safeValues[0]] : safeValues;

  const padX = 3;
  const padY = 4;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const minVal = Math.min(...points);
  const maxVal = Math.max(...points);
  const range = maxVal - minVal;

  const coords = points.map((val, idx) => {
    const x = padX + (idx / (points.length - 1)) * innerW;
    const y =
      range === 0
        ? padY + innerH * 0.55
        : padY + innerH - ((val - minVal) / range) * innerH;
    return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
  });

  const linePath = coords
    .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`)
    .join(" ");
  const areaPath = `${linePath} L ${coords[coords.length - 1].x} ${height} L ${coords[0].x} ${height} Z`;
  const last = coords[coords.length - 1];
  const hasVariation = range > 0;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={ariaLabel}
      className="shrink-0 overflow-visible"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={strokeColor} stopOpacity={hasVariation ? 0.24 : 0.08} />
          <stop offset="100%" stopColor={strokeColor} stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gradId})`} />
      <path
        d={linePath}
        fill="none"
        stroke={hasVariation ? strokeColor : (flatStrokeColor ?? "var(--mut)")}
        strokeOpacity={hasVariation ? 1 : flatStrokeColor ? 0.85 : 0.45}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle
        cx={last.x}
        cy={last.y}
        r={2.5}
        fill={hasVariation ? strokeColor : "var(--mut)"}
        stroke="var(--card)"
        strokeWidth={1.25}
      />
    </svg>
  );
}

/**
 * Donut / Progress Gauge mini untuk menampilkan Redemption Rate (%).
 * Nilai arc dibatasi 0–100% agar tidak overflow meski poin ditukar > saldo beredar.
 */
export function MiniDonutGauge({
  percentage,
  ariaLabel,
  size = 50,
  strokeWidth = 5,
}: {
  percentage: number;
  ariaLabel: string;
  size?: number;
  strokeWidth?: number;
}) {
  const safePct = Number.isFinite(percentage) && percentage > 0 ? percentage : 0;
  const clampedArc = Math.min(Math.max(safePct, 0), 100);

  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clampedArc / 100) * circumference;

  const displayPct =
    safePct >= 100 ? `${Math.round(safePct)}%` : `${safePct.toFixed(1)}%`;

  return (
    <div
      className="relative shrink-0 inline-flex items-center justify-center"
      style={{ width: size, height: size }}
      role="img"
      aria-label={ariaLabel}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--line)"
          strokeWidth={strokeWidth}
        />
        {clampedArc > 0 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--brand)"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
          />
        )}
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-[10px] font-semibold tabular-nums text-[var(--ink)] tracking-[-0.02em]">
        {displayPct}
      </span>
    </div>
  );
}

export interface StackedSegment {
  key: string;
  label: string;
  value: number;
  colorClass: string;
  dotClass: string;
}

/**
 * 100% Horizontal Stacked Bar dengan track netral saat total seluruh segmen = 0.
 */
export function HorizontalStackedBar({
  segments,
  heightClass = "h-2",
  trackClassName = "bg-[var(--line)]/75",
  ariaLabel,
}: {
  segments: StackedSegment[];
  heightClass?: string;
  trackClassName?: string;
  ariaLabel: string;
}) {
  const total = segments.reduce((sum, s) => sum + Math.max(0, s.value), 0);
  const pcts = computeProportions(segments.map((s) => s.value));

  return (
    <div
      role="img"
      aria-label={ariaLabel}
      className={`w-full ${heightClass} rounded-full ${trackClassName} overflow-hidden flex`}
    >
      {total > 0 &&
        segments.map((seg, idx) => {
          const pct = pcts[idx] ?? 0;
          if (pct <= 0) return null;
          return (
            <div
              key={seg.key}
              className={`${seg.colorClass} h-full transition-all duration-300`}
              style={{ width: `${pct}%` }}
              title={`${seg.label}: ${pct.toFixed(1)}%`}
            />
          );
        })}
    </div>
  );
}

export interface OmzetChartPoint {
  dateKey: string;
  label: string;
  fullDateLabel?: string;
  omzet: number;
  transaksi: number;
  poin: number;
}

interface CustomOmzetTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: OmzetChartPoint }>;
}

function CustomOmzetTooltip({ active, payload }: CustomOmzetTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0].payload;
  return (
    <div
      className="rounded-[12px] border border-[var(--line)] bg-[var(--side)] text-white px-3 py-2 text-[12px] shadow-md"
      style={{ boxShadow: "var(--sh)" }}
    >
      <div className="font-semibold text-[#EEF6F0] mb-1">
        {item.fullDateLabel || item.label}
      </div>
      <div className="flex items-center justify-between gap-4 tabular-nums">
        <span className="text-[#B8D2C0]">Omzet</span>
        <span className="font-bold text-white">{formatRupiah(item.omzet)}</span>
      </div>
      <div className="flex items-center justify-between gap-4 tabular-nums mt-0.5">
        <span className="text-[#B8D2C0]">Transaksi</span>
        <span className="font-medium text-[#DDF3E4]">{item.transaksi}x</span>
      </div>
      <div className="flex items-center justify-between gap-4 tabular-nums mt-0.5">
        <span className="text-[#B8D2C0]">Poin masuk</span>
        <span className="font-medium text-[#DDF3E4]">+{item.poin.toLocaleString("id-ID")}</span>
      </div>
    </div>
  );
}

/**
 * Smooth Spline Area/Line Chart Omzet 7 hari terakhir dengan peak dot,
 * reference line rata-rata, dan tooltip detail (Omzet, Transaksi, Poin masuk).
 */
export function OmzetSplineChart({
  data,
  avgOmzet,
  peakDateKey,
}: {
  data: OmzetChartPoint[];
  avgOmzet: number;
  peakDateKey?: string;
}) {
  const gradId = useId();

  return (
    <div className="h-[220px] sm:h-[260px] w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <AreaChart
          data={data}
          margin={{ top: 18, right: 16, left: 0, bottom: 0 }}
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart)" stopOpacity={0.28} />
              <stop offset="100%" stopColor="var(--chart)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="4 5" vertical={false} stroke="var(--line)" />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: "var(--mut)" }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            width={48}
            tick={{ fontSize: 11, fill: "var(--mut)" }}
            axisLine={false}
            tickLine={false}
            tickFormatter={(v: number) => formatChartAxisRupiah(v)}
          />
          <Tooltip content={<CustomOmzetTooltip />} />
          {avgOmzet > 0 && (
            <ReferenceLine
              y={avgOmzet}
              stroke="var(--olive)"
              strokeDasharray="5 4"
              strokeWidth={1.5}
              label={{
                value: `Rata-rata: ${formatCompactRupiah(avgOmzet)}`,
                position: "insideTopRight",
                fill: "var(--warn)",
                fontSize: 11,
                fontWeight: 600,
              }}
            />
          )}
          <Area
            type="monotone"
            dataKey="omzet"
            stroke="var(--chart)"
            strokeWidth={3}
            fill={`url(#${gradId})`}
            dot={(props) => {
              const { cx, cy, payload } = props as {
                cx?: number;
                cy?: number;
                payload?: { dateKey?: string };
              };
              if (
                cx === undefined ||
                cy === undefined ||
                !peakDateKey ||
                payload?.dateKey !== peakDateKey
              ) {
                return <g key={payload?.dateKey ?? "dot"} />;
              }
              return (
                <circle
                  key={`peak-${payload.dateKey}`}
                  cx={cx}
                  cy={cy}
                  r={7}
                  fill="#F2506A"
                  stroke="var(--card)"
                  strokeWidth={3}
                />
              );
            }}
            activeDot={{
              r: 6,
              fill: "var(--chart)",
              stroke: "var(--card)",
              strokeWidth: 2,
            }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export interface MemberTxChartPoint {
  bucketKey: string;
  label: string;
  fullDateLabel?: string;
  omzet: number;
  transaksi: number;
  poin: number;
}

interface CustomMemberTxTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: MemberTxChartPoint }>;
}

function CustomMemberTxTooltip({ active, payload }: CustomMemberTxTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0].payload;
  return (
    <div
      className="rounded-[12px] border border-[var(--line)] bg-[var(--side)] text-white px-3 py-2 text-[12px] shadow-md"
      style={{ boxShadow: "var(--sh)" }}
    >
      <div className="font-semibold text-[#EEF6F0] mb-1">
        {item.fullDateLabel || item.label}
      </div>
      <div className="flex items-center justify-between gap-4 tabular-nums">
        <span className="text-[#B8D2C0]">Transaksi Member</span>
        <span className="font-bold text-white">
          {item.transaksi.toLocaleString("id-ID")} transaksi
        </span>
      </div>
      <div className="flex items-center justify-between gap-4 tabular-nums mt-0.5">
        <span className="text-[#B8D2C0]">Total belanja</span>
        <span className="font-medium text-[#DDF3E4]">{formatRupiah(item.omzet)}</span>
      </div>
      <div className="flex items-center justify-between gap-4 tabular-nums mt-0.5">
        <span className="text-[#B8D2C0]">Poin masuk</span>
        <span className="font-medium text-[#DDF3E4]">
          +{item.poin.toLocaleString("id-ID")}
        </span>
      </div>
    </div>
  );
}

/**
 * Tren Transaksi Member outlet SM mengikuti filter periode terpadu (WIB),
 * dengan jumlah transaksi sebagai metrik utama dan nominal Rp & poin di tooltip.
 */
export function MemberTxSplineChart({
  data,
  avgTx,
  peakBucketKey,
}: {
  data: MemberTxChartPoint[];
  avgTx: number;
  peakBucketKey?: string;
}) {
  const gradId = useId();

  return (
    <div className="h-[220px] sm:h-[260px] w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <AreaChart data={data} margin={{ top: 18, right: 16, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart)" stopOpacity={0.28} />
              <stop offset="100%" stopColor="var(--chart)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="4 5" vertical={false} stroke="var(--line)" />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: "var(--mut)" }}
            axisLine={false}
            tickLine={false}
            minTickGap={16}
          />
          <YAxis
            width={40}
            allowDecimals={false}
            tick={{ fontSize: 11, fill: "var(--mut)" }}
            axisLine={false}
            tickLine={false}
            tickFormatter={(v: number) => `${v}`}
          />
          <Tooltip content={<CustomMemberTxTooltip />} />
          {avgTx > 0 && (
            <ReferenceLine
              y={avgTx}
              stroke="var(--olive)"
              strokeDasharray="5 4"
              strokeWidth={1.5}
              label={{
                value: `Rata-rata: ${avgTx.toLocaleString("id-ID")} tx`,
                position: "insideTopRight",
                fill: "var(--warn)",
                fontSize: 11,
                fontWeight: 600,
              }}
            />
          )}
          <Area
            type="monotone"
            dataKey="transaksi"
            stroke="var(--chart)"
            strokeWidth={3}
            fill={`url(#${gradId})`}
            dot={(props) => {
              const { cx, cy, payload } = props as {
                cx?: number;
                cy?: number;
                payload?: { bucketKey?: string };
              };
              if (
                cx === undefined ||
                cy === undefined ||
                !peakBucketKey ||
                payload?.bucketKey !== peakBucketKey
              ) {
                return <g key={payload?.bucketKey ?? "dot"} />;
              }
              return (
                <circle
                  key={`peak-${payload.bucketKey}`}
                  cx={cx}
                  cy={cy}
                  r={7}
                  fill="#F2506A"
                  stroke="var(--card)"
                  strokeWidth={3}
                />
              );
            }}
            activeDot={{
              r: 6,
              fill: "var(--chart)",
              stroke: "var(--card)",
              strokeWidth: 2,
            }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export interface ComparisonChartDatum {
  id: string;
  name: string;
  isActive: boolean;
  txCount: number;
  omzet: number;
  pointsEarned: number;
  memberCount: number;
}

interface CustomComparisonTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: ComparisonChartDatum }>;
  entityLabel: string;
}

function CustomComparisonTooltip({
  active,
  payload,
  entityLabel,
}: CustomComparisonTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0].payload;
  return (
    <div
      className="rounded-[12px] border border-[var(--line)] bg-[var(--side)] text-white px-3.5 py-2.5 text-[12px] shadow-md min-w-[180px] max-w-[260px] sm:max-w-none"
      style={{ boxShadow: "var(--sh)" }}
    >
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <span className="font-semibold text-[#EEF6F0]">{item.name}</span>
        <span className="text-[10.5px] px-1.5 py-0.5 rounded bg-white/10 text-[#DDF3E4]">
          {item.isActive ? "Aktif" : "Nonaktif"}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4 tabular-nums">
        <span className="text-[#B8D2C0]">Transaksi Member</span>
        <span className="font-bold text-white">
          {item.txCount.toLocaleString("id-ID")} tx
        </span>
      </div>
      <div className="flex items-center justify-between gap-4 tabular-nums mt-0.5">
        <span className="text-[#B8D2C0]">Total belanja</span>
        <span className="font-medium text-[#DDF3E4]">{formatRupiah(item.omzet)}</span>
      </div>
      <div className="flex items-center justify-between gap-4 tabular-nums mt-0.5">
        <span className="text-[#B8D2C0]">Poin masuk</span>
        <span className="font-medium text-[#DDF3E4]">
          +{item.pointsEarned.toLocaleString("id-ID")}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4 tabular-nums mt-0.5 pt-1 border-t border-white/10">
        <span className="text-[#B8D2C0]">Member {entityLabel.toLowerCase()}</span>
        <span className="font-medium text-[#DDF3E4]">
          {item.memberCount.toLocaleString("id-ID")}
        </span>
      </div>
    </div>
  );
}

function formatCompactCount(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "0";
  if (value >= 1_000_000) {
    const scaled = Number((value / 1_000_000).toFixed(1));
    return `${scaled.toLocaleString("id-ID", { maximumFractionDigits: 1 })} jt`;
  }
  if (value >= 1_000) {
    const scaled = Number((value / 1_000).toFixed(1));
    return `${scaled.toLocaleString("id-ID", { maximumFractionDigits: 1 })} rb`;
  }
  return value.toLocaleString("id-ID");
}

function splitAxisLabel(label: string): [string, string?] {
  const words = label.trim().split(/\s+/).filter(Boolean);
  if (words.length <= 1) return [label.trim()];
  if (words.length === 2) return [words[0], words[1]];
  const splitIdx = Math.ceil(words.length / 2);
  const first = words.slice(0, splitIdx).join(" ");
  const second = words.slice(splitIdx).join(" ");
  return [
    first.length > 16 ? `${first.slice(0, 15)}…` : first,
    second.length > 16 ? `${second.slice(0, 15)}…` : second,
  ];
}

function ComparisonXAxisTick({
  x = 0,
  y = 0,
  payload,
}: {
  x?: number;
  y?: number;
  payload?: { value?: string };
}) {
  const raw = payload?.value ?? "";
  const [line1, line2] = splitAxisLabel(raw);
  return (
    <g transform={`translate(${x},${y})`}>
      <text
        x={0}
        y={14}
        textAnchor="middle"
        fill="var(--mut)"
        fontSize={11.5}
        fontWeight={500}
      >
        <tspan x={0} dy={0}>
          {line1}
        </tspan>
        {line2 && (
          <tspan x={0} dy={15}>
            {line2}
          </tspan>
        )}
      </text>
    </g>
  );
}

/**
 * Grafik Batang Vertikal Berpasangan (Gaya Kapsul) Perbandingan Brand / Outlet untuk GM:
 * menampilkan Transaksi Member (hijau cerah) & Member (hijau tua) berdiri sejajar per entitas,
 * dengan detail Rp belanja & poin masuk pada tooltip.
 */
export function BrandOutletComparisonChart({
  data,
  entityLabel,
}: {
  data: ComparisonChartDatum[];
  entityLabel: "Brand" | "Outlet";
}) {
  const needsHorizontalScroll = data.length > 3;
  const minChartWidth = needsHorizontalScroll
    ? `${Math.max(data.length * 84, 380)}px`
    : undefined;
  const memberLegendLabel = `Member ${entityLabel}`;

  return (
    <div className="w-full min-w-0">
      <div
        className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mb-2.5 text-[12px] font-medium text-[var(--mut)]"
        aria-label={`Legenda grafik perbandingan ${entityLabel.toLowerCase()}`}
      >
        <span className="inline-flex items-center gap-2">
          <span
            aria-hidden="true"
            className="w-2.5 h-2.5 rounded-full bg-[#14A44D] shrink-0"
          />
          <span>Transaksi Member</span>
        </span>
        <span className="inline-flex items-center gap-2">
          <span
            aria-hidden="true"
            className="w-2.5 h-2.5 rounded-full bg-[#0B3B1E] shrink-0"
          />
          <span>{memberLegendLabel}</span>
        </span>
      </div>

      <div className="w-full overflow-x-auto pb-1">
        <div
          style={{ minWidth: minChartWidth }}
          className="w-full min-w-0 h-[225px] sm:h-[268px]"
        >
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <BarChart
              data={data}
              margin={{ top: 10, right: 12, left: -6, bottom: 38 }}
              barGap={6}
              barCategoryGap="24%"
            >
              <XAxis
                dataKey="name"
                interval={0}
                axisLine={false}
                tickLine={false}
                tick={<ComparisonXAxisTick />}
              />
              <YAxis
                width={42}
                allowDecimals={false}
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 12, fill: "var(--mut)" }}
                tickFormatter={(v: number) => formatCompactCount(v)}
              />
              <Tooltip
                cursor={{ fill: "rgba(30, 107, 53, 0.06)", radius: 12 }}
                content={<CustomComparisonTooltip entityLabel={entityLabel} />}
              />
              <Bar
                dataKey="txCount"
                name="Transaksi Member"
                fill="#14A44D"
                radius={[12, 12, 12, 12]}
                maxBarSize={22}
              />
              <Bar
                dataKey="memberCount"
                name={memberLegendLabel}
                fill="#0B3B1E"
                radius={[12, 12, 12, 12]}
                maxBarSize={22}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
