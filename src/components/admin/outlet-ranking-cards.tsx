"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Award, CalendarCheck2, Store, Trophy, UserPlus } from "lucide-react";
import type {
  OutletMonthlyRanking,
  OutletRankingTier,
} from "@/lib/outlet-ranking";
import { DataTable, EmptyState, StatusPill } from "@/components/ui/kopi-ui";

const TIER_STYLES: Record<
  OutletRankingTier,
  { badge: string; dot: string; bar: string; ring: string }
> = {
  Putih: {
    badge:
      "bg-white dark:bg-[#1E2E24] text-[#334155] dark:text-[#E2E8F0] border-[#CBD5E1] dark:border-[#475569]",
    dot: "bg-[#94A3B8]",
    bar: "bg-[#64748B] dark:bg-[#94A3B8]",
    ring: "border-[#CBD5E1] dark:border-[#334155]",
  },
  Silver: {
    badge:
      "bg-[#E2E8F0] dark:bg-[#334155] text-[#1E293B] dark:text-[#F8FAFC] border-[#94A3B8] dark:border-[#64748B]",
    dot: "bg-[#64748B] dark:bg-[#CBD5E1]",
    bar: "bg-[#475569] dark:bg-[#CBD5E1]",
    ring: "border-[#94A3B8]/60 dark:border-[#64748B]",
  },
  Gold: {
    badge:
      "bg-[#FEF3C7] dark:bg-[#78350F]/45 text-[#92400E] dark:text-[#FDE68A] border-[#F59E0B]/60 dark:border-[#F59E0B]/50",
    dot: "bg-[#D97706] dark:bg-[#FBBF24]",
    bar: "bg-[#D97706] dark:bg-[#FBBF24]",
    ring: "border-[#F59E0B]/45",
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
      <span className={`w-2 h-2 rounded-full shrink-0 ${style.dot}`} />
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
            <Award size={20} strokeWidth={1.85} />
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
        <div className="h-2.5 rounded-full bg-[var(--in)] border border-[var(--line)] overflow-hidden">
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

          <div className="h-2 rounded-full bg-[var(--bg)] border border-[var(--line)] overflow-hidden">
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
              <UserPlus size={16} className="text-[var(--olive)] shrink-0" />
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

          <div className="h-2 rounded-full bg-[var(--bg)] border border-[var(--line)] overflow-hidden">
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

/**
 * Rekap Peringkat Outlet seluruh outlet dalam scope untuk Dashboard GM.
 */
export function GmOutletRankingSummaryCard({
  items,
}: {
  items: OutletMonthlyRanking[];
}) {
  const [onlyActive, setOnlyActive] = useState(false);

  const visibleItems = useMemo(() => {
    return onlyActive ? items.filter((item) => item.isActive) : items;
  }, [items, onlyActive]);

  const counts = useMemo(() => {
    let gold = 0;
    let silver = 0;
    let putih = 0;
    for (const item of visibleItems) {
      if (item.tier === "Gold") gold += 1;
      else if (item.tier === "Silver") silver += 1;
      else putih += 1;
    }
    return { gold, silver, putih };
  }, [visibleItems]);

  const monthLabel = items[0]?.monthLabel ?? "Bulan Berjalan";

  return (
    <section
      aria-label="Rekap Peringkat Outlet"
      className="mt-4 bg-[var(--card)] border border-[var(--line)] rounded-[20px] px-5 py-[18px] min-w-0"
      style={{ boxShadow: "var(--sh)" }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3.5">
        <div>
          <h2 className="text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ink)] flex items-center gap-2">
            <Trophy
              size={17}
              strokeWidth={1.75}
              className="text-[var(--brand)] shrink-0"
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

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] tabular-nums">
            <span className="px-2.5 py-1 rounded-full bg-[#FEF3C7] dark:bg-[#78350F]/45 text-[#92400E] dark:text-[#FDE68A] font-semibold">
              Gold: {counts.gold}
            </span>
            <span className="px-2.5 py-1 rounded-full bg-[#E2E8F0] dark:bg-[#334155] text-[#1E293B] dark:text-[#F8FAFC] font-semibold">
              Silver: {counts.silver}
            </span>
            <span className="px-2.5 py-1 rounded-full bg-[var(--in)] border border-[var(--line)] text-[var(--ink)] font-semibold">
              Putih: {counts.putih}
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
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
                onlyActive
                  ? "bg-[var(--brand)] border-[var(--brand)]"
                  : "bg-[var(--in)] border-[var(--line)]"
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform ${
                  onlyActive ? "translate-x-4" : "translate-x-0.5"
                }`}
              />
            </span>
            <span>Hanya outlet aktif</span>
          </button>
        </div>
      </div>

      <DataTable
        columns={[
          "#",
          "Outlet",
          "Peringkat",
          "Hari Hijau (≥5 repeat)",
          "Member Baru (bulan ini)",
          "Total Skor",
        ]}
        isEmpty={visibleItems.length === 0}
        empty={
          <EmptyState
            icon={<Store size={22} />}
            title="Tidak ada outlet pada filter ini"
            description="Sesuaikan filter brand/outlet atau matikan filter 'Hanya outlet aktif'."
          />
        }
      >
        {visibleItems.map((item, idx) => {
          const pct = Math.min(
            100,
            Math.round((item.totalScore / item.maxTotalScore) * 100)
          );
          const style = TIER_STYLES[item.tier];

          return (
            <tr key={item.branchId} className="hover:bg-[var(--in)]/40">
              <td className="px-3.5 py-2.5 align-middle text-[12px] font-semibold text-[var(--mut)] tabular-nums">
                {idx + 1}
              </td>
              <td className="px-3.5 py-2.5 align-middle min-w-[180px]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[13px] font-semibold text-[var(--ink)]">
                    {item.branchName}
                  </span>
                  <StatusPill variant={item.isActive ? "success" : "neutral"}>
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
                <div className="text-[13px] font-semibold text-[var(--ink)]">
                  {item.greenDaysCount} hari hijau
                </div>
                <div className="text-[11px] text-[var(--mut)]">
                  Skor {item.repeatScore} / 75
                </div>
              </td>
              <td className="px-3.5 py-2.5 align-middle whitespace-nowrap tabular-nums">
                <div className="text-[13px] font-semibold text-[var(--ink)]">
                  {item.newMembersCount} / {item.newMembersTarget} member
                </div>
                <div className="text-[11px] text-[var(--mut)]">
                  Skor {item.newMemberScore} / 75
                </div>
              </td>
              <td className="px-3.5 py-2.5 align-middle min-w-[140px]">
                <div className="flex items-center justify-between gap-2 text-[13px] font-bold text-[var(--ink)] tabular-nums">
                  <span>
                    {item.totalScore}{" "}
                    <span className="text-[11.5px] font-normal text-[var(--mut)]">
                      / {item.maxTotalScore}
                    </span>
                  </span>
                  <span className="text-[11px] font-medium text-[var(--mut)]">
                    {pct}%
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-[var(--in)] border border-[var(--line)] overflow-hidden mt-1">
                  <div
                    className={`h-full rounded-full ${style.bar}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </td>
            </tr>
          );
        })}
      </DataTable>
    </section>
  );
}
