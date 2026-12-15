"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatRupiah } from "@/lib/format";
import {
  computeAverage7Days,
  computeMemberWeekDelta,
  computeRedemptionRate,
  formatCompactRupiah,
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
} from "lucide-react";
import {
  ScopePopoverDropdown,
  type ScopeDropdownOption,
} from "@/components/admin/scope-popover-dropdown";
import {
  PageHeader,
  StatCard,
  StatusPill,
  EmptyState,
} from "@/components/ui/kopi-ui";
import {
  MiniSparkline,
  MiniDonutGauge,
  HorizontalStackedBar,
  OmzetSplineChart,
} from "@/components/admin/dashboard-charts";
import {
  BrandComparisonCard,
  OutletComparisonCard,
} from "@/components/admin/dashboard-comparisons";

export interface DashboardData {
  role: "GM" | "SM" | "CASHIER";
  scope: {
    brandId: string;
    branchId: string;
    brandName: string | null;
    branchName: string | null;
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
    newMembersThisWeek: number;
    newMembersPrevWeek?: number;
    memberGrowthPct?: number | null;
    memberTrend7Days?: number[];
    todayTransactionCount: number;
    todayOmzet: number;
    shiftSummary: Record<
      "PAGI" | "SIANG" | "MALAM",
      { count: number; omzet: number; points: number }
    >;
    pointsCirculating: number;
    pointsTrend7Days?: number[];
    pointsRedeemed: number;
    redemptionRatePct?: number;
  };
  avgOmzet7Days?: number;
  chart7Days: Array<{
    dateKey: string;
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
}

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
    brands,
    outlets,
    kpis,
    chart7Days,
    topMembers,
    recentActivities,
    waSummary,
    waThisMonth,
    brandComparisons = [],
    outletComparisons = [],
  } = data;

  const isGM = role === "GM";
  const visibleOutlets =
    scope.brandId && scope.brandId !== "ALL"
      ? outlets.filter((o) => o.brandId === scope.brandId)
      : outlets;

  function handleScopeChange(nextBrandId: string, nextBranchId: string) {
    const params = new URLSearchParams();
    if (nextBrandId && nextBrandId !== "ALL") params.set("brandId", nextBrandId);
    if (nextBranchId && nextBranchId !== "ALL") params.set("branchId", nextBranchId);
    const qs = params.toString();
    router.push(qs ? `/admin?${qs}` : "/admin");
  }

  const maxOmzet = Math.max(...chart7Days.map((d) => d.omzet), 0);
  const peakDateKey =
    maxOmzet > 0
      ? chart7Days.find((d) => d.omzet === maxOmzet)?.dateKey
      : undefined;
  const avgOmzet7Days =
    data.avgOmzet7Days ?? computeAverage7Days(chart7Days.map((d) => d.omzet));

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
      colorClass: "bg-[#166534] dark:bg-[#56C279]",
      dotClass: "bg-[#166534] dark:bg-[#56C279]",
    },
    {
      key: "SIANG",
      label: "Siang",
      value: kpis.shiftSummary.SIANG.omzet,
      count: kpis.shiftSummary.SIANG.count,
      colorClass: "bg-[#9FA631] dark:bg-[#ACB53D]",
      dotClass: "bg-[#9FA631] dark:bg-[#ACB53D]",
    },
    {
      key: "MALAM",
      label: "Malam",
      value: kpis.shiftSummary.MALAM.omzet,
      count: kpis.shiftSummary.MALAM.count,
      colorClass: "bg-[#D97706] dark:bg-[#F59E0B]",
      dotClass: "bg-[#D97706] dark:bg-[#F59E0B]",
    },
  ];

  const waSegments = [
    {
      key: "SENT",
      label: "Terkirim",
      value: waSummary.SENT,
      colorClass: "bg-[#166534] dark:bg-[#56C279]",
      dotClass: "bg-[#166534] dark:bg-[#56C279]",
    },
    {
      key: "SKIPPED",
      label: "Dilewati (dry-run)",
      value: waSummary.SKIPPED,
      colorClass: "bg-[#D97706] dark:bg-[#F59E0B]",
      dotClass: "bg-[#D97706] dark:bg-[#F59E0B]",
    },
    {
      key: "FAILED",
      label: "Gagal kirim",
      value: waSummary.FAILED,
      colorClass: "bg-[#DC2626] dark:bg-[#FF8599]",
      dotClass: "bg-[#DC2626] dark:bg-[#FF8599]",
    },
  ];
  const waTotal7Days = waSummary.SENT + waSummary.SKIPPED + waSummary.FAILED;

  const brandNameMap = new Map(brands.map((b) => [b.id, b.name]));
  const outletCountByBrand = new Map<string, number>();
  for (const o of outlets) {
    outletCountByBrand.set(o.brandId, (outletCountByBrand.get(o.brandId) ?? 0) + 1);
  }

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
              href={
                isGM && (scope.brandId !== "ALL" || scope.branchId !== "ALL")
                  ? `/admin/laporan?brandId=${scope.brandId}&branchId=${scope.branchId}`
                  : "/admin/laporan"
              }
              className="inline-flex items-center gap-2 bg-[var(--btn)] text-white rounded-[12px] px-3.5 py-2 text-[13px] font-semibold hover:opacity-95 transition-opacity"
            >
              Buka laporan &amp; export
            </Link>
          </div>
        }
      />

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
                +{kpis.newMembersThisWeek} minggu ini · {kpis.activeMembers} aktif
              </div>
            </div>
          }
        />

        <StatCard
          label="Omzet hari ini"
          value={formatRupiah(kpis.todayOmzet)}
          icon={<Wallet size={17} strokeWidth={1.75} />}
          labelClassName="text-[13px] font-medium text-[var(--mut)]"
          valueClassName="text-[29px] min-[1380px]:text-[29px] font-bold leading-[1.15] text-[var(--ink)]"
          sub={
            <div className="mt-1 space-y-2">
              <HorizontalStackedBar
                segments={shiftSegments}
                heightClass="h-2"
                ariaLabel="Proporsi omzet hari ini per shift Pagi, Siang, Malam"
              />
              <div className="grid grid-cols-3 gap-1.5 text-[11px] leading-tight">
                {shiftSegments.map((s) => (
                  <div key={s.key} className="min-w-0">
                    <div className="flex items-center gap-1 font-medium text-[var(--mut)]">
                      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${s.dotClass}`} />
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
          sub={<span className="text-[11.5px] font-normal text-[var(--mut)]">Akumulasi saldo seluruh member</span>}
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
              dari poin beredar
            </span>
          }
        />
      </section>

      {/* Bar Chart 7 Hari + Ringkasan WA */}
      <section className="grid grid-cols-1 lg:grid-cols-[1.9fr_1fr] gap-4 mt-4">
        <div
          className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] px-5 py-[18px] min-w-0"
          style={{ boxShadow: "var(--sh)" }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ink)]">
                Omzet 7 hari terakhir
              </h2>
              <span className="text-[12.5px] font-normal text-[var(--mut)]">
                Total belanja member per hari (WIB)
              </span>
            </div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--in)] border border-[var(--line)] text-[12px] font-medium text-[var(--ink)] tabular-nums">
              <span className="w-2.5 border-t-2 border-dashed border-[var(--olive)] inline-block" />
              Rata-rata: {formatCompactRupiah(avgOmzet7Days)}
            </span>
          </div>

          <OmzetSplineChart
            data={chart7Days}
            avgOmzet={avgOmzet7Days}
            peakDateKey={peakDateKey}
          />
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

            {/* Panel Hijau Muda 2 Kolom: Terkirim & Biaya Bulan Ini */}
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

            {/* Catatan Simulasi Dry-Run */}
            {(waThisMonth?.skipped ?? 0) > 0 && (
              <div className="text-[11.5px] font-normal text-[var(--warn)] mb-2.5 tabular-nums">
                Simulasi dry-run: {waThisMonth?.skipped} pesan (perkiraan{" "}
                {formatRupiah(waThisMonth?.dryRunEstimatedCost ?? 0)})
              </div>
            )}

            {/* Proporsi Status (7 Hari) */}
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
                  <span className="w-2 h-2 rounded-full bg-[#166534] shrink-0" />
                  Terkirim (7 hari)
                </span>
                <span className="text-[13px] font-semibold tabular-nums text-right min-w-[32px] text-[var(--brand)]">
                  {waSummary.SENT}
                </span>
              </div>
              <div className="flex items-center justify-between py-2 text-[13px]">
                <span className="inline-flex items-center gap-2 font-medium text-[var(--ink)]">
                  <span className="w-2 h-2 rounded-full bg-[#D97706] shrink-0" />
                  Dilewati (dry-run)
                </span>
                <span className="text-[13px] font-semibold tabular-nums text-right min-w-[32px] text-[#B45309]">
                  {waSummary.SKIPPED}
                </span>
              </div>
              <div className="flex items-center justify-between py-2 text-[13px]">
                <span className="inline-flex items-center gap-2 font-medium text-[var(--ink)]">
                  <span className="w-2 h-2 rounded-full bg-[#DC2626] shrink-0" />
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
        {/* Top 5 Member */}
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
                    <th className="py-2 pr-2.5 w-8 font-medium">#</th>
                    <th className="py-2 pr-3 font-medium">Member</th>
                    <th className="py-2 pr-3 font-medium">Tier</th>
                    <th className="py-2 text-right font-medium">Poin</th>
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
                        <div className="text-[13px] font-semibold text-[var(--ink)] truncate max-w-[180px] sm:max-w-[220px]">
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

        {/* 5 Aktivitas Terbaru */}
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
                    <div className="text-[13px] font-medium text-[var(--ink)] truncate">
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

      {/* Perbandingan Antar Brand & Outlet (Khusus GM) */}
      {isGM && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
          <BrandComparisonCard items={brandComparisons} />
          <OutletComparisonCard items={outletComparisons} />
        </section>
      )}
    </div>
  );
}
