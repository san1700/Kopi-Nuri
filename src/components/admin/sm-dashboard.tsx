"use client";

import { useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarRange,
  ChevronRight,
  Coins,
  Gift,
  History,
  MessageCircle,
  Ticket,
  TrendingDown,
  TrendingUp,
  Trophy,
  UserPlus,
  Users,
} from "lucide-react";
import { HorizontalStackedBar, MemberTxSplineChart } from "@/components/admin/dashboard-charts";
import type { DashboardData } from "@/components/admin/dashboard-client";
import { SmOutletRankingCard } from "@/components/admin/outlet-ranking-cards";
import {
  ActivitySemanticIcon,
  buildActivityHistoryHref,
  formatActivityTimeWib,
  mapActivityPresentation,
} from "@/components/admin/recent-activities-card";
import { DetailRow, PeriodFields, cardClass, orderedPeriod } from "@/components/ui/data-tools";
import { InfoTip } from "@/components/ui/info-tip";
import { LevelMemberBadge, PageHeader, SegmentedControl } from "@/components/ui/kopi-ui";
import { Overlay, btnPrimary, btnSecondary, useLast } from "@/components/ui/overlay";
import { formatCompactRupiah, type DashboardPeriodType } from "@/lib/dashboard-metrics";
import { formatRupiah, formatTanggal, formatTanggalWaktu } from "@/lib/format";
import { BUNDLE_SLOT_LABELS } from "@/lib/reward-tiers";

const PERIODS: Array<{ label: string; value: DashboardPeriodType }> = [
  { label: "Harian", value: "HARIAN" },
  { label: "Mingguan", value: "MINGGUAN" },
  { label: "Bulanan", value: "BULANAN" },
  { label: "Dari–Sampai", value: "CUSTOM" },
];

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

const num = (n: number) => n.toLocaleString("id-ID");
const waitingText = (days: number) => (days === 0 ? "Hari ini" : `${days} hari`);

type WaitingVoucher = NonNullable<DashboardData["waitingVouchers"]>["items"][number];

export function SmDashboard({ data }: { data: DashboardData }) {
  const { period, kpis, chartPoints, topMembers, recentActivities, waThisMonth } = data;
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [target, setTarget] = useState(period.period);
  const [range, setRange] = useState({ startDate: period.fromStr, endDate: period.toStr });
  const [rangeOpen, setRangeOpen] = useState(false);
  const [voucher, setVoucher] = useState<WaitingVoucher | null>(null);
  const shownVoucher = useLast(voucher);

  function go(next: DashboardPeriodType, query = "") {
    setTarget(next);
    startTransition(() => router.push(`/admin?period=${next}${query}`));
  }

  function openRange() {
    setRange({ startDate: period.fromStr, endDate: period.toStr });
    setRangeOpen(true);
  }

  function applyRange() {
    const { startDate, endDate } = orderedPeriod(range);
    setRangeOpen(false);
    go("CUSTOM", `&from=${startDate}&to=${endDate}`);
  }

  const dates =
    period.fromStr === period.toStr
      ? formatTanggal(period.fromStr)
      : `${formatTanggal(period.fromStr)} – ${formatTanggal(period.toStr)}`;

  const previousOmzet = data.previousPeriod?.omzet ?? 0;
  const deltaPct =
    previousOmzet > 0
      ? Math.round(((kpis.periodOmzet - previousOmzet) / previousOmzet) * 100)
      : null;

  const peak = Math.max(0, ...chartPoints.map((p) => p.transaksi));
  const waiting = data.waitingVouchers ?? { total: 0, items: [] };

  return (
    <div aria-busy={pending} className={`transition-opacity ${pending ? "opacity-60" : ""}`}>
      <PageHeader
        title="Dashboard outlet"
        subtitle={data.scope.branchName ?? undefined}
        actions={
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
                aria-label={`Rentang ${dates}, ubah`}
                className="inline-flex min-h-[28px] items-center gap-1.5 rounded-full bg-[var(--mint)] px-3 text-[12.5px] font-semibold text-[var(--brand)] tabular-nums cursor-pointer hover:bg-[#D3EADB] max-sm:min-h-[36px]"
              >
                <CalendarRange size={14} aria-hidden="true" />
                {period.label}
              </button>
            )}
          </div>
        }
      />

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
              {deltaPct !== null && (
                <span
                  title="Dibanding periode sebelumnya yang sama panjang"
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12.5px] font-bold tabular-nums ${
                    deltaPct < 0 ? "bg-[#FFE4E6] text-[#9F1239]" : "bg-[#BBF7D0] text-[#14532D]"
                  }`}
                >
                  {deltaPct < 0 ? (
                    <TrendingDown size={14} aria-hidden="true" />
                  ) : (
                    <TrendingUp size={14} aria-hidden="true" />
                  )}
                  {deltaPct < 0 ? "Turun" : "Naik"} {num(Math.abs(deltaPct))}%
                </span>
              )}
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
            href="/admin/member"
          />
          <Stat
            icon={<UserPlus size={18} />}
            tone="bg-[#FDE68A] text-[#713F12]"
            label="Member baru"
            value={num(kpis.newMembersInPeriod)}
            note={period.label}
          />
          <Stat
            icon={<Coins size={18} />}
            tone="bg-[#BAE6FD] text-[#075985]"
            label="Poin beredar"
            value={num(kpis.pointsCirculating)}
            note="Belum ditukar"
            info="Jumlah saldo poin semua member outlet ini sampai sekarang. Tidak mengikuti periode."
          />
          <Stat
            icon={<Gift size={18} />}
            tone="bg-[#DDD6FE] text-[#5B21B6]"
            label="Poin ditukar"
            value={num(kpis.pointsRedeemed)}
            note={period.label}
            info={`Poin yang dipakai member untuk reward selama periode ini. Rasio tukar terhadap poin beredar ${(kpis.redemptionRatePct ?? 0).toLocaleString("id-ID")}%.`}
          />
        </dl>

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

        {data.smOutletRanking && (
          <div className="min-w-0 lg:col-span-5">
            <SmOutletRankingCard ranking={data.smOutletRanking} />
          </div>
        )}

        {/* Tiga daftar */}
        <ListCard
          icon={<Ticket size={17} />}
          title="Voucher menunggu"
          info="Voucher yang sudah dibuat member tetapi belum diambil di outlet, dari yang paling lama. ACC dilakukan kasir lewat Scan voucher."
          aside={
            waiting.total > 0 && (
              <span className="rounded-full bg-[#FDE68A] px-2.5 py-0.5 text-[12.5px] font-bold text-[#713F12] tabular-nums">
                {num(waiting.total)}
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

        <ListCard
          icon={<Trophy size={17} />}
          title="Member teratas"
          info="Diurutkan dari Perolehan Poin, yaitu semua poin yang pernah dikumpulkan. Menukar poin tidak menurunkan urutan."
          aside={<MoreLink href="/admin/member">Semua</MoreLink>}
          empty="Belum ada member yang mengumpulkan poin."
          count={topMembers.length}
        >
          {topMembers.map((m, i) => (
            <li key={m.id}>
              <Link href={`/admin/member?search=${encodeURIComponent(m.code)}`} className={rowClass}>
                <span
                  className={`grid size-8 shrink-0 place-items-center rounded-[10px] text-[13px] font-bold tabular-nums ${
                    i === 0 ? "bg-[#FDE68A] text-[#713F12]" : "bg-[var(--in)] text-[var(--ink)]"
                  }`}
                >
                  {i + 1}
                </span>
                <RowText title={m.name} note={`${num(m.totalEarned)} poin`} />
                <LevelMemberBadge level={m.level} />
              </Link>
            </li>
          ))}
        </ListCard>

        <ListCard
          icon={<History size={17} />}
          title="Aktivitas terakhir"
          aside={<MoreLink href="/admin/riwayat">Semua</MoreLink>}
          empty="Belum ada aktivitas poin."
          count={recentActivities.length}
        >
          {recentActivities.map((a) => {
            const view = mapActivityPresentation(a);
            return (
              <li key={a.id}>
                <Link href={buildActivityHistoryHref(a)} className={rowClass}>
                  <span
                    className={`grid size-8 shrink-0 place-items-center rounded-[10px] ${view.iconBgClass}`}
                  >
                    <ActivitySemanticIcon iconKind={view.iconKind} />
                  </span>
                  <RowText
                    title={a.member.name}
                    note={`${view.typeLabel} · ${formatActivityTimeWib(a.createdAt).replace(" WIB", "")}`}
                  />
                  <span
                    className={`shrink-0 text-[13px] font-bold tabular-nums ${
                      view.isNegative ? "text-[var(--bad)]" : "text-[var(--brand)]"
                    }`}
                  >
                    {a.points > 0 ? "+" : ""}
                    {num(a.points)}
                  </span>
                </Link>
              </li>
            );
          })}
        </ListCard>

        {/* WhatsApp */}
        <section
          className={`${cardClass} flex flex-wrap items-center justify-between gap-x-8 gap-y-3 lg:col-span-12`}
        >
          <div className="flex items-center gap-2">
            <CardTitle icon={<MessageCircle size={17} />}>WhatsApp bulan ini</CardTitle>
            <InfoTip label="WhatsApp bulan ini">
              Pesan ajakan kembali untuk semua outlet di Brand ini. Biaya adalah perkiraan tarif
              resmi Meta, Rp586 per pesan terkirim.
              {(waThisMonth?.skipped ?? 0) > 0 &&
                ` ${num(waThisMonth!.skipped)} pesan simulasi tidak dikirim.`}
            </InfoTip>
          </div>
          <dl className="flex flex-wrap gap-x-8 gap-y-2 text-[13px] max-sm:w-full max-sm:justify-between">
            {(
              [
                ["Terkirim", num(waThisMonth?.sent ?? 0), false],
                ["Gagal", num(waThisMonth?.failed ?? 0), (waThisMonth?.failed ?? 0) > 0],
                ["Biaya", formatRupiah(waThisMonth?.estimatedCost ?? 0), false],
              ] as const
            ).map(([label, value, bad]) => (
              <div key={label} className="flex items-baseline gap-2">
                <dt className="text-[var(--mut)]">{label}</dt>
                <dd
                  className={`text-[15px] font-bold tabular-nums ${bad ? "text-[var(--bad)]" : ""}`}
                >
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      </div>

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

      <Overlay
        side
        open={voucher !== null}
        onClose={() => setVoucher(null)}
        title="Voucher menunggu"
        footer={
          shownVoucher && (
            <Link
              href={`/admin/member?search=${encodeURIComponent(shownVoucher.memberCode)}`}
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

const rowClass =
  "-mx-2 flex min-h-[48px] w-[calc(100%+16px)] items-center gap-3 rounded-[12px] px-2 py-1.5 text-left cursor-pointer hover:bg-[var(--in)]";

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

function RowText({ title, note }: { title: string; note: string }) {
  return (
    <span className="min-w-0 flex-1">
      <b className="block truncate text-[13.5px] font-semibold" title={title}>
        {title}
      </b>
      <span className="block truncate text-[12.5px] text-[var(--mut)]">{note}</span>
    </span>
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
}: {
  icon: ReactNode;
  tone: string;
  label: string;
  value: string;
  note: string;
  info?: string;
  href?: string;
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
      <dd>
        <span className="block text-[24px] font-bold leading-none tracking-[-0.025em] tabular-nums sm:text-[26px]">
          {value}
        </span>
        <span className="mt-1.5 block text-[12.5px] text-[var(--mut)]">{note}</span>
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
