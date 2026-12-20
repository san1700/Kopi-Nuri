"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Award,
  CalendarCheck2,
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
import { DataTable, EmptyState, StatusPill } from "@/components/ui/kopi-ui";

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
  const style = TIER_STYLES[ranking.tier];
  const totalPct = Math.min(
    100,
    Math.round((ranking.totalScore / ranking.maxTotalScore) * 100)
  );
  const repeatPct = Math.min(100, Math.round((ranking.repeatScore / 75) * 100));
  const newMemberPct = Math.min(
    100,
    Math.round((ranking.newMemberScore / 75) * 100)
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
      className="mt-4 bg-[var(--card)] border border-[var(--line)] rounded-[20px] px-5 py-[18px]"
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
              <h2 className="text-[17px] font-bold tracking-[-0.02em] text-[var(--ink)]">
                Peringkat Outlet
              </h2>
              <OutletTierBadge tier={ranking.tier} size="lg" />
            </div>
            <p className="text-[12.5px] text-[var(--mut)] mt-0.5">
              {ranking.branchName} · Bulan {ranking.monthLabel} (WIB)
            </p>
          </div>
        </div>

        <div className="text-left sm:text-right shrink-0">
          <div className="text-[28px] font-bold tracking-[-0.025em] leading-none text-[var(--ink)] tabular-nums">
            {ranking.totalScore}
            <span className="text-[15px] font-semibold text-[var(--mut)]">
              {" "}
              / {ranking.maxTotalScore}
            </span>
          </div>
          <div className="text-[11.5px] text-[var(--mut)] mt-1">
            Total Skor Peringkat
          </div>
        </div>
      </div>

      {/* Bar Progres Total Skor & Skala Tingkat */}
      <div className="mt-4 space-y-1.5">
        <div
          role="progressbar"
          aria-valuenow={ranking.totalScore}
          aria-valuemin={0}
          aria-valuemax={ranking.maxTotalScore}
          aria-label={`Total skor peringkat ${ranking.branchName}: ${ranking.totalScore} dari ${ranking.maxTotalScore}`}
          className="h-2.5 rounded-full bg-[var(--in)] border border-[var(--line)] overflow-hidden"
        >
          <div
            className={`h-full rounded-full transition-all duration-300 ${style.bar}`}
            style={{ width: `${totalPct}%` }}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
          <span className="font-medium text-[var(--ink)]">{nextTierHint}</span>
          <span className="text-[var(--mut)] tabular-nums">
            Putih 0–99 · Silver 100–149 · Gold 150
          </span>
        </div>
      </div>

      {/* 2 Indikator Skor */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-4">
        {/* Indikator 1: Hari Hijau Repeat */}
        <div className="rounded-[14px] bg-[var(--in)]/70 border border-[var(--line)] p-3.5 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <CalendarCheck2
                size={16}
                className="text-[var(--brand)] shrink-0"
                aria-hidden="true"
              />
              <span className="text-[13px] font-semibold text-[var(--ink)] truncate">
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
            className="h-2 rounded-full bg-[var(--bg)] border border-[var(--line)] overflow-hidden"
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
              className="font-semibold text-[var(--brand)] hover:underline"
            >
              Lihat laporan harian
            </Link>
          </div>
        </div>

        {/* Indikator 2: Member Baru Bulanan */}
        <div className="rounded-[14px] bg-[var(--in)]/70 border border-[var(--line)] p-3.5 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <UserPlus
                size={16}
                className="text-[var(--olive)] shrink-0"
                aria-hidden="true"
              />
              <span className="text-[13px] font-semibold text-[var(--ink)] truncate">
                Member Baru Bulan Ini
              </span>
            </div>
            <span className="text-[13px] font-bold text-[var(--ink)] tabular-nums shrink-0">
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
            className="h-2 rounded-full bg-[var(--bg)] border border-[var(--line)] overflow-hidden"
          >
            <div
              className="h-full rounded-full bg-[var(--olive)] transition-all duration-300"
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
          className="h-full bg-[#9FA631] transition-all duration-300 shrink-0"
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

function OutletDrilldownTrigger({
  item,
  onSelectOutlet,
  buildOutletHref,
}: {
  item: OutletMonthlyRanking;
  onSelectOutlet?: (brandId: string, branchId: string) => void;
  buildOutletHref?: (brandId: string, branchId: string) => string;
}) {
  const href = buildOutletHref?.(item.brandId, item.branchId);
  const labelClass =
    "inline-flex items-center gap-1 text-[13px] font-semibold text-[var(--ink)] hover:text-[var(--brand)] focus-visible:outline-none focus-visible:underline text-left";

  if (href) {
    return (
      <Link
        href={href}
        onClick={(e) => e.stopPropagation()}
        className={labelClass}
        title={`Filter dashboard ke ${item.branchName}`}
      >
        <span className="truncate">{item.branchName}</span>
        <ChevronRight
          size={13}
          aria-hidden="true"
          className="text-[var(--mut)] shrink-0"
        />
      </Link>
    );
  }

  if (onSelectOutlet) {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onSelectOutlet(item.brandId, item.branchId);
        }}
        className={`${labelClass} cursor-pointer`}
        title={`Filter dashboard ke ${item.branchName}`}
      >
        <span className="truncate">{item.branchName}</span>
        <ChevronRight
          size={13}
          aria-hidden="true"
          className="text-[var(--mut)] shrink-0"
        />
      </button>
    );
  }

  return (
    <span className="text-[13px] font-semibold text-[var(--ink)] truncate">
      {item.branchName}
    </span>
  );
}

/**
 * Rekap Peringkat Outlet seluruh outlet dalam scope untuk Dashboard GM.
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
    () => filterVisibleOutletRankings(items, onlyActive),
    [items, onlyActive]
  );

  const repeatDailyTarget = useMemo(
    () => resolveRepeatDailyTarget(items),
    [items]
  );

  const monthLabel = items[0]?.monthLabel ?? "Bulan Berjalan";
  const isInteractive = Boolean(onSelectOutlet || buildOutletHref);

  const handleCardOrRowClick = (item: OutletMonthlyRanking) => {
    if (onSelectOutlet) {
      onSelectOutlet(item.brandId, item.branchId);
    }
  };

  return (
    <section
      aria-label="Rekap Peringkat Outlet"
      className="mt-4 bg-[var(--card)] border border-[var(--line)] rounded-[20px] px-5 py-[18px] min-w-0"
      style={{ boxShadow: "var(--sh)" }}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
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
          <p className="text-[12px] text-[var(--mut)] mt-0.5">
            Periode evaluasi bulanan: {monthLabel} (WIB) · Putih 0–99 · Silver
            100–149 · Gold 150
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Chip ringkasan hanya menghitung outlet aktif */}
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

          <button
            type="button"
            role="switch"
            aria-checked={onlyActive}
            onClick={() => setOnlyActive((v) => !v)}
            className="inline-flex items-center gap-2 text-[12px] font-medium text-[var(--mut)] hover:text-[var(--ink)] cursor-pointer select-none"
          >
            <span
              aria-hidden="true"
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
                onlyActive
                  ? "bg-[var(--brand)] border-[var(--brand)]"
                  : "bg-[var(--in)] border-[#6E8074]"
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 rounded-full shadow-xs transition-transform ${
                  onlyActive
                    ? "translate-x-4 bg-white"
                    : "translate-x-0.5 bg-[#526358]"
                }`}
              />
            </span>
            <span>Hanya outlet aktif</span>
          </button>
        </div>
      </div>

      {/* Legenda Stacked Dual-Segment Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[var(--mut)] mb-3 pb-2.5 border-b border-[var(--line)]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="w-2.5 h-2.5 rounded-xs bg-[#1E6B35] shrink-0"
            />
            <span>Hari Hijau (maks 75)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="w-2.5 h-2.5 rounded-xs bg-[#9FA631] shrink-0"
            />
            <span>Member Baru (maks 75)</span>
          </span>
        </div>
        <span className="tabular-nums">
          Penanda ambang: 100 Silver · 150 Gold
        </span>
      </div>

      {/* Tampilan Mobile (< md): kartu ringkas vertikal tanpa scroll horizontal */}
      <div className="md:hidden space-y-2.5">
        {visibleItems.length === 0 ? (
          <EmptyState
            icon={<Store size={22} />}
            title="Belum ada outlet aktif pada filter ini"
            description={
              inactiveCount > 0
                ? `Terdapat ${inactiveCount} outlet Tahap 2 / Nonaktif di bawah.`
                : "Sesuaikan filter brand atau outlet di atas."
            }
          />
        ) : (
          visibleItems.map((item, idx) => {
            const segments = computeStackedScoreSegments({
              repeatScore: item.repeatScore,
              newMemberScore: item.newMemberScore,
              maxTotalScore: item.maxTotalScore,
            });
            const isSelected = selectedBranchId === item.branchId;

            return (
              <div
                key={item.branchId}
                onClick={
                  onSelectOutlet
                    ? () => handleCardOrRowClick(item)
                    : undefined
                }
                className={`rounded-[14px] border p-3.5 space-y-2.5 transition-colors ${
                  isSelected
                    ? "bg-[var(--mint)]/45 border-[var(--brand)]/50"
                    : "bg-[var(--bg)]/55 border-[var(--line)]"
                } ${isInteractive ? "cursor-pointer hover:bg-[var(--in)]" : ""}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11.5px] font-bold text-[var(--mut)] tabular-nums shrink-0">
                        #{idx + 1}
                      </span>
                      <OutletDrilldownTrigger
                        item={item}
                        onSelectOutlet={onSelectOutlet}
                        buildOutletHref={buildOutletHref}
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                      <span className="text-[11.5px] text-[var(--mut)]">
                        {item.brandName}
                      </span>
                      {!item.isActive && (
                        <StatusPill variant="neutral">Nonaktif</StatusPill>
                      )}
                    </div>
                  </div>
                  <OutletTierBadge tier={item.tier} />
                </div>

                <div className="grid grid-cols-2 gap-2 text-[12px] tabular-nums">
                  <div className="rounded-[10px] bg-[var(--card)] border border-[var(--line)] px-2.5 py-2">
                    <div className="text-[11px] text-[var(--mut)]">
                      Hari Hijau (≥{repeatDailyTarget} repeat)
                    </div>
                    <div className="text-[13.5px] font-bold text-[var(--ink)] mt-0.5">
                      {item.greenDaysCount} hari
                    </div>
                  </div>
                  <div className="rounded-[10px] bg-[var(--card)] border border-[var(--line)] px-2.5 py-2">
                    <div className="text-[11px] text-[var(--mut)]">
                      Member Baru
                    </div>
                    <div className="text-[13.5px] font-bold text-[var(--ink)] mt-0.5">
                      {item.newMembersCount} / {item.newMembersTarget}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[12.5px] tabular-nums">
                    <span className="font-bold text-[var(--ink)]">
                      {item.totalScore}{" "}
                      <span className="text-[11.5px] font-normal text-[var(--mut)]">
                        / {item.maxTotalScore}
                      </span>
                    </span>
                    <span className="text-[11px] text-[var(--mut)]">
                      {item.repeatScore} hijau + {item.newMemberScore} baru (
                      {Math.round(segments.totalPct)}%)
                    </span>
                  </div>
                  <StackedOutletScoreBar item={item} />
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Tampilan Desktop (>= md): DataTable terstruktur */}
      <div className="hidden md:block">
        <DataTable
          columns={[
            "#",
            "Outlet",
            "Peringkat",
            `Hari Hijau (≥${repeatDailyTarget} repeat)`,
            "Member Baru (bulan ini)",
            "Total Skor",
          ]}
          isEmpty={visibleItems.length === 0}
          empty={
            <EmptyState
              icon={<Store size={22} />}
              title="Belum ada outlet aktif pada filter ini"
              description={
                inactiveCount > 0
                  ? `Terdapat ${inactiveCount} outlet Tahap 2 / Nonaktif pada bagian lipat di bawah.`
                  : "Sesuaikan filter brand/outlet atau matikan filter 'Hanya outlet aktif'."
              }
            />
          }
        >
          {visibleItems.map((item, idx) => {
            const segments = computeStackedScoreSegments({
              repeatScore: item.repeatScore,
              newMemberScore: item.newMemberScore,
              maxTotalScore: item.maxTotalScore,
            });
            const isSelected = selectedBranchId === item.branchId;

            return (
              <tr
                key={item.branchId}
                onClick={
                  onSelectOutlet
                    ? () => handleCardOrRowClick(item)
                    : undefined
                }
                className={`transition-colors ${
                  isSelected
                    ? "bg-[var(--mint)]/45"
                    : "hover:bg-[var(--in)]/55"
                } ${isInteractive ? "cursor-pointer" : ""}`}
              >
                <td className="px-3.5 py-2.5 align-middle text-[12px] font-semibold text-[var(--mut)] tabular-nums">
                  {idx + 1}
                </td>
                <td className="px-3.5 py-2.5 align-middle min-w-[190px]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <OutletDrilldownTrigger
                      item={item}
                      onSelectOutlet={onSelectOutlet}
                      buildOutletHref={buildOutletHref}
                    />
                    <StatusPill
                      variant={item.isActive ? "success" : "neutral"}
                    >
                      {item.isActive ? "Aktif" : "Nonaktif"}
                    </StatusPill>
                  </div>
                  <div className="text-[11.5px] text-[var(--mut)]">
                    {item.brandName}
                  </div>
                </td>
                <td className="px-3.5 py-2.5 align-middle whitespace-nowrap">
                  <OutletTierBadge tier={item.tier} />
                </td>
                <td className="px-3.5 py-2.5 align-middle whitespace-nowrap tabular-nums">
                  <span className="text-[13px] font-semibold text-[var(--ink)]">
                    {item.greenDaysCount} hari
                  </span>
                </td>
                <td className="px-3.5 py-2.5 align-middle whitespace-nowrap tabular-nums">
                  <span className="text-[13px] font-semibold text-[var(--ink)]">
                    {item.newMembersCount} / {item.newMembersTarget} member
                  </span>
                </td>
                <td className="px-3.5 py-2.5 align-middle min-w-[185px]">
                  <div className="flex items-center justify-between gap-2 text-[13px] font-bold text-[var(--ink)] tabular-nums">
                    <span>
                      {item.totalScore}{" "}
                      <span className="text-[11.5px] font-normal text-[var(--mut)]">
                        / {item.maxTotalScore}
                      </span>
                    </span>
                    <span className="text-[11px] font-medium text-[var(--mut)]">
                      {item.repeatScore} + {item.newMemberScore} (
                      {Math.round(segments.totalPct)}%)
                    </span>
                  </div>
                  <div className="mt-1.5">
                    <StackedOutletScoreBar item={item} />
                  </div>
                </td>
              </tr>
            );
          })}
        </DataTable>
      </div>

      {/* Bagian lipat khusus Outlet Tahap 2 / Nonaktif saat mode fokus aktif */}
      {onlyActive && inactiveCount > 0 && (
        <div className="mt-3.5 border-t border-[var(--line)] pt-3">
          <button
            type="button"
            aria-expanded={showInactiveDrawer}
            onClick={() => setShowInactiveDrawer((v) => !v)}
            className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-[12px] bg-[var(--bg)] border border-[var(--line)] text-[12.5px] font-semibold text-[var(--ink)] hover:bg-[var(--in)] transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <Store
                size={15}
                className="text-[var(--mut)] shrink-0"
                aria-hidden="true"
              />
              <span>Tahap 2 / Nonaktif ({inactiveCount})</span>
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
                <div
                  key={item.branchId}
                  onClick={
                    onSelectOutlet
                      ? () => handleCardOrRowClick(item)
                      : undefined
                  }
                  className={`rounded-[12px] bg-[var(--bg)]/60 border border-[var(--line)] px-3 py-2.5 flex items-center justify-between gap-2 ${
                    isInteractive
                      ? "cursor-pointer hover:bg-[var(--in)]"
                      : ""
                  }`}
                >
                  <div className="min-w-0">
                    <OutletDrilldownTrigger
                      item={item}
                      onSelectOutlet={onSelectOutlet}
                      buildOutletHref={buildOutletHref}
                    />
                    <div className="text-[11px] text-[var(--mut)] truncate">
                      {item.brandName} · Skor {item.totalScore}/
                      {item.maxTotalScore}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <OutletTierBadge tier={item.tier} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
