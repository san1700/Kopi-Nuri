"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  ArrowUpRight,
  Award,
  CalendarCheck2,
  Check,
  ChevronDown,
  ChevronRight,
  Store,
  Trophy,
  UserPlus,
} from "lucide-react";
import type {
  OutletMonthlyRanking,
  OutletRankingTier,
} from "@/lib/outlet-ranking";
import {
  computeStackedScoreSegments,
  filterVisibleOutletRankings,
  partitionOutletRankings,
  resolveRepeatDailyTarget,
} from "@/lib/outlet-ranking-summary";
import {
  EmptyState,
  StatusPill,
  SwitchToggle,
} from "@/components/ui/kopi-ui";

const TIER_STYLES: Record<
  OutletRankingTier,
  { badge: string; dot: string; bar: string; ring: string }
> = {
  Putih: {
    badge: "bg-[#F3F5F1] text-[#12261A] border-[#788A7E]",
    dot: "bg-[#4F6155]",
    bar: "bg-[#4F6155]",
    ring: "border-[#788A7E]",
  },
  Silver: {
    badge: "bg-[#E8EBE6] text-[#1F2E24] border-[#6E7D73]",
    dot: "bg-[#47564C]",
    bar: "bg-[#47564C]",
    ring: "border-[#6E7D73]/75",
  },
  Gold: {
    badge: "bg-[#F6F3D4] text-[#5C5208] border-[#8E8A22]",
    dot: "bg-[#626311]",
    bar: "bg-[#626311]",
    ring: "border-[#8E8A22]/60",
  },
};

export function OutletTierBadge({
  tier,
  size = "sm",
}: {
  tier: OutletRankingTier;
  size?: "sm" | "lg";
}) {
  const style = TIER_STYLES[tier];
  const sizeClass =
    size === "lg"
      ? "px-3.5 py-1.5 text-[13px] font-bold gap-2"
      : "px-2.5 py-[3px] text-[12px] font-semibold gap-1.5";

  return (
    <span
      className={`inline-flex items-center rounded-full border whitespace-nowrap ${sizeClass} ${style.badge}`}
    >
      <span
        aria-hidden="true"
        className={`w-2 h-2 rounded-full shrink-0 ${style.dot}`}
      />
      <span>{tier}</span>
    </span>
  );
}

/**
 * Kartu Peringkat Outlet bulanan untuk Dashboard SM.
 */
export function SmOutletRankingCard({
  ranking,
}: {
  ranking: OutletMonthlyRanking;
}) {
  const repeatPct = Math.min(100, Math.round((ranking.repeatScore / 75) * 100));
  const newMemberPct = Math.min(
    100,
    Math.round((ranking.newMemberScore / 75) * 100)
  );
  const totalPct = Math.min(
    100,
    Math.round((ranking.totalScore / ranking.maxTotalScore) * 100)
  );

  const nextTierHint =
    ranking.totalScore >= 150
      ? "Peringkat tertinggi Gold (150/150) tercapai bulan ini."
      : ranking.totalScore >= 100
      ? `Butuh ${150 - ranking.totalScore} poin lagi untuk mencapai Gold.`
      : `Butuh ${100 - ranking.totalScore} poin lagi untuk mencapai Silver.`;

  return (
    <section
      aria-label="Peringkat Outlet Bulanan"
      className="mt-3.5 sm:mt-4 bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 sm:px-5 sm:py-[18px]"
      style={{ boxShadow: "var(--sh)" }}
    >
      {/* Header Peringkat Outlet */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-[12px] bg-[var(--mint)] text-[var(--brand)] border border-[var(--line)] grid place-items-center shrink-0">
            <Award size={20} strokeWidth={1.85} aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ink)]">
                Peringkat Outlet
              </h2>
              <OutletTierBadge tier={ranking.tier} size="lg" />
            </div>
            <p className="text-[12px] text-[var(--mut)] mt-0.5">
              {ranking.branchName} · Bulan {ranking.monthLabel} (WIB)
            </p>
          </div>
        </div>

        <div className="text-left sm:text-right shrink-0">
          <div className="text-[26px] font-bold tracking-[-0.025em] leading-none text-[var(--ink)] tabular-nums">
            {ranking.totalScore}
            <span className="text-[14.5px] font-semibold text-[var(--mut)]">
              {" "}
              / {ranking.maxTotalScore} ({totalPct}%)
            </span>
          </div>
          <div className="text-[11.5px] text-[var(--mut)] mt-1">
            Total Skor Peringkat
          </div>
        </div>
      </div>

      {/* Bar Progres Total Skor (Stacked selaras GM) & Skala Tingkat */}
      <div className="mt-4 space-y-2">
        <StackedOutletScoreBar item={ranking} />
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
          <span className="font-medium text-[var(--ink)]">{nextTierHint}</span>
          <div className="flex flex-wrap items-center gap-3 text-[var(--mut)] tabular-nums">
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="w-2 h-2 rounded-full bg-[#1E6B35] shrink-0"
              />
              <span>Hari Hijau: {ranking.repeatScore}/75</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="w-2 h-2 rounded-full bg-[#727912] shrink-0"
              />
              <span>Member Baru: {ranking.newMemberScore}/75</span>
            </span>
            <span>Putih 0–99 · Silver 100–149 · Gold 150</span>
          </div>
        </div>
      </div>

      {/* 2 Indikator Skor */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-4">
        {/* Indikator 1: Hari Hijau Repeat */}
        <div className="rounded-[16px] bg-[#F7FAF7] border border-[#DCE4DC] p-3.5 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <CalendarCheck2
                size={16}
                className="text-[var(--brand)] shrink-0"
                aria-hidden="true"
              />
              <span
                className="text-[13px] font-semibold text-[var(--ink)] truncate"
                title="Hari Hijau Kunjungan Ulang"
              >
                Hari Hijau Kunjungan Ulang
              </span>
            </div>
            <span className="text-[13px] font-bold text-[var(--brand)] tabular-nums shrink-0">
              {ranking.repeatScore} / 75 poin
            </span>
          </div>

          <div className="flex items-baseline justify-between gap-2">
            <div className="text-[20px] font-bold text-[var(--ink)] tabular-nums">
              {ranking.greenDaysCount}{" "}
              <span className="text-[12.5px] font-medium text-[var(--mut)]">
                hari hijau (≥ {ranking.repeatDailyMemberTarget} member/hari)
              </span>
            </div>
          </div>

          <div
            role="progressbar"
            aria-valuenow={ranking.repeatScore}
            aria-valuemin={0}
            aria-valuemax={75}
            aria-label={`Skor hari hijau kunjungan ulang: ${ranking.repeatScore} dari 75`}
            className="h-2 rounded-full bg-[var(--card)] border border-[var(--line)] overflow-hidden"
          >
            <div
              className="h-full rounded-full bg-[var(--brand)] transition-all duration-300"
              style={{ width: `${repeatPct}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--mut)]">
            <span>Skor: min(75, round(hari hijau × 2,5))</span>
            <Link
              href="/admin/laporan"
              className="inline-flex items-center py-1 font-semibold text-[var(--brand)] hover:underline"
            >
              Lihat laporan harian
            </Link>
          </div>
        </div>

        {/* Indikator 2: Member Baru Bulanan */}
        <div className="rounded-[16px] bg-[#F7FAF7] border border-[#DCE4DC] p-3.5 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <UserPlus
                size={16}
                className="text-[#727912] shrink-0"
                aria-hidden="true"
              />
              <span
                className="text-[13px] font-semibold text-[var(--ink)] truncate"
                title="Member Baru Bulan Ini"
              >
                Member Baru Bulan Ini
              </span>
            </div>
            <span className="text-[13px] font-bold text-[#626311] tabular-nums shrink-0">
              {ranking.newMemberScore} / 75 poin
            </span>
          </div>

          <div className="flex items-baseline justify-between gap-2">
            <div className="text-[20px] font-bold text-[var(--ink)] tabular-nums">
              {ranking.newMembersCount}{" "}
              <span className="text-[12.5px] font-medium text-[var(--mut)]">
                / {ranking.newMembersTarget} target member baru
              </span>
            </div>
          </div>

          <div
            role="progressbar"
            aria-valuenow={ranking.newMemberScore}
            aria-valuemin={0}
            aria-valuemax={75}
            aria-label={`Skor member baru: ${ranking.newMemberScore} dari 75`}
            className="h-2 rounded-full bg-[var(--card)] border border-[var(--line)] overflow-hidden"
          >
            <div
              className="h-full rounded-full bg-[#727912] transition-all duration-300"
              style={{ width: `${newMemberPct}%` }}
            />
          </div>

          <div className="text-[11px] text-[var(--mut)]">
            Skor: min(75, round(member baru × 1,5))
          </div>
        </div>
      </div>
    </section>
  );
}

function StackedOutletScoreBar({ item }: { item: OutletMonthlyRanking }) {
  const segments = computeStackedScoreSegments({
    repeatScore: item.repeatScore,
    newMemberScore: item.newMemberScore,
    maxTotalScore: item.maxTotalScore,
  });

  return (
    <div
      role="progressbar"
      aria-valuenow={item.totalScore}
      aria-valuemin={0}
      aria-valuemax={item.maxTotalScore}
      aria-label={`Total skor ${item.branchName}: ${item.totalScore} dari ${item.maxTotalScore} (Hari hijau ${item.repeatScore}, Member baru ${item.newMemberScore})`}
      title={`Hari Hijau: ${item.repeatScore}/75 · Member Baru: ${item.newMemberScore}/75 · Silver 100 · Gold 150`}
      className="relative h-2.5 w-full rounded-full bg-[var(--in)] border border-[var(--line)] overflow-hidden flex"
    >
      {segments.repeatPct > 0 && (
        <div
          className="h-full bg-[#1E6B35] transition-all duration-300 shrink-0"
          style={{ width: `${segments.repeatPct}%` }}
        />
      )}
      {segments.newMemberPct > 0 && (
        <div
          className="h-full bg-[#727912] transition-all duration-300 shrink-0"
          style={{ width: `${segments.newMemberPct}%` }}
        />
      )}
      {/* Penanda ambang batas Silver (100/150) & Gold (150/150) */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-0 bottom-0 w-[1.5px] bg-[#12261A]/45"
        style={{ left: `${segments.silverMarkerPct}%` }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-0 bottom-0 w-[2px] bg-[#5C5208]/60"
        style={{ left: `calc(${segments.goldMarkerPct}% - 2px)` }}
      />
    </div>
  );
}

function InteractiveOutletCard({
  item,
  onSelectOutlet,
  buildOutletHref,
  className,
  children,
}: {
  item: OutletMonthlyRanking;
  onSelectOutlet?: (brandId: string, branchId: string) => void;
  buildOutletHref?: (brandId: string, branchId: string) => string;
  className: string;
  children: React.ReactNode;
}) {
  const href = buildOutletHref?.(item.brandId, item.branchId);
  const focusRing =
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]";

  if (onSelectOutlet) {
    return (
      <button
        type="button"
        onClick={() => onSelectOutlet(item.brandId, item.branchId)}
        title={`Filter dashboard ke ${item.branchName}`}
        className={`${className} ${focusRing} w-full text-left cursor-pointer`}
      >
        {children}
      </button>
    );
  }

  if (href) {
    return (
      <Link
        href={href}
        title={`Buka detail ${item.branchName}`}
        className={`${className} ${focusRing}`}
      >
        {children}
      </Link>
    );
  }

  return <div className={className}>{children}</div>;
}

function OutletBranchHeading({
  branchName,
  interactive,
}: {
  branchName: string;
  interactive: boolean;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 max-w-full text-[13px] font-semibold text-[var(--ink)] ${
        interactive ? "group-hover:text-[var(--brand)] transition-colors" : ""
      }`}
      title={branchName}
    >
      <span className="truncate">{branchName}</span>
      {interactive && (
        <ChevronRight
          size={13}
          aria-hidden="true"
          className="text-[var(--mut)] shrink-0"
        />
      )}
    </span>
  );
}

function OutletActiveStatusPill({ isActive }: { isActive: boolean }) {
  return (
    <StatusPill variant={isActive ? "success" : "neutral"}>
      {isActive ? "Aktif" : "Nonaktif"}
    </StatusPill>
  );
}

function OutletTotalScoreSummary({
  item,
}: {
  item: OutletMonthlyRanking;
}) {
  const segments = computeStackedScoreSegments({
    repeatScore: item.repeatScore,
    newMemberScore: item.newMemberScore,
    maxTotalScore: item.maxTotalScore,
  });

  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2 tabular-nums">
        <span className="text-[11.5px] font-medium text-[var(--mut)]">
          Total Skor
        </span>
        <div className="flex items-baseline gap-1.5">
          <span className="text-[15px] font-bold text-[var(--ink)]">
            {item.totalScore}
          </span>
          <span className="text-[11.5px] font-medium text-[var(--mut)]">
            / {item.maxTotalScore} ({Math.round(segments.totalPct)}%)
          </span>
        </div>
      </div>
      <StackedOutletScoreBar item={item} />
    </div>
  );
}

/**
 * Rekap Peringkat Outlet modern untuk Dashboard GM.
 */
export function GmOutletRankingSummaryCard({
  items,
  selectedBranchId,
  onSelectOutlet,
  buildOutletHref,
}: {
  items: OutletMonthlyRanking[];
  selectedBranchId?: string;
  onSelectOutlet?: (brandId: string, branchId: string) => void;
  buildOutletHref?: (brandId: string, branchId: string) => string;
}) {
  const [onlyActive, setOnlyActive] = useState(true);
  const [showInactiveDrawer, setShowInactiveDrawer] = useState(false);

  const { inactiveItems, inactiveCount, activeTierCounts } = useMemo(
    () => partitionOutletRankings(items),
    [items]
  );

  const visibleItems = useMemo(
    () => filterVisibleOutletRankings(items, onlyActive, selectedBranchId),
    [items, onlyActive, selectedBranchId]
  );

  const repeatDailyTarget = useMemo(
    () => resolveRepeatDailyTarget(items),
    [items]
  );

  const monthLabel = items[0]?.monthLabel ?? "Bulan Berjalan";
  const isInteractive = Boolean(onSelectOutlet || buildOutletHref);
  const isSingleOutlet = visibleItems.length === 1;

  return (
    <section
      aria-label="Rekap Peringkat Outlet"
      className="mt-3.5 sm:mt-4 bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 sm:px-5 sm:py-[18px] min-w-0"
      style={{ boxShadow: "var(--sh)" }}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div className="min-w-0">
          <h2 className="text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ink)] flex items-center gap-2">
            <Trophy
              size={17}
              strokeWidth={1.75}
              className="text-[var(--brand)] shrink-0"
              aria-hidden="true"
            />
            <span>
              Rekap Peringkat Outlet ({visibleItems.length}
              {onlyActive && visibleItems.length !== items.length
                ? `/${items.length}`
                : ""}
              )
            </span>
          </h2>
          <p className="text-[12px] text-[var(--mut)] mt-0.5">{monthLabel}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div
            className="flex flex-wrap items-center gap-1.5 text-[11.5px] tabular-nums"
            aria-label="Ringkasan peringkat outlet aktif"
          >
            <span className="px-2.5 py-1 rounded-full bg-[#F6F3D4] text-[#5C5208] border border-[#8E8A22]/70 font-semibold">
              Gold: {activeTierCounts.Gold}
            </span>
            <span className="px-2.5 py-1 rounded-full bg-[#E8EBE6] text-[#1F2E24] border border-[#6E7D73]/70 font-semibold">
              Silver: {activeTierCounts.Silver}
            </span>
            <span className="px-2.5 py-1 rounded-full bg-[#F3F5F1] text-[#12261A] border border-[#788A7E] font-semibold">
              Putih: {activeTierCounts.Putih}
            </span>
          </div>

          <SwitchToggle
            label="Hanya outlet aktif"
            checked={onlyActive}
            onToggle={() => setOnlyActive((v) => !v)}
          />
        </div>
      </div>

      {visibleItems.length === 0 ? (
        <EmptyState
          icon={<Store size={22} />}
          title="Belum ada outlet aktif pada filter ini"
          description={
            inactiveCount > 0
              ? `Terdapat ${inactiveCount} outlet nonaktif di bawah.`
              : "Sesuaikan filter brand atau outlet di atas."
          }
        />
      ) : (
        <div
          className={
            isSingleOutlet
              ? "grid grid-cols-1"
              : "grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3"
          }
        >
          {visibleItems.map((item, idx) => {
            const isSelected = selectedBranchId === item.branchId;
            const rank = idx + 1;

            return (
              <InteractiveOutletCard
                key={item.branchId}
                item={item}
                onSelectOutlet={onSelectOutlet}
                buildOutletHref={buildOutletHref}
                className={`group rounded-[16px] border p-4 transition-all ${
                  isSelected
                    ? "bg-[var(--mint)]/45 border-[var(--brand)]/50"
                    : "bg-[#F7FAF7] border-[#DCE4DC] hover:bg-[var(--card)] hover:border-[var(--brand)]"
                } ${
                  isSingleOutlet
                    ? "grid grid-cols-1 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_minmax(0,1fr)] items-center gap-4"
                    : "flex flex-col justify-between gap-3.5"
                }`}
              >
                {/* Identitas Outlet & Peringkat */}
                <div className="min-w-0 flex flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="inline-flex items-center justify-center h-6 min-w-[26px] px-2 rounded-full bg-[var(--card)] border border-[var(--line)] text-[11px] font-bold text-[var(--mut)] tabular-nums shrink-0">
                        #{rank}
                      </span>
                      <OutletTierBadge tier={item.tier} />
                      {!item.isActive && (
                        <OutletActiveStatusPill isActive={false} />
                      )}
                    </div>

                    {isInteractive && (
                      <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[var(--brand)] shrink-0">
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

                  <div className="flex items-center gap-2.5 min-w-0">
                    {item.brandLogoUrl && (
                      <span className="w-10 h-9 rounded-[10px] bg-white border border-[var(--line)] px-1 py-0.5 flex items-center justify-center shrink-0 overflow-hidden">
                        <Image
                          src={item.brandLogoUrl}
                          alt={item.brandName}
                          width={34}
                          height={28}
                          className="object-contain w-full h-full"
                        />
                      </span>
                    )}
                    <div className="min-w-0">
                      <div className="truncate">
                        <OutletBranchHeading
                          branchName={item.branchName}
                          interactive={isInteractive}
                        />
                      </div>
                      <div
                        className="text-[12px] text-[var(--mut)] truncate mt-0.5"
                        title={item.brandName}
                      >
                        {item.brandName}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Dua Kartu Metrik Inti */}
                <div className="grid grid-cols-2 gap-2 sm:gap-2.5 tabular-nums">
                  <div className="rounded-[12px] bg-[var(--card)] border border-[var(--line)] px-2.5 sm:px-3 py-2 min-w-0">
                    <div
                      className="text-[11px] font-medium text-[var(--mut)] truncate"
                      title={`Target ≥${repeatDailyTarget} kunjungan ulang/hari`}
                    >
                      Hari Hijau (≥{repeatDailyTarget}/hari)
                    </div>
                    <div className="text-[15px] font-bold text-[var(--ink)] mt-0.5">
                      {item.greenDaysCount} hari
                    </div>
                  </div>
                  <div className="rounded-[12px] bg-[var(--card)] border border-[var(--line)] px-2.5 sm:px-3 py-2 min-w-0">
                    <div className="text-[11px] font-medium text-[var(--mut)] truncate">
                      Member Baru
                    </div>
                    <div className="text-[15px] font-bold text-[var(--ink)] mt-0.5">
                      {item.newMembersCount}{" "}
                      <span className="text-[12px] font-medium text-[var(--mut)]">
                        / {item.newMembersTarget}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Total Skor & Stacked Bar */}
                <div className="rounded-[12px] bg-[var(--card)] border border-[var(--line)] px-3 py-2.5">
                  <OutletTotalScoreSummary item={item} />
                </div>
              </InteractiveOutletCard>
            );
          })}
        </div>
      )}

      {/* Bagian lipat khusus Outlet Nonaktif */}
      {onlyActive && inactiveCount > 0 && (
        <div className="mt-3.5 pt-3 border-t border-[var(--line)]">
          <button
            type="button"
            aria-expanded={showInactiveDrawer}
            onClick={() => setShowInactiveDrawer((v) => !v)}
            className="w-full min-h-[44px] flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-[12px] bg-[var(--bg)] border border-[var(--line)] text-[12.5px] font-semibold text-[var(--ink)] hover:bg-[var(--in)] transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <Store
                size={15}
                className="text-[var(--mut)] shrink-0"
                aria-hidden="true"
              />
              <span>Outlet nonaktif ({inactiveCount})</span>
            </span>
            <ChevronDown
              size={16}
              aria-hidden="true"
              className={`text-[var(--mut)] transition-transform ${
                showInactiveDrawer ? "rotate-180" : ""
              }`}
            />
          </button>

          {showInactiveDrawer && (
            <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {inactiveItems.map((item) => (
                <InteractiveOutletCard
                  key={item.branchId}
                  item={item}
                  onSelectOutlet={onSelectOutlet}
                  buildOutletHref={buildOutletHref}
                  className={`group rounded-[12px] bg-[var(--bg)]/60 border border-[var(--line)] px-3 py-2.5 flex items-center justify-between gap-2 ${
                    isInteractive ? "hover:bg-[var(--in)] transition-colors" : ""
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {item.brandLogoUrl && (
                      <span className="w-9 h-8 rounded-[8px] bg-white border border-[var(--line)] px-1 py-0.5 flex items-center justify-center shrink-0 overflow-hidden">
                        <Image
                          src={item.brandLogoUrl}
                          alt={item.brandName}
                          width={28}
                          height={24}
                          className="object-contain w-full h-full"
                        />
                      </span>
                    )}
                    <div className="min-w-0">
                      <OutletBranchHeading
                        branchName={item.branchName}
                        interactive={isInteractive}
                      />
                      <div
                        className="text-[11px] text-[var(--mut)] truncate"
                        title={item.brandName}
                      >
                        {item.brandName}
                      </div>
                    </div>
                  </div>
                  <OutletTierBadge tier={item.tier} />
                </InteractiveOutletCard>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
