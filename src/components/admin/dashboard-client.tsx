"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatRupiah } from "@/lib/format";
import {
  computeMemberWeekDelta,
  computeRedemptionRate,
  formatCompactRupiah,
  type DashboardChartGranularity,
  type DashboardPeriodType,
} from "@/lib/dashboard-metrics";
import {
  Users,
  ShoppingBag,
  Wallet,
  Coins,
  Gift,
  History,
  Plus,
  Trophy,
  MessageCircle,
  Layers,
  Store,
  Building2,
  MapPin,
  Calendar,
} from "lucide-react";
import {
  ScopePopoverDropdown,
  type ScopeDropdownOption,
} from "@/components/admin/scope-popover-dropdown";
import {
  PageHeader,
  SegmentedControl,
  StatCard,
  StatusPill,
  EmptyState,
} from "@/components/ui/kopi-ui";
import {
  MiniSparkline,
  MiniDonutGauge,
  HorizontalStackedBar,
  MemberTxSplineChart,
  BrandOutletComparisonChart,
  type ComparisonChartDatum,
} from "@/components/admin/dashboard-charts";
import {
  BrandComparisonCard,
  OutletComparisonCard,
} from "@/components/admin/dashboard-comparisons";
import {
  GmOutletRankingSummaryCard,
  SmOutletRankingCard,
} from "@/components/admin/outlet-ranking-cards";
import type { OutletMonthlyRanking } from "@/lib/outlet-ranking";

export interface DashboardData {
  role: "GM" | "SM" | "CASHIER";
  scope: {
    brandId: string;
    branchId: string;
    brandName: string | null;
    branchName: string | null;
  };
  period: {
    period: DashboardPeriodType;
    fromStr: string;
    toStr: string;
    label: string;
    dayCount: number;
    granularity: DashboardChartGranularity;
  };
  brands: Array<{
    id: string;
    slug: string;
    name: string;
    isActive: boolean;
    primaryColor: string;
  }>;
  outlets: Array<{
    id: string;
    slug: string;
    name: string;
    brandId: string;
    isActive: boolean;
  }>;
  kpis: {
    totalMembers: number;
    activeMembers: number;
    newMembersInPeriod: number;
    newMembersThisWeek: number;
    newMembersPrevWeek?: number;
    memberGrowthPct?: number | null;
    memberTrend7Days?: number[];
    periodTransactionCount: number;
    periodOmzet: number;
    periodPointsEarned: number;
    shiftSummary: Record<
      "PAGI" | "SIANG" | "MALAM",
      { count: number; omzet: number; points: number }
    >;
    pointsCirculating: number;
    pointsTrend7Days?: number[];
    pointsRedeemed: number;
    redemptionRatePct?: number;
  };
  avgTxPerBucket?: number;
  avgOmzetInPeriod?: number;
  chartPoints: Array<{
    bucketKey: string;
    label: string;
    fullDateLabel?: string;
    omzet: number;
    transaksi: number;
    poin: number;
  }>;
  topMembers: Array<{
    id: string;
    code: string;
    name: string;
    balance: number;
    level: string;
  }>;
  recentActivities: Array<{
    id: string;
    type: "EARN" | "REDEEM" | "BONUS" | "ADJUST";
    points: number;
    note: string | null;
    createdAt: string | Date;
    member: { name: string; code: string };
    branch?: { name: string } | null;
  }>;
  waSummary: {
    SENT: number;
    FAILED: number;
    SKIPPED: number;
    QUEUED: number;
  };
  waThisMonth?: {
    sent: number;
    skipped: number;
    failed: number;
    estimatedCost: number;
    dryRunEstimatedCost: number;
  };
  brandComparisons?: Array<{
    brandId: string;
    brandName: string;
    isActive: boolean;
    memberCount: number;
    txCount: number;
    omzet: number;
    pointsEarned: number;
  }>;
  outletComparisons?: Array<{
    branchId: string;
    branchName: string;
    brandId: string;
    brandName: string;
    isActive: boolean;
    memberCount: number;
    txCount: number;
    omzet: number;
    pointsEarned: number;
  }>;
  smOutletRanking?: OutletMonthlyRanking | null;
  outletRankings?: OutletMonthlyRanking[];
}

const PERIOD_OPTIONS: Array<{ label: string; value: DashboardPeriodType }> = [
  { label: "Harian", value: "HARIAN" },
  { label: "Mingguan", value: "MINGGUAN" },
  { label: "Bulanan", value: "BULANAN" },
  { label: "Dari–Sampai", value: "CUSTOM" },
];

function LevelPill({ level }: { level: string }) {
  const variant =
    level === "Platinum" ? "success" : level === "Gold" ? "warn" : "neutral";
  return <StatusPill variant={variant}>{level}</StatusPill>;
}

function getActivityIcon(type: "EARN" | "REDEEM" | "BONUS" | "ADJUST") {
  switch (type) {
    case "BONUS":
      return <Plus size={16} strokeWidth={1.85} />;
    case "REDEEM":
      return <Gift size={16} strokeWidth={1.75} />;
    case "EARN":
      return <ShoppingBag size={16} strokeWidth={1.75} />;
    default:
      return <History size={16} strokeWidth={1.75} />;
  }
}

export function DashboardClient({ data }: { data: DashboardData }) {
  const router = useRouter();
  const {
    role,
    scope,
    period,
    brands,
    outlets,
    kpis,
    chartPoints,
    topMembers,
    recentActivities,
    waSummary,
    waThisMonth,
    brandComparisons = [],
    outletComparisons = [],
    smOutletRanking = null,
    outletRankings = [],
  } = data;

  const isGM = role === "GM";
  const [activePeriodTab, setActivePeriodTab] = useState<DashboardPeriodType>(
    period.period
  );
  const [customFrom, setCustomFrom] = useState(period.fromStr);
  const [customTo, setCustomTo] = useState(period.toStr);

  const visibleOutlets =
    scope.brandId && scope.brandId !== "ALL"
      ? outlets.filter((o) => o.brandId === scope.brandId)
      : outlets;

  function buildDashboardHref(next: {
    brandId?: string;
    branchId?: string;
    period?: DashboardPeriodType;
    from?: string;
    to?: string;
  }) {
    const params = new URLSearchParams();
    const targetBrand = next.brandId ?? scope.brandId;
    const targetBranch = next.branchId ?? scope.branchId;
    const targetPeriod = next.period ?? period.period;

    if (isGM && targetBrand && targetBrand !== "ALL") {
      params.set("brandId", targetBrand);
    }
    if (isGM && targetBranch && targetBranch !== "ALL") {
      params.set("branchId", targetBranch);
    }
    params.set("period", targetPeriod);
    if (targetPeriod === "CUSTOM") {
      const f = next.from ?? customFrom;
      const t = next.to ?? customTo;
      if (f) params.set("from", f);
      if (t) params.set("to", t);
    }
    const qs = params.toString();
    return qs ? `/admin?${qs}` : "/admin";
  }

  function handleScopeChange(nextBrandId: string, nextBranchId: string) {
    router.push(
      buildDashboardHref({
        brandId: nextBrandId,
        branchId: nextBranchId,
      })
    );
  }

  function handlePeriodSelect(nextPeriod: DashboardPeriodType) {
    setActivePeriodTab(nextPeriod);
    if (nextPeriod === "CUSTOM") {
      return;
    }
    router.push(buildDashboardHref({ period: nextPeriod }));
  }

  function handleCustomRangeSubmit(e: React.FormEvent) {
    e.preventDefault();
    router.push(
      buildDashboardHref({
        period: "CUSTOM",
        from: customFrom,
        to: customTo,
      })
    );
  }

  const maxTx = Math.max(...chartPoints.map((d) => d.transaksi), 0);
  const peakBucketKey =
    maxTx > 0
      ? chartPoints.find((d) => d.transaksi === maxTx)?.bucketKey
      : undefined;
  const avgTxPerBucket =
    data.avgTxPerBucket ??
    Number(
      (
        chartPoints.reduce((sum, d) => sum + d.transaksi, 0) /
        Math.max(chartPoints.length, 1)
      ).toFixed(1)
    );

  const memberDelta = computeMemberWeekDelta(
    kpis.newMembersThisWeek,
    kpis.newMembersPrevWeek ?? 0
  );
  const memberTrend = kpis.memberTrend7Days ?? [kpis.totalMembers];
  const pointsTrend = kpis.pointsTrend7Days ?? [kpis.pointsCirculating];
  const redemptionRatePct =
    kpis.redemptionRatePct ??
    computeRedemptionRate(kpis.pointsRedeemed, kpis.pointsCirculating);

  const shiftSegments = [
    {
      key: "PAGI",
      label: "Pagi",
      value: kpis.shiftSummary.PAGI.omzet,
      count: kpis.shiftSummary.PAGI.count,
      colorClass: "bg-[#166534]",
      dotClass: "bg-[#166534]",
    },
    {
      key: "SIANG",
      label: "Siang",
      value: kpis.shiftSummary.SIANG.omzet,
      count: kpis.shiftSummary.SIANG.count,
      colorClass: "bg-[#9FA631]",
      dotClass: "bg-[#9FA631]",
    },
    {
      key: "MALAM",
      label: "Malam",
      value: kpis.shiftSummary.MALAM.omzet,
      count: kpis.shiftSummary.MALAM.count,
      colorClass: "bg-[#B45309]",
      dotClass: "bg-[#B45309]",
    },
  ];

  const waSegments = [
    {
      key: "SENT",
      label: "Terkirim",
      value: waSummary.SENT,
      colorClass: "bg-[#166534]",
      dotClass: "bg-[#166534]",
    },
    {
      key: "SKIPPED",
      label: "Dilewati (dry-run)",
      value: waSummary.SKIPPED,
      colorClass: "bg-[#B45309]",
      dotClass: "bg-[#B45309]",
    },
    {
      key: "FAILED",
      label: "Gagal kirim",
      value: waSummary.FAILED,
      colorClass: "bg-[#B81F3D]",
      dotClass: "bg-[#B81F3D]",
    },
  ];
  const waTotal7Days = waSummary.SENT + waSummary.SKIPPED + waSummary.FAILED;

  const brandNameMap = new Map(brands.map((b) => [b.id, b.name]));
  const outletCountByBrand = new Map<string, number>();
  for (const o of outlets) {
    outletCountByBrand.set(o.brandId, (outletCountByBrand.get(o.brandId) ?? 0) + 1);
  }

  const brandChartData: ComparisonChartDatum[] = useMemo(() => {
    return [...brandComparisons]
      .sort(
        (a, b) =>
          b.txCount - a.txCount ||
          b.omzet - a.omzet ||
          Number(b.isActive) - Number(a.isActive) ||
          a.brandName.localeCompare(b.brandName)
      )
      .map((b) => ({
        id: b.brandId,
        name: b.brandName,
        isActive: b.isActive,
        txCount: b.txCount,
        omzet: b.omzet,
        pointsEarned: b.pointsEarned,
        memberCount: b.memberCount,
      }));
  }, [brandComparisons]);

  const outletChartData: ComparisonChartDatum[] = useMemo(() => {
    return [...outletComparisons]
      .sort(
        (a, b) =>
          b.txCount - a.txCount ||
          b.omzet - a.omzet ||
          Number(b.isActive) - Number(a.isActive) ||
          a.branchName.localeCompare(b.branchName)
      )
      .map((o) => ({
        id: o.branchId,
        name: o.branchName,
        isActive: o.isActive,
        txCount: o.txCount,
        omzet: o.omzet,
        pointsEarned: o.pointsEarned,
        memberCount: o.memberCount,
      }));
  }, [outletComparisons]);

  const brandDropdownOptions: ScopeDropdownOption[] = isGM
    ? [
        {
          value: "ALL",
          title: "Semua Brand",
          description: `Pantau agregat seluruh ${brands.length} brand Bento Group Indonesia`,
          icon: <Layers size={16} />,
        },
        ...brands.map((b) => {
          const count = outletCountByBrand.get(b.id) ?? 0;
          return {
            value: b.id,
            title: b.name,
            description: b.isActive
              ? `Brand aktif · ${count} outlet terdaftar`
              : `Tahap 2 (belum rilis) · ${count} outlet`,
            badge: b.isActive ? undefined : "Tahap 2",
            icon: <Building2 size={16} />,
          };
        }),
      ]
    : [];

  const outletDropdownOptions: ScopeDropdownOption[] = isGM
    ? [
        {
          value: "ALL",
          title: "Semua Outlet",
          description:
            scope.brandId !== "ALL"
              ? `Seluruh ${visibleOutlets.length} outlet pada ${
                  brandNameMap.get(scope.brandId) ?? "brand terpilih"
                }`
              : `Pantau seluruh ${visibleOutlets.length} outlet lintas brand`,
          icon: <Store size={16} />,
        },
        ...visibleOutlets.map((o) => ({
          value: o.id,
          title: o.name,
          description: `${brandNameMap.get(o.brandId) ?? "Brand"} · ${
            o.isActive ? "Outlet aktif" : "Pilot nonaktif"
          }`,
          badge: o.isActive ? undefined : "Nonaktif",
          icon: <MapPin size={16} />,
        })),
      ]
    : [];

  const laporanHref = (() => {
    const lp = new URLSearchParams();
    lp.set("from", period.fromStr);
    lp.set("to", period.toStr);
    if (isGM && scope.brandId !== "ALL") lp.set("brandId", scope.brandId);
    if (isGM && scope.branchId !== "ALL") lp.set("branchId", scope.branchId);
    return `/admin/laporan?${lp.toString()}`;
  })();

  const isBrandComparisonView = isGM && scope.brandId === "ALL";
  const selectedBrandName =
    scope.brandId !== "ALL" ? brandNameMap.get(scope.brandId) ?? "Brand terpilih" : "";

  return (
    <div>
      <PageHeader
        title={isGM ? "Dashboard General Manager" : "Dashboard Outlet"}
        titleClassName="text-[25px] md:text-[31px] font-bold tracking-[-0.025em] text-[var(--ink)] leading-[1.2] truncate"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {isGM && (
              <>
                <ScopePopoverDropdown
                  ariaLabel="Filter Brand"
                  value={scope.brandId}
                  options={brandDropdownOptions}
                  onChange={(nextBrandId) => handleScopeChange(nextBrandId, "ALL")}
                  panelWidthClass="lg:w-[460px]"
                />
                <ScopePopoverDropdown
                  ariaLabel="Filter Outlet"
                  value={scope.branchId}
                  options={outletDropdownOptions}
                  onChange={(nextBranchId) =>
                    handleScopeChange(scope.brandId, nextBranchId)
                  }
                  panelWidthClass="lg:w-[500px]"
                />
              </>
            )}
            <Link
              href={laporanHref}
              className="inline-flex items-center gap-2 bg-[var(--btn)] text-white rounded-[12px] px-3.5 py-2 text-[13px] font-semibold hover:opacity-95 transition-opacity"
            >
              Buka laporan &amp; export
            </Link>
          </div>
        }
      />

      {/* Filter Periode Terpadu (Harian / Mingguan / Bulanan / Dari–Sampai) */}
      <section
        aria-label="Filter periode dashboard"
        className="mb-4 bg-[var(--card)] border border-[var(--line)] rounded-[18px] px-4 py-3 flex flex-wrap items-center justify-between gap-3"
        style={{ boxShadow: "var(--sh)" }}
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <SegmentedControl
            options={PERIOD_OPTIONS}
            value={activePeriodTab}
            onChange={handlePeriodSelect}
          />
          {activePeriodTab === "CUSTOM" && (
            <form
              onSubmit={handleCustomRangeSubmit}
              className="flex flex-wrap items-center gap-2"
            >
              <label className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--mut)]">
                <span>Dari</span>
                <input
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  required
                  className="rounded-[10px] border border-[var(--line)] bg-[var(--in)] px-2.5 py-1.5 text-[12.5px] font-medium text-[var(--ink)] tabular-nums"
                />
              </label>
              <label className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--mut)]">
                <span>Sampai</span>
                <input
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  required
                  className="rounded-[10px] border border-[var(--line)] bg-[var(--in)] px-2.5 py-1.5 text-[12.5px] font-medium text-[var(--ink)] tabular-nums"
                />
              </label>
              <button
                type="submit"
                className="rounded-[10px] bg-[var(--btn)] text-white px-3 py-1.5 text-[12.5px] font-semibold hover:opacity-95 transition-opacity cursor-pointer"
              >
                Terapkan
              </button>
            </form>
          )}
        </div>

        <div className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--mut)] tabular-nums">
          <Calendar size={14} className="text-[var(--brand)] shrink-0" />
          <span>
            Periode:{" "}
            <strong className="font-semibold text-[var(--ink)]">
              {period.label}
            </strong>{" "}
            ({period.fromStr === period.toStr
              ? period.fromStr
              : `${period.fromStr} s.d. ${period.toStr}`}{" "}
            WIB)
          </span>
        </div>
      </section>

      {/* 4 StatCard */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Total member"
          value={kpis.totalMembers.toLocaleString("id-ID")}
          icon={<Users size={17} strokeWidth={1.75} />}
          cardClassName="bg-gradient-to-br from-[#10331F] via-[#154528] to-[#1F5C2E] border-[#1E6B35]/40 text-white"
          labelClassName="text-[#D4EBDC] text-[13px] font-medium"
          iconBoxClassName="bg-white/10 border-white/15 text-[#E3F3E8]"
          valueClassName="text-[29px] min-[1380px]:text-[29px] font-bold leading-[1.15] text-white"
          subClassName="text-[#C3E2CD]"
          sideVisual={
            <MiniSparkline
              data={memberTrend}
              ariaLabel="Tren pertumbuhan member 7 hari terakhir"
              strokeColor="#9FA631"
              flatStrokeColor="#9FA631"
            />
          }
          sub={
            <div className="space-y-1.5">
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums ${
                  memberDelta.tone === "up"
                    ? "bg-white/15 text-[#E8F6DF]"
                    : memberDelta.tone === "down"
                    ? "bg-[#F2495A]/20 text-[#FFD0D6]"
                    : "bg-white/12 border border-white/15 text-[#E3F3E8]"
                }`}
              >
                {memberDelta.label}
              </span>
              <div className="text-[11.5px] font-normal text-[#C3E2CD] tabular-nums">
                +{kpis.newMembersInPeriod} pada periode ini · {kpis.activeMembers} aktif
              </div>
            </div>
          }
        />

        <StatCard
          label="Transaksi Member"
          value={`${kpis.periodTransactionCount.toLocaleString("id-ID")} transaksi`}
          icon={<Wallet size={17} strokeWidth={1.75} />}
          labelClassName="text-[13px] font-medium text-[var(--mut)]"
          valueClassName="text-[25px] min-[1380px]:text-[27px] font-bold leading-[1.15] text-[var(--ink)]"
          sub={
            <div className="mt-1 space-y-2">
              <div className="flex items-center justify-between gap-2 text-[12.5px]">
                <span className="text-[var(--mut)]">Total belanja</span>
                <span className="font-bold text-[var(--ink)] tabular-nums">
                  {formatRupiah(kpis.periodOmzet)}
                </span>
              </div>
              <HorizontalStackedBar
                segments={shiftSegments}
                heightClass="h-2"
                ariaLabel="Proporsi transaksi member per shift Pagi, Siang, Malam"
              />
              <div className="grid grid-cols-3 gap-1.5 text-[11px] leading-tight">
                {shiftSegments.map((s) => (
                  <div key={s.key} className="min-w-0">
                    <div className="flex items-center gap-1 font-medium text-[var(--mut)]">
                      <span
                        aria-hidden="true"
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${s.dotClass}`}
                      />
                      <span className="truncate">{s.label}</span>
                      <span className="tabular-nums">({s.count})</span>
                    </div>
                    <div className="text-[12px] font-semibold tabular-nums text-[var(--ink)] truncate mt-0.5">
                      {formatCompactRupiah(s.value)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          }
        />

        <StatCard
          label="Poin beredar"
          value={`${kpis.pointsCirculating.toLocaleString("id-ID")} poin`}
          icon={<Coins size={17} strokeWidth={1.75} />}
          labelClassName="text-[13px] font-medium text-[var(--mut)]"
          valueClassName="text-[29px] min-[1380px]:text-[29px] font-bold leading-[1.15] text-[var(--ink)]"
          sideVisual={
            <MiniSparkline
              data={pointsTrend}
              ariaLabel="Tren akumulasi poin beredar 7 hari terakhir"
              strokeColor="var(--chart)"
            />
          }
          sub={
            <span className="text-[11.5px] font-normal text-[var(--mut)]">
              Akumulasi saldo seluruh member
            </span>
          }
        />

        <StatCard
          label="Poin ditukar"
          value={`${kpis.pointsRedeemed.toLocaleString("id-ID")} poin`}
          icon={<Gift size={17} strokeWidth={1.75} />}
          labelClassName="text-[13px] font-medium text-[var(--mut)]"
          valueClassName="text-[29px] min-[1380px]:text-[29px] font-bold leading-[1.15] text-[var(--ink)]"
          sideVisual={
            <MiniDonutGauge
              percentage={redemptionRatePct}
              ariaLabel={`Redemption rate ${redemptionRatePct.toFixed(1)}%`}
            />
          }
          sub={
            <span className="text-[11.5px] font-normal text-[var(--mut)]">
              Redemption rate{" "}
              <span className="font-semibold text-[var(--ink)] tabular-nums">
                {redemptionRatePct.toFixed(1)}%
              </span>{" "}
              · {period.label}
            </span>
          }
        />
      </section>

      {/* Kartu Peringkat Outlet Bulanan (Khusus SM) */}
      {!isGM && smOutletRanking && (
        <SmOutletRankingCard ranking={smOutletRanking} />
      )}

      {/* Grafik Utama (GM: Brand/Outlet Comparison, SM: Tren Outlet) + Ringkasan WA */}
      <section className="grid grid-cols-1 lg:grid-cols-[1.9fr_1fr] gap-4 mt-4">
        <div
          className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] px-5 py-[18px] min-w-0"
          style={{ boxShadow: "var(--sh)" }}
        >
          {isGM ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <h2 className="text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ink)]">
                    {isBrandComparisonView
                      ? "Perbandingan Transaksi per Brand"
                      : "Perbandingan Transaksi per Outlet"}
                  </h2>
                  <span className="text-[12.5px] font-normal text-[var(--mut)]">
                    {isBrandComparisonView
                      ? `Jumlah Transaksi Member antar brand · ${period.label} (WIB)`
                      : `${selectedBrandName} · Jumlah Transaksi Member antar outlet · ${period.label} (WIB)`}
                  </span>
                </div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--in)] border border-[var(--line)] text-[12px] font-medium text-[var(--ink)] tabular-nums">
                  {kpis.periodTransactionCount.toLocaleString("id-ID")} tx ·{" "}
                  {formatCompactRupiah(kpis.periodOmzet)}
                </span>
              </div>

              {isBrandComparisonView ? (
                brandChartData.length === 0 ? (
                  <EmptyState
                    icon={<Building2 size={24} />}
                    title="Belum ada data brand"
                    description="Data perbandingan antar brand akan tampil di sini."
                  />
                ) : (
                  <BrandOutletComparisonChart
                    data={brandChartData}
                    entityLabel="Brand"
                  />
                )
              ) : outletChartData.length === 0 ? (
                <EmptyState
                  icon={<Store size={24} />}
                  title="Belum ada data outlet"
                  description="Pilih brand dengan outlet terdaftar untuk melihat perbandingan."
                />
              ) : (
                <BrandOutletComparisonChart
                  data={outletChartData}
                  entityLabel="Outlet"
                />
              )}
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <h2 className="text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ink)]">
                    Tren Transaksi Member
                  </h2>
                  <span className="text-[12.5px] font-normal text-[var(--mut)]">
                    {scope.branchName ?? "Outlet"} · {period.label} (WIB)
                  </span>
                </div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--in)] border border-[var(--line)] text-[12px] font-medium text-[var(--ink)] tabular-nums">
                  <span
                    aria-hidden="true"
                    className="w-2.5 border-t-2 border-dashed border-[var(--olive)] inline-block"
                  />
                  Rata-rata: {avgTxPerBucket.toLocaleString("id-ID")} tx
                </span>
              </div>

              <MemberTxSplineChart
                data={chartPoints}
                avgTx={avgTxPerBucket}
                peakBucketKey={peakBucketKey}
              />
            </>
          )}
        </div>

        {/* Kartu WhatsApp Bulan Ini & 7 Hari */}
        <div
          className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] px-5 py-[18px] flex flex-col justify-between min-w-0"
          style={{ boxShadow: "var(--sh)" }}
        >
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ink)] flex items-center gap-2">
                <MessageCircle size={18} strokeWidth={1.75} className="text-[var(--brand)] shrink-0" />
                <span>WhatsApp ajakan kembali</span>
              </h2>
              <Link
                href="/admin/whatsapp"
                className="text-[13px] font-semibold text-[var(--brand)] hover:underline shrink-0"
              >
                Detail
              </Link>
            </div>

            <div className="mb-2.5 p-3.5 rounded-[16px] bg-[#E8F3EB] border border-[#CFE3D4] grid grid-cols-2 gap-3">
              <div className="min-w-0">
                <div className="text-[12px] font-medium text-[var(--mut)] leading-snug">
                  Terkirim bulan ini
                </div>
                <div className="text-[21px] font-bold tracking-[-0.02em] leading-tight text-[var(--ink)] tabular-nums mt-1">
                  {waThisMonth?.sent ?? 0} pesan
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-[12px] font-medium text-[var(--mut)] leading-snug">
                  Biaya bulan ini
                </div>
                <div className="text-[21px] font-bold tracking-[-0.02em] leading-tight text-[var(--ink)] tabular-nums mt-1">
                  {formatRupiah(waThisMonth?.estimatedCost ?? 0)}
                </div>
                <div className="text-[11px] font-normal text-[var(--mut)] mt-0.5">
                  Perkiraan
                </div>
              </div>
            </div>

            {(waThisMonth?.skipped ?? 0) > 0 && (
              <div className="text-[11.5px] font-normal text-[var(--warn)] mb-2.5 tabular-nums">
                Simulasi dry-run: {waThisMonth?.skipped} pesan (perkiraan{" "}
                {formatRupiah(waThisMonth?.dryRunEstimatedCost ?? 0)})
              </div>
            )}

            <div className="mb-2.5 space-y-1.5">
              <div className="flex items-center justify-between text-[12px]">
                <span className="font-medium text-[var(--ink)]">
                  Proporsi status (7 hari)
                </span>
                <span className="text-[11.5px] tabular-nums font-normal text-[var(--mut)]">
                  {waTotal7Days > 0 ? `${waTotal7Days} log` : "Belum ada pengiriman"}
                </span>
              </div>
              <HorizontalStackedBar
                segments={waSegments}
                heightClass="h-2"
                ariaLabel="Proporsi pengiriman WhatsApp 7 hari terakhir: Terkirim, Dilewati, dan Gagal"
              />
            </div>

            <div className="divide-y divide-[var(--line)]">
              <div className="flex items-center justify-between py-2 text-[13px]">
                <span className="inline-flex items-center gap-2 font-medium text-[var(--ink)]">
                  <span aria-hidden="true" className="w-2 h-2 rounded-full bg-[#166534] shrink-0" />
                  Terkirim (7 hari)
                </span>
                <span className="text-[13px] font-semibold tabular-nums text-right min-w-[32px] text-[var(--brand)]">
                  {waSummary.SENT}
                </span>
              </div>
              <div className="flex items-center justify-between py-2 text-[13px]">
                <span className="inline-flex items-center gap-2 font-medium text-[var(--ink)]">
                  <span aria-hidden="true" className="w-2 h-2 rounded-full bg-[#B45309] shrink-0" />
                  Dilewati (dry-run)
                </span>
                <span className="text-[13px] font-semibold tabular-nums text-right min-w-[32px] text-[#B45309]">
                  {waSummary.SKIPPED}
                </span>
              </div>
              <div className="flex items-center justify-between py-2 text-[13px]">
                <span className="inline-flex items-center gap-2 font-medium text-[var(--ink)]">
                  <span aria-hidden="true" className="w-2 h-2 rounded-full bg-[#B81F3D] shrink-0" />
                  Gagal kirim
                </span>
                <span className="text-[13px] font-semibold tabular-nums text-right min-w-[32px] text-[var(--bad)]">
                  {waSummary.FAILED}
                </span>
              </div>
            </div>
          </div>

          <p className="text-[11px] font-normal text-[var(--mut)] mt-3">
            Perkiraan tarif resmi Meta marketing: Rp586/pesan.
          </p>
        </div>
      </section>

      {/* Top 5 Member + 5 Aktivitas Terbaru */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
        <div
          className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] px-5 py-[18px] min-w-0"
          style={{ boxShadow: "var(--sh)" }}
        >
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ink)]">
              Top 5 member
            </h2>
            <Link
              href="/admin/member"
              className="text-[13px] font-semibold text-[var(--brand)] hover:underline"
            >
              Semua member
            </Link>
          </div>

          {topMembers.length === 0 ? (
            <EmptyState
              icon={<Trophy size={24} />}
              title="Belum ada peringkat member"
              description="Daftarkan member dan catat transaksi pertama di kasir."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--line)] text-[11.5px] font-medium text-[var(--mut)]">
                    <th scope="col" className="py-2 pr-2.5 w-8 font-medium">#</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Member</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Tier</th>
                    <th scope="col" className="py-2 text-right font-medium">Poin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {topMembers.map((m, idx) => (
                    <tr key={m.id}>
                      <td className="py-2.5 pr-2.5 align-middle">
                        <span className="w-6 h-6 rounded-[7px] bg-[var(--in)] border border-[var(--line)] text-[11.5px] font-semibold text-[var(--mut)] grid place-items-center tabular-nums">
                          {idx + 1}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 align-middle min-w-0">
                        <div
                          className="text-[13px] font-semibold text-[var(--ink)] truncate max-w-[180px] sm:max-w-[220px]"
                          title={m.name}
                        >
                          {m.name}
                        </div>
                        <div className="text-[11px] font-normal text-[var(--mut)] tabular-nums">
                          {m.code}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 align-middle whitespace-nowrap">
                        <LevelPill level={m.level} />
                      </td>
                      <td className="py-2.5 align-middle text-right text-[13px] font-semibold text-[var(--ink)] whitespace-nowrap tabular-nums">
                        {m.balance.toLocaleString("id-ID")} poin
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div
          className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] px-5 py-[18px] min-w-0"
          style={{ boxShadow: "var(--sh)" }}
        >
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ink)]">
              5 aktivitas terbaru
            </h2>
            <Link
              href="/admin/riwayat"
              className="text-[13px] font-semibold text-[var(--brand)] hover:underline"
            >
              Lihat semua
            </Link>
          </div>

          {recentActivities.length === 0 ? (
            <EmptyState
              icon={<History size={24} />}
              title="Belum ada aktivitas poin"
              description="Aktivitas belanja, bonus, dan penukaran akan muncul di sini."
            />
          ) : (
            <div className="divide-y divide-[var(--line)]">
              {recentActivities.map((act) => (
                <div
                  key={act.id}
                  className="grid grid-cols-[34px_1fr_auto] items-center gap-3 py-2.5 first:pt-0 last:pb-0"
                >
                  <div className="w-[34px] h-[34px] rounded-[10px] bg-[var(--mint)] text-[var(--brand)] grid place-items-center shrink-0">
                    {getActivityIcon(act.type)}
                  </div>
                  <div className="min-w-0">
                    <div
                      className="text-[13px] font-medium text-[var(--ink)] truncate"
                      title={`${act.member.name} — ${act.note || act.type}`}
                    >
                      {act.member.name} — {act.note || act.type}
                    </div>
                    <small className="block text-[var(--mut)] text-[11px] font-normal tabular-nums mt-0.5">
                      {new Date(act.createdAt).toLocaleString("id-ID", {
                        timeZone: "Asia/Jakarta",
                        day: "2-digit",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </small>
                  </div>
                  <span
                    className={`text-[13px] font-semibold whitespace-nowrap tabular-nums text-right min-w-[84px] ${
                      act.points >= 0
                        ? "text-[var(--brand)]"
                        : "text-[var(--bad)]"
                    }`}
                  >
                    {act.points >= 0 ? "+" : ""}
                    {act.points.toLocaleString("id-ID")} poin
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Rekap Peringkat Outlet + Perbandingan Antar Brand & Outlet (Khusus GM) */}
      {isGM && (
        <>
          <GmOutletRankingSummaryCard
            items={outletRankings}
            selectedBranchId={scope.branchId !== "ALL" ? scope.branchId : undefined}
            onSelectOutlet={(brandId, branchId) =>
              handleScopeChange(brandId, branchId)
            }
            buildOutletHref={(brandId, branchId) =>
              buildDashboardHref({ brandId, branchId })
            }
          />
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4 items-stretch">
            <BrandComparisonCard items={brandComparisons} periodLabel={period.label} />
            <OutletComparisonCard
              items={outletComparisons}
              periodLabel={period.label}
              selectedBranchId={scope.branchId !== "ALL" ? scope.branchId : undefined}
              onSelectOutlet={handleScopeChange}
            />
          </section>
        </>
      )}
    </div>
  );
}
