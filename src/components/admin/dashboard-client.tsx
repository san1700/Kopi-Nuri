"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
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
  Wallet,
  Coins,
  Gift,
  MessageCircle,
  Layers,
  Store,
  Building2,
  MapPin,
  Calendar,
  FileSpreadsheet,
} from "lucide-react";
import {
  ScopePopoverDropdown,
  type ScopeDropdownOption,
} from "@/components/admin/scope-popover-dropdown";
import {
  PageHeader,
  SegmentedControl,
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
import {
  TopMembersCard,
  type TopMemberItem,
} from "@/components/admin/top-members-card";
import {
  RecentActivitiesCard,
  type RecentActivityItem,
} from "@/components/admin/recent-activities-card";
import {
  RotatingTopMemberCard,
  RotatingTopSmCard,
} from "@/components/admin/top-rotating-cards";
import type { OutletMonthlyRanking } from "@/lib/outlet-ranking";
import type { TopStoreManagerItem } from "@/lib/top-rotating-helpers";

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
    logoUrl: string | null;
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
  topMembers: TopMemberItem[];
  recentActivities: RecentActivityItem[];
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
    logoUrl?: string | null;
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
    brandLogoUrl?: string | null;
    isActive: boolean;
    memberCount: number;
    txCount: number;
    omzet: number;
    pointsEarned: number;
  }>;
  smOutletRanking?: OutletMonthlyRanking | null;
  outletRankings?: OutletMonthlyRanking[];
  topStoreManagers?: TopStoreManagerItem[];
}

const PERIOD_OPTIONS: Array<{ label: string; value: DashboardPeriodType }> = [
  { label: "Harian", value: "HARIAN" },
  { label: "Mingguan", value: "MINGGUAN" },
  { label: "Bulanan", value: "BULANAN" },
  { label: "Dari–Sampai", value: "CUSTOM" },
];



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
    topStoreManagers = [],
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
      colorClass: "bg-[#34D399]",
      dotClass: "bg-[#34D399]",
    },
    {
      key: "SIANG",
      label: "Siang",
      value: kpis.shiftSummary.SIANG.omzet,
      count: kpis.shiftSummary.SIANG.count,
      colorClass: "bg-[#FACC15]",
      dotClass: "bg-[#FACC15]",
    },
    {
      key: "MALAM",
      label: "Malam",
      value: kpis.shiftSummary.MALAM.omzet,
      count: kpis.shiftSummary.MALAM.count,
      colorClass: "bg-[#FB7185]",
      dotClass: "bg-[#FB7185]",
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
  const brandLogoMap = new Map(brands.map((b) => [b.id, b.logoUrl]));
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
            icon: b.logoUrl ? (
              <span className="w-7 h-7 rounded-[8px] bg-white border border-[var(--line)] p-0.5 flex items-center justify-center overflow-hidden">
                <Image
                  src={b.logoUrl}
                  alt={b.name}
                  width={24}
                  height={24}
                  className="object-contain w-full h-full"
                />
              </span>
            ) : (
              <Building2 size={16} />
            ),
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
        ...visibleOutlets.map((o) => {
          const bName = brandNameMap.get(o.brandId) ?? "Brand";
          const bLogo = brandLogoMap.get(o.brandId);
          return {
            value: o.id,
            title: o.name,
            description: `${bName} · ${
              o.isActive ? "Outlet aktif" : "Pilot nonaktif"
            }`,
            badge: o.isActive ? undefined : "Nonaktif",
            icon: bLogo ? (
              <span className="w-7 h-7 rounded-[8px] bg-white border border-[var(--line)] p-0.5 flex items-center justify-center overflow-hidden">
                <Image
                  src={bLogo}
                  alt={bName}
                  width={24}
                  height={24}
                  className="object-contain w-full h-full"
                />
              </span>
            ) : (
              <MapPin size={16} />
            ),
          };
        }),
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

      {/* Bento Grid Metrik Utama: Kiri (Total member) + Tengah (3 Metrik) + Kanan (Top 5 SM & Member Rotating khusus GM) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Kolom Kiri: Total member */}
        <div
          className={`${
            isGM ? "lg:col-span-4" : "lg:col-span-5"
          } bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 flex flex-col justify-between gap-4 min-w-0`}
          style={{ boxShadow: "var(--sh)" }}
        >
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-[13px] font-medium text-[var(--mut)]">
                  Total member
                </span>
                <div className="flex flex-wrap items-baseline gap-2.5 mt-1.5">
                  <span className="text-[31px] font-bold tracking-[-0.025em] leading-none text-[var(--ink)] tabular-nums">
                    {kpis.totalMembers.toLocaleString("id-ID")}
                  </span>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums ${
                      memberDelta.tone === "up"
                        ? "bg-[var(--mint)] text-[var(--brand)]"
                        : memberDelta.tone === "down"
                        ? "bg-[var(--badbg)] text-[var(--bad)]"
                        : "bg-[var(--bg)] border border-[var(--line)] text-[var(--mut)]"
                    }`}
                  >
                    {memberDelta.label}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <MiniSparkline
                  data={memberTrend}
                  ariaLabel="Tren pertumbuhan member 7 hari terakhir"
                  strokeColor="var(--chart)"
                  flatStrokeColor="var(--chart)"
                />
                <span
                  aria-hidden="true"
                  className="w-9 h-9 rounded-full bg-[#F8FAFC] border border-[#E2E8F0] grid place-items-center text-[var(--brand)] shrink-0"
                >
                  <Users size={16} strokeWidth={1.8} />
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Link
                href="/admin/member"
                className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#0D3B22] hover:bg-[#144E2F] text-white px-3 py-2 text-[12.5px] font-semibold transition-colors"
              >
                <Users size={13.5} aria-hidden="true" />
                <span>Data member</span>
              </Link>
              <Link
                href={laporanHref}
                className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#F8FAFC] hover:bg-[var(--in)] border border-[#E2E8F0] text-[var(--ink)] px-3 py-2 text-[12.5px] font-semibold transition-colors"
              >
                <FileSpreadsheet size={13.5} aria-hidden="true" />
                <span>Export laporan</span>
              </Link>
            </div>
          </div>

          <div className="rounded-[14px] bg-[#F8FAFC] border border-[#E2E8F0] p-3">
            <div className="flex items-center justify-between gap-2 text-[11.5px] mb-2">
              <span className="font-semibold text-[var(--ink)]">
                Ringkasan member
              </span>
              <span className="text-[var(--mut)] tabular-nums">
                {kpis.totalMembers.toLocaleString("id-ID")} terdaftar
              </span>
            </div>
            <dl className="grid grid-cols-3 gap-2">
              <div className="rounded-[10px] bg-[var(--card)] border border-[var(--line)] px-2.5 py-2 min-w-0">
                <dt className="text-[11px] text-[var(--mut)] truncate">Aktif</dt>
                <dd className="text-[14.5px] font-bold text-[var(--ink)] tabular-nums mt-0.5">
                  {kpis.activeMembers.toLocaleString("id-ID")}
                </dd>
                <div className="text-[10.5px] font-medium text-[var(--brand)]">
                  Terverifikasi
                </div>
              </div>
              <div className="rounded-[10px] bg-[var(--card)] border border-[var(--line)] px-2.5 py-2 min-w-0">
                <dt className="text-[11px] text-[var(--mut)] truncate">
                  Periode ini
                </dt>
                <dd className="text-[14.5px] font-bold text-[var(--ink)] tabular-nums mt-0.5">
                  +{kpis.newMembersInPeriod.toLocaleString("id-ID")}
                </dd>
                <div className="text-[10.5px] font-medium text-[var(--mut)] truncate">
                  {period.label}
                </div>
              </div>
              <div className="rounded-[10px] bg-[var(--card)] border border-[var(--line)] px-2.5 py-2 min-w-0">
                <dt className="text-[11px] text-[var(--mut)] truncate">
                  7 hari
                </dt>
                <dd className="text-[14.5px] font-bold text-[var(--ink)] tabular-nums mt-0.5">
                  +{kpis.newMembersThisWeek.toLocaleString("id-ID")}
                </dd>
                <div className="text-[10.5px] font-medium text-[var(--mut)]">
                  Terakhir
                </div>
              </div>
            </dl>
          </div>
        </div>

        {/* Kolom Tengah: Wadah 3 Metrik Utama (1 Kartu Panjang + 2 Kotak Bawah) */}
        <div
          className={`${
            isGM ? "lg:col-span-5" : "lg:col-span-7"
          } bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 flex flex-col justify-between min-w-0`}
          style={{ boxShadow: "var(--sh)" }}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 h-full">
            {/* Baris Atas (col-span-2): Transaksi Member Highlight #0D3B22 */}
            <div className="sm:col-span-2 rounded-[16px] bg-gradient-to-br from-[#0D3B22] via-[#124628] to-[#175430] border border-[#1E6B35] p-4 text-white flex flex-col justify-between gap-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <span className="text-[13px] font-medium text-[#D5EAD9]">
                    Transaksi Member
                  </span>
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mt-1">
                    <div className="text-[26px] font-bold tracking-[-0.025em] leading-tight text-white tabular-nums">
                      {kpis.periodTransactionCount.toLocaleString("id-ID")} transaksi
                    </div>
                    <div className="text-[13px] font-semibold text-[#DDF3E4] tabular-nums">
                      Total belanja {formatRupiah(kpis.periodOmzet)}
                    </div>
                  </div>
                </div>
                <span
                  aria-hidden="true"
                  className="w-9 h-9 rounded-full bg-white/12 border border-white/15 grid place-items-center text-white shrink-0"
                >
                  <Wallet size={16} strokeWidth={1.8} />
                </span>
              </div>

              <div className="space-y-2">
                <HorizontalStackedBar
                  segments={shiftSegments}
                  heightClass="h-2"
                  trackClassName="bg-white/15"
                  ariaLabel="Proporsi transaksi member per shift Pagi, Siang, Malam"
                />
                <div className="grid grid-cols-3 gap-2 text-[11px] leading-tight">
                  {shiftSegments.map((s) => (
                    <div key={s.key} className="min-w-0">
                      <div className="flex items-center gap-1.5 font-medium text-[#C3E2CD]">
                        <span
                          aria-hidden="true"
                          className={`w-2 h-2 rounded-full shrink-0 ${s.dotClass}`}
                        />
                        <span className="truncate" title={s.label}>
                          {s.label} ({s.count})
                        </span>
                      </div>
                      <div
                        className="text-[12px] font-semibold tabular-nums text-white truncate mt-0.5 pl-3.5"
                        title={formatRupiah(s.value)}
                      >
                        {formatCompactRupiah(s.value)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Baris Bawah Kiri: Poin beredar */}
            <div className="rounded-[16px] bg-[#F8FAFC] border border-[#E2E8F0] p-3.5 flex flex-col justify-between gap-2.5 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-medium text-[var(--mut)] truncate">
                  Poin beredar
                </span>
                <span
                  aria-hidden="true"
                  className="w-8 h-8 rounded-full bg-[var(--card)] border border-[var(--line)] grid place-items-center text-[var(--brand)] shrink-0"
                >
                  <Coins size={15} strokeWidth={1.8} />
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 min-w-0">
                <div className="text-[22px] font-bold tracking-[-0.02em] leading-tight text-[var(--ink)] tabular-nums truncate">
                  {kpis.pointsCirculating.toLocaleString("id-ID")} poin
                </div>
                <div className="shrink-0">
                  <MiniSparkline
                    data={pointsTrend}
                    ariaLabel="Tren akumulasi poin beredar 7 hari terakhir"
                    strokeColor="var(--chart)"
                  />
                </div>
              </div>

              <div className="text-[11.5px] font-normal text-[var(--mut)]">
                Akumulasi saldo seluruh member
              </div>
            </div>

            {/* Baris Bawah Kanan: Poin ditukar */}
            <div className="rounded-[16px] bg-[#F8FAFC] border border-[#E2E8F0] p-3.5 flex flex-col justify-between gap-2.5 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-medium text-[var(--mut)] truncate">
                  Poin ditukar
                </span>
                <span
                  aria-hidden="true"
                  className="w-8 h-8 rounded-full bg-[var(--card)] border border-[var(--line)] grid place-items-center text-[var(--brand)] shrink-0"
                >
                  <Gift size={15} strokeWidth={1.8} />
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 min-w-0">
                <div className="text-[22px] font-bold tracking-[-0.02em] leading-tight text-[var(--ink)] tabular-nums truncate">
                  {kpis.pointsRedeemed.toLocaleString("id-ID")} poin
                </div>
                <div className="shrink-0">
                  <MiniDonutGauge
                    percentage={redemptionRatePct}
                    ariaLabel={`Redemption rate ${redemptionRatePct.toFixed(1)}%`}
                  />
                </div>
              </div>

              <div className="text-[11.5px] font-normal text-[var(--mut)] truncate">
                Redemption rate{" "}
                <span className="font-semibold text-[var(--ink)] tabular-nums">
                  {redemptionRatePct.toFixed(1)}%
                </span>{" "}
                · {period.label}
              </div>
            </div>
          </div>
        </div>

        {/* Kolom Kanan (Khusus GM): Top 5 SM (atas) + Top 5 Member (bawah) bergantian */}
        {isGM && (
          <div className="lg:col-span-3 flex flex-col gap-3 min-w-0">
            <RotatingTopSmCard
              managers={topStoreManagers}
              onSelectOutlet={handleScopeChange}
            />
            <RotatingTopMemberCard members={topMembers} />
          </div>
        )}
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

      {/* Perbandingan Antar Brand & Outlet & Rekap Peringkat Outlet (GM); Top 5 Member & Aktivitas Terbaru (SM) */}
      {isGM ? (
        <>
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4 items-stretch">
            <BrandComparisonCard items={brandComparisons} periodLabel={period.label} />
            <OutletComparisonCard
              items={outletComparisons}
              periodLabel={period.label}
              selectedBranchId={scope.branchId !== "ALL" ? scope.branchId : undefined}
              onSelectOutlet={handleScopeChange}
            />
          </section>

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
        </>
      ) : (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
          <TopMembersCard members={topMembers} />

          <RecentActivitiesCard
            activities={recentActivities}
            role={role}
            scopedBranchId={scope.branchId}
          />
        </section>
      )}
    </div>
  );
}
