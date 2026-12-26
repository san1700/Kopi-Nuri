"use client";

import { useLayoutEffect, useRef, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import {
  ChevronRight,
  Coins,
  Gift,
  History,
  MessageCircle,
  Store,
  Ticket,
  TrendingDown,
  TrendingUp,
  Trophy,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";
import {
  HorizontalStackedBar,
  MemberTxSplineChart,
  MiniDonutGauge,
  MiniSparkline,
} from "@/components/admin/dashboard-charts";
import {
  ActivityDetail,
  OutletRankingDetail,
  PointsText,
  RankNumber,
  RowText,
  StoreManagerDetail,
  TopMemberDetail,
  WaitingVoucherDetail,
  num,
  rowClass,
  useDashboardView,
  waitingText,
} from "@/components/admin/dashboard-detail";
import { DashboardPeriod, periodDates } from "@/components/admin/dashboard-period";
import {
  GmComparisonCard,
  type BrandComparison,
  type OutletComparison,
} from "@/components/admin/gm-comparison";
import { useGmScope } from "@/components/admin/gm-scope";
import {
  GmOutletRankingCard,
  OutletTierBadge,
  SmOutletRankingCard,
} from "@/components/admin/outlet-ranking-cards";
import {
  ActivitySemanticIcon,
  formatActivityTimeWib,
  mapActivityPresentation,
  type RecentActivityItem,
} from "@/components/admin/recent-activities-card";
import type { TopMemberItem } from "@/components/admin/top-members-card";
import { DetailRow, cardClass } from "@/components/ui/data-tools";
import { InfoTip } from "@/components/ui/info-tip";
import { EmptyState, LevelMemberBadge, PageHeader } from "@/components/ui/kopi-ui";
import { Overlay, btnPrimary, btnSecondary, useLast } from "@/components/ui/overlay";
import {
  formatCompactRupiah,
  type DashboardChartGranularity,
  type DashboardPeriodType,
} from "@/lib/dashboard-metrics";
import { formatRupiah, formatTanggalWaktu } from "@/lib/format";
import type { OutletMonthlyRanking } from "@/lib/outlet-ranking";
import { partitionOutletRankings } from "@/lib/outlet-ranking-summary";
import { BUNDLE_SLOT_LABELS } from "@/lib/reward-tiers";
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
    previousNewMembers: number;
    /** Tujuh hari terakhir, hari ini paling akhir. */
    memberTrend: number[];
    pointsTrend: number[];
    periodTransactionCount: number;
    periodOmzet: number;
    periodPointsEarned: number;
    shiftSummary: Record<
      "PAGI" | "SIANG" | "MALAM",
      { count: number; omzet: number; points: number }
    >;
    pointsCirculating: number;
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
  waThisMonth: {
    sent: number;
    skipped: number;
    failed: number;
    estimatedCost: number;
    dryRunEstimatedCost: number;
  };
  waThisWeek: { sent: number; skipped: number; failed: number };
  brandComparisons: BrandComparison[];
  outletComparisons: OutletComparison[];
  smOutletRanking?: OutletMonthlyRanking | null;
  outletRankings: OutletMonthlyRanking[];
  topStoreManagers: TopStoreManagerItem[];
  /** Total periode sebelumnya yang sama panjang. */
  previousPeriod: { count: number; omzet: number };
  /** Voucher yang belum diambil di satu outlet, dari yang paling lama. */
  waitingVouchers: {
    total: number;
    items: Array<{
      id: string;
      voucherCode: string;
      pointsSpent: number;
      createdAt: Date | string;
      rewardName: string;
      memberName: string;
      memberCode: string;
      items: Array<{ slot: string; name: string }>;
      waitingDays: number;
    }>;
  };
}

const SHIFTS = [
  { key: "PAGI", label: "Pagi", color: "bg-[#34D399]" },
  { key: "SIANG", label: "Siang", color: "bg-[#FACC15]" },
  { key: "MALAM", label: "Malam", color: "bg-[#FB7185]" },
] as const;

const CHART_TITLE = {
  HOUR: "Transaksi per jam",
  DAY: "Transaksi per hari",
  MONTH: "Transaksi per bulan",
} as const;

type WaitingVoucher = DashboardData["waitingVouchers"]["items"][number];

/** Dashboard SM dan GM. GM yang memilih satu outlet melihat isi yang sama dengan SM outlet itu. */
export function DashboardClient({ data }: { data: DashboardData }) {
  const gm = useGmScope();
  const { period, kpis, chartPoints, topMembers, recentActivities } = data;
  const [pending, startTransition] = useTransition();
  const [voucher, setVoucher] = useState<WaitingVoucher | null>(null);
  const shownVoucher = useLast(voucher);

  const dates = periodDates(period);

  const peak = Math.max(0, ...chartPoints.map((p) => p.transaksi));
  const waiting = data.waitingVouchers;

  const oneOutlet = data.scope.branchId !== "ALL";
  const ranked = [...partitionOutletRankings(data.outletRankings).activeItems].sort(
    (a, b) => b.totalScore - a.totalScore
  );
  // Satu outlet saja: tampilkan skornya lengkap, bukan daftar berisi satu baris
  const ranking =
    data.smOutletRanking ??
    (oneOutlet ? data.outletRankings[0] : ranked.length === 1 ? ranked[0] : null);
  const link = (path: string, extra?: Record<string, string>) =>
    gm?.href(path, extra) ?? (extra ? `${path}?${new URLSearchParams(extra)}` : path);
  const openScope = (brandId: string, branchId: string) =>
    startTransition(() => gm?.setScope(brandId, branchId));

  const scoped = gm?.outlet ?? gm?.brand;
  // Brand atau outlet yang belum berjalan: jelaskan, daripada menampilkan deretan angka nol
  const idle = scoped && !scoped.isActive && kpis.totalMembers === 0;
  const shownOutlets = gm?.outlets.filter((o) => !gm.brandId || o.brandId === gm.brandId) ?? [];
  const comparison = gm && !oneOutlet && (
    <GmComparisonCard
      brands={data.brands}
      brandItems={data.brandComparisons}
      outletItems={data.outletComparisons}
      oneBrand={Boolean(gm.brandId)}
      periodLabel={period.label}
      onOpen={openScope}
    />
  );

  const [urlView, setView] = useDashboardView();
  const back = () => setView(null);
  const details = {
    peringkat: !ranking && (
      <OutletRankingDetail ranked={ranked} link={link} onBack={back} onOpen={openScope} />
    ),
    sm: !oneOutlet && (
      <StoreManagerDetail data={data} link={link} onBack={back} onOpen={openScope} />
    ),
    member: <TopMemberDetail data={data} link={link} onBack={back} />,
    aktivitas: <ActivityDetail data={data} link={link} onBack={back} />,
    voucher: oneOutlet && <WaitingVoucherDetail data={data} onBack={back} onOpen={setVoucher} />,
  };
  // Detail yang tidak berlaku untuk pilihan Brand/Outlet ini kembali ke dashboard
  const detail = !idle && urlView ? details[urlView] || null : null;
  const view = detail ? urlView : null;

  // Detail dibuka dari atas; kembali ke dashboard melanjutkan posisi gulir terakhir
  const dashboardScroll = useRef(0);
  const shownView = useRef(view);
  useLayoutEffect(() => {
    if (shownView.current === view) return;
    shownView.current = view;
    window.scrollTo({ top: view ? 0 : dashboardScroll.current, behavior: "instant" });
  }, [view]);
  const more = (next: NonNullable<typeof urlView>, label: string) => (
    <button
      type="button"
      onClick={() => {
        dashboardScroll.current = window.scrollY;
        setView(next);
      }}
      aria-label={`Lihat semua ${label}`}
      className="rounded text-[13px] font-semibold text-[var(--brand)] cursor-pointer hover:underline"
    >
      Semua
    </button>
  );

  return (
    <div aria-busy={pending} className={`transition-opacity ${pending ? "opacity-60" : ""}`}>
      <PageHeader
        title={gm ? "Dashboard" : "Dashboard outlet"}
        subtitle={
          !gm
            ? (data.scope.branchName ?? undefined)
            : (gm.outlet?.name ??
              `${num(shownOutlets.filter((o) => o.isActive).length)} dari ${num(shownOutlets.length)} outlet aktif`)
        }
        actions={
          // Hanya tampil di detail yang memang mengikuti periode
          (!view || view === "aktivitas" || view === "sm") && (
            <DashboardPeriod
              period={period}
              pending={pending}
              startTransition={startTransition}
            />
          )
        }
      />

      {idle ? (
        <div className="grid gap-3 sm:gap-4 lg:grid-cols-12">
          <section className={`${cardClass} lg:col-span-12`}>
            <EmptyState
              icon={<Store size={24} />}
              title={`${scoped.name} ${gm?.outlet ? "belum aktif" : "belum rilis"}`}
              description="Belum ada member atau transaksi. Angkanya terisi setelah mulai beroperasi."
              action={
                <Link
                  href={link("/admin/outlet", gm?.outlet ? { tab: "outlet" } : undefined)}
                  className={btnPrimary}
                >
                  Buka Brand & outlet
                </Link>
              }
            />
          </section>
          {comparison}
        </div>
      ) : detail ? (
        // Pilihan Brand, Outlet, atau periode lain memulai lagi dari halaman pertama
        <div
          key={`${view}:${data.scope.brandId}:${data.scope.branchId}:${period.fromStr}:${period.toStr}`}
        >
          {detail}
        </div>
      ) : (
        <div className="grid gap-3 sm:gap-4 lg:grid-cols-12">
          {/* Transaksi periode ini */}
          <section className="flex min-w-0 flex-col justify-between gap-5 rounded-[20px] bg-gradient-to-br from-[#0D3B22] via-[#124628] to-[#1B6638] p-4 text-white shadow-[var(--sh)] sm:p-5 lg:col-span-7">
            <div>
              <h2 className="text-[13.5px] font-medium text-[#D5EAD9]">
                Belanja member · {period.label}
              </h2>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <strong className="text-[28px] font-bold leading-tight tracking-[-0.03em] tabular-nums sm:text-[34px]">
                  {formatRupiah(kpis.periodOmzet)}
                </strong>
                <Delta current={kpis.periodOmzet} previous={data.previousPeriod.omzet} />
              </div>
              <p className="mt-1 text-[13px] text-[#D5EAD9] tabular-nums">
                {num(kpis.periodTransactionCount)} transaksi
                {period.period !== "CUSTOM" && ` · ${dates}`}
              </p>
            </div>
            <div>
              <HorizontalStackedBar
                segments={SHIFTS.map((s) => ({
                  key: s.key,
                  label: s.label,
                  value: kpis.shiftSummary[s.key].omzet,
                  colorClass: s.color,
                  dotClass: s.color,
                }))}
                heightClass="h-2.5"
                trackClassName="bg-white/15"
                ariaLabel="Proporsi belanja member per shift Pagi, Siang, Malam"
              />
              <dl className="mt-3 grid grid-cols-3 gap-2">
                {SHIFTS.map((s) => (
                  <div key={s.key} className="min-w-0">
                    <dt className="flex items-center gap-1.5 text-[12.5px] text-[#D5EAD9]">
                      <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${s.color}`} />
                      {s.label}
                    </dt>
                    <dd className="mt-0.5 text-[14px] font-bold tabular-nums">
                      {formatCompactRupiah(kpis.shiftSummary[s.key].omzet)}
                      <span className="block text-[12px] font-normal text-[#D5EAD9]">
                        {num(kpis.shiftSummary[s.key].count)} transaksi
                      </span>
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </section>

          {/* Empat angka */}
          <dl className="grid min-w-0 grid-cols-2 gap-3 sm:gap-4 lg:col-span-5">
            <Stat
              icon={<Users size={18} />}
              tone="bg-[#A7F3D0] text-[#065F46]"
              label="Total member"
              value={num(kpis.totalMembers)}
              note={
                kpis.activeMembers === kpis.totalMembers
                  ? "Semua aktif"
                  : `${num(kpis.activeMembers)} aktif`
              }
              visual={
                <MiniSparkline
                  data={kpis.memberTrend}
                  ariaLabel={`Total member 7 hari terakhir: dari ${num(kpis.memberTrend[0])} menjadi ${num(kpis.totalMembers)}`}
                  strokeColor="var(--chart)"
                />
              }
              href={link("/admin/member")}
            />
            <Stat
              icon={<UserPlus size={18} />}
              tone="bg-[#FDE68A] text-[#713F12]"
              label="Member baru"
              value={
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  {num(kpis.newMembersInPeriod)}
                  <Delta current={kpis.newMembersInPeriod} previous={kpis.previousNewMembers} />
                </span>
              }
              note={`Sebelumnya ${num(kpis.previousNewMembers)}`}
              info={`Member yang mendaftar ${period.label}, dibanding periode sebelumnya yang sama panjang.`}
            />
            <Stat
              icon={<Coins size={18} />}
              tone="bg-[#BAE6FD] text-[#075985]"
              label="Poin beredar"
              value={num(kpis.pointsCirculating)}
              note="Belum ditukar"
              info="Jumlah saldo poin semua member sampai sekarang. Grafiknya 7 hari terakhir. Tidak mengikuti periode."
              visual={
                <MiniSparkline
                  data={kpis.pointsTrend}
                  ariaLabel={`Poin beredar 7 hari terakhir: dari ${num(kpis.pointsTrend[0])} menjadi ${num(kpis.pointsCirculating)}`}
                  strokeColor="var(--chart)"
                />
              }
            />
            <Stat
              icon={<Gift size={18} />}
              tone="bg-[#DDD6FE] text-[#5B21B6]"
              label="Poin ditukar"
              value={num(kpis.pointsRedeemed)}
              note={period.label}
              info="Poin yang dipakai member untuk reward selama periode ini. Lingkaran menunjukkan rasio tukar, yaitu perbandingannya dengan poin beredar."
              visual={
                <MiniDonutGauge
                  percentage={kpis.redemptionRatePct ?? 0}
                  ariaLabel={`Rasio tukar ${(kpis.redemptionRatePct ?? 0).toLocaleString("id-ID")}%`}
                  size={44}
                  strokeWidth={4.5}
                />
              }
            />
          </dl>

          {comparison}

          {/* Grafik */}
          <section className={`${cardClass} lg:col-span-7`}>
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
              <CardTitle>{CHART_TITLE[period.granularity]}</CardTitle>
              <span className="flex items-center gap-2 text-[12.5px] text-[var(--mut)] tabular-nums">
                <span
                  aria-hidden="true"
                  className="w-4 border-t-2 border-dashed border-[var(--olive)]"
                />
                Rata-rata {(data.avgTxPerBucket ?? 0).toLocaleString("id-ID")}
              </span>
            </div>
            <MemberTxSplineChart
              data={chartPoints}
              avgTx={data.avgTxPerBucket ?? 0}
              peakBucketKey={
                peak > 0 ? chartPoints.find((p) => p.transaksi === peak)?.bucketKey : undefined
              }
            />
          </section>

          <div className="min-w-0 lg:col-span-5">
            {ranking ? (
              <SmOutletRankingCard ranking={ranking} showName={!oneOutlet} />
            ) : (
              <GmOutletRankingCard
                ranked={ranked}
                more={more("peringkat", "Peringkat Outlet")}
                onOpen={openScope}
              />
            )}
          </div>

          {/* Tiga daftar */}
          {oneOutlet ? (
            <ListCard
              icon={<Ticket size={17} />}
              title="Voucher menunggu"
              info="Voucher yang sudah dibuat member tetapi belum diambil di outlet, dari yang paling lama. ACC dilakukan kasir lewat Scan voucher."
              aside={
                waiting.total > 0 && (
                  <span className="flex items-center gap-2.5">
                    <span className="rounded-full bg-[#FDE68A] px-2.5 py-0.5 text-[12.5px] font-bold text-[#713F12] tabular-nums">
                      {num(waiting.total)}
                    </span>
                    {more("voucher", "voucher menunggu")}
                  </span>
                )
              }
              empty="Tidak ada voucher yang menunggu."
              count={waiting.items.length}
            >
              {waiting.items.map((v) => (
                <li key={v.id}>
                  <button type="button" onClick={() => setVoucher(v)} className={rowClass}>
                    <RowText title={v.rewardName} note={v.memberName} />
                    <span className="shrink-0 text-[12.5px] font-semibold tabular-nums text-[var(--mut)]">
                      {waitingText(v.waitingDays)}
                    </span>
                    <ChevronRight size={15} aria-hidden="true" className="shrink-0 text-[var(--mut)]" />
                  </button>
                </li>
              ))}
            </ListCard>
          ) : (
            <ListCard
              icon={<UserCheck size={17} />}
              title="SM teratas"
              info="Diurutkan dari skor Peringkat Outlet bulan ini, lalu jumlah transaksi pada periode yang dipilih."
              aside={data.topStoreManagers.length > 0 && more("sm", "SM")}
              empty="Belum ada akun SM aktif."
              count={data.topStoreManagers.length}
            >
              {data.topStoreManagers.slice(0, 5).map((m, i) => (
                <li key={m.id}>
                  <button
                    type="button"
                    onClick={() => openScope(m.brandId, m.branchId)}
                    className={rowClass}
                  >
                    <RankNumber rank={i + 1} />
                    <RowText title={m.name} note={m.branchName} />
                    <span className="shrink-0 text-[13px] font-bold tabular-nums">
                      {num(m.totalScore)}
                    </span>
                    <OutletTierBadge tier={m.tier} />
                  </button>
                </li>
              ))}
            </ListCard>
          )}

          <ListCard
            icon={<Trophy size={17} />}
            title="Member teratas"
            info="Diurutkan dari Perolehan Poin, yaitu semua poin yang pernah dikumpulkan. Menukar poin tidak menurunkan urutan."
            aside={topMembers.length > 0 && more("member", "member teratas")}
            empty="Belum ada member yang mengumpulkan poin."
            count={topMembers.length}
          >
            {topMembers.map((m, i) => (
              <li key={m.id}>
                <Link href={link("/admin/member", { search: m.code })} className={rowClass}>
                  <RankNumber rank={i + 1} />
                  <RowText
                    title={m.name}
                    note={`${num(m.totalEarned)} poin${!oneOutlet && m.branchName ? ` · ${m.branchName}` : ""}`}
                  />
                  <LevelMemberBadge level={m.level} />
                </Link>
              </li>
            ))}
          </ListCard>

          <ListCard
            icon={<History size={17} />}
            title="Aktivitas terakhir"
            aside={recentActivities.length > 0 && more("aktivitas", "aktivitas")}
            empty="Belum ada aktivitas poin."
            count={recentActivities.length}
          >
            {recentActivities.map((a) => {
              const view = mapActivityPresentation(a);
              return (
                <li key={a.id}>
                  <Link href={link("/admin/riwayat", { search: a.member.code })} className={rowClass}>
                    <span
                      className={`grid size-8 shrink-0 place-items-center rounded-[10px] ${view.iconBgClass}`}
                    >
                      <ActivitySemanticIcon iconKind={view.iconKind} />
                    </span>
                    <RowText
                      title={a.member.name}
                      note={`${(!oneOutlet && a.branch?.name) || view.typeLabel} · ${formatActivityTimeWib(a.createdAt).replace(" WIB", "")}`}
                    />
                    <PointsText points={a.points} />
                  </Link>
                </li>
              );
            })}
          </ListCard>

          <WhatsappCard
            data={data}
            more={gm && <MoreLink href={link("/admin/whatsapp")}>Detail</MoreLink>}
          />
        </div>
      )}

      <Overlay
        side
        open={voucher !== null}
        onClose={() => setVoucher(null)}
        title="Voucher menunggu"
        footer={
          shownVoucher && (
            <Link
              href={link("/admin/member", { search: shownVoucher.memberCode })}
              className={`${btnSecondary} flex-1`}
            >
              Lihat member
            </Link>
          )
        }
      >
        {shownVoucher && (
          <dl className="divide-y divide-[var(--line)]">
            <DetailRow label="Reward">{shownVoucher.rewardName}</DetailRow>
            {shownVoucher.items.map((it) => (
              <DetailRow key={it.slot} label={BUNDLE_SLOT_LABELS[it.slot] ?? it.slot}>
                {it.name}
              </DetailRow>
            ))}
            <DetailRow label="Member">{shownVoucher.memberName}</DetailRow>
            <DetailRow label="Kode member">{shownVoucher.memberCode}</DetailRow>
            <DetailRow label="Kode voucher">{shownVoucher.voucherCode}</DetailRow>
            <DetailRow label="Poin dipakai">{num(shownVoucher.pointsSpent)} poin</DetailRow>
            <DetailRow label="Dibuat">{formatTanggalWaktu(shownVoucher.createdAt)}</DetailRow>
            <DetailRow label="Lama menunggu">{waitingText(shownVoucher.waitingDays)}</DetailRow>
          </dl>
        )}
      </Overlay>
    </div>
  );
}

function CardTitle({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return (
    <h2 className="flex min-w-0 items-center gap-2 text-[15.5px] font-bold tracking-[-0.015em]">
      {icon && (
        <span aria-hidden="true" className="shrink-0 text-[var(--brand)]">
          {icon}
        </span>
      )}
      {children}
    </h2>
  );
}

/** Naik/turun dibanding periode sebelumnya. Kosong bila periode sebelumnya nol. */
function Delta({ current, previous }: { current: number; previous: number }) {
  if (previous <= 0) return null;
  const pct = Math.round(((current - previous) / previous) * 100);
  const Icon = pct < 0 ? TrendingDown : TrendingUp;
  return (
    <span
      title="Dibanding periode sebelumnya yang sama panjang"
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12.5px] font-bold leading-normal tracking-normal whitespace-nowrap tabular-nums ${
        pct < 0 ? "bg-[#FFE4E6] text-[#9F1239]" : "bg-[#BBF7D0] text-[#14532D]"
      }`}
    >
      {pct !== 0 && <Icon size={14} aria-hidden="true" />}
      {pct === 0 ? "Tetap" : `${pct < 0 ? "Turun" : "Naik"} ${num(Math.abs(pct))}%`}
    </span>
  );
}

const WA_STATUS = [
  { key: "sent", label: "Terkirim", color: "bg-[#34D399]" },
  { key: "skipped", label: "Simulasi", color: "bg-[#FACC15]" },
  { key: "failed", label: "Gagal", color: "bg-[#FB7185]" },
] as const;

function WhatsappCard({ data, more }: { data: DashboardData; more: ReactNode }) {
  const { waThisMonth: month, waThisWeek: week } = data;
  const weekTotal = week.sent + week.skipped + week.failed;
  return (
    <section className={`${cardClass} lg:col-span-12`}>
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
        <div className="flex items-center gap-2">
          <CardTitle icon={<MessageCircle size={17} />}>WhatsApp bulan ini</CardTitle>
          <InfoTip label="WhatsApp bulan ini">
            Pesan ajakan kembali untuk semua outlet{" "}
            {data.scope.brandId === "ALL" ? "di semua Brand" : "di Brand ini"}. Biaya adalah
            perkiraan tarif resmi Meta, Rp586 per pesan terkirim. Pesan simulasi tidak dikirim dan
            tidak dikenai biaya.
          </InfoTip>
          {more}
        </div>
        <dl className="flex flex-wrap gap-x-8 gap-y-2 text-[13px] max-sm:w-full max-sm:justify-between">
          {[
            { label: "Terkirim", value: num(month.sent) },
            { label: "Gagal", value: num(month.failed), bad: month.failed > 0 },
            { label: "Biaya", value: formatRupiah(month.estimatedCost) },
            ...(month.skipped > 0
              ? [
                  {
                    label: `Simulasi ${num(month.skipped)} pesan`,
                    value: formatRupiah(month.dryRunEstimatedCost),
                  },
                ]
              : []),
          ].map(({ label, value, bad }) => (
            <div key={label} className="flex items-baseline gap-2">
              <dt className="text-[var(--mut)]">{label}</dt>
              <dd className={`text-[15px] font-bold tabular-nums ${bad ? "text-[var(--bad)]" : ""}`}>
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[var(--line)] pt-3 text-[12.5px] text-[var(--mut)]">
        <span>7 hari terakhir</span>
        {weekTotal === 0 ? (
          <span>Belum ada pengiriman</span>
        ) : (
          <>
            <div className="min-w-[160px] flex-1">
              <HorizontalStackedBar
                segments={WA_STATUS.map((s) => ({
                  key: s.key,
                  label: s.label,
                  value: week[s.key],
                  colorClass: s.color,
                  dotClass: s.color,
                }))}
                heightClass="h-2"
                ariaLabel="Status pesan WhatsApp 7 hari terakhir: terkirim, simulasi, gagal"
              />
            </div>
            <ul className="flex flex-wrap gap-x-4 gap-y-1">
              {WA_STATUS.map((s) => (
                <li key={s.key} className="flex items-center gap-1.5 tabular-nums">
                  <span aria-hidden="true" className={`size-2 rounded-full ${s.color}`} />
                  {s.label} <b className="text-[var(--ink)]">{num(week[s.key])}</b>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}

function MoreLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="text-[13px] font-semibold text-[var(--brand)] hover:underline">
      {children}
    </Link>
  );
}

function Stat({
  icon,
  tone,
  label,
  value,
  note,
  info,
  href,
  visual,
}: {
  icon: ReactNode;
  tone: string;
  label: string;
  value: ReactNode;
  note: string;
  info?: string;
  href?: string;
  visual?: ReactNode;
}) {
  return (
    <div
      className={`${cardClass} relative flex flex-col justify-between gap-3 ${
        href ? "hover:border-[var(--brand)]" : ""
      }`}
    >
      <dt className="flex items-center gap-2.5 text-[13px] text-[var(--mut)]">
        <span
          aria-hidden="true"
          className={`grid size-9 shrink-0 place-items-center rounded-[12px] ${tone}`}
        >
          {icon}
        </span>
        <span className="min-w-0 leading-tight">
          {href ? (
            <Link href={href} className="after:absolute after:inset-0 after:rounded-[20px]">
              {label}
            </Link>
          ) : (
            label
          )}
        </span>
        {info && (
          <span className="ml-auto leading-none">
            <InfoTip label={label}>{info}</InfoTip>
          </span>
        )}
      </dt>
      <dd className="flex flex-wrap items-end justify-between gap-x-2 gap-y-1.5">
        <span className="min-w-0">
          <span className="block text-[24px] font-bold leading-none tracking-[-0.025em] tabular-nums sm:text-[26px]">
            {value}
          </span>
          <span className="mt-1.5 block text-[12.5px] text-[var(--mut)] tabular-nums">{note}</span>
        </span>
        {visual}
      </dd>
    </div>
  );
}

function ListCard({
  icon,
  title,
  info,
  aside,
  empty,
  count,
  children,
}: {
  icon: ReactNode;
  title: string;
  info?: string;
  aside?: ReactNode;
  empty: string;
  count: number;
  children: ReactNode;
}) {
  return (
    <section className={`${cardClass} lg:col-span-4`}>
      <div className="mb-1.5 flex min-h-[24px] items-center gap-2">
        <CardTitle icon={icon}>{title}</CardTitle>
        {info && <InfoTip label={title}>{info}</InfoTip>}
        <span className="ml-auto shrink-0">{aside}</span>
      </div>
      {count === 0 ? (
        <p className="py-6 text-center text-[13px] text-[var(--mut)]">{empty}</p>
      ) : (
        <ul>{children}</ul>
      )}
    </section>
  );
}
