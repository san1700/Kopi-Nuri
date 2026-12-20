"use client";

import React from "react";
import Link from "next/link";
import { ArrowUpRight, Crown, MapPin, Trophy } from "lucide-react";
import { EmptyState, StatusPill } from "@/components/ui/kopi-ui";
import { getMemberInitials } from "@/lib/format";

export { getMemberInitials };

export interface TopMemberItem {
  id: string;
  code: string;
  name: string;
  totalEarned: number;
  balance: number;
  level: string;
  brandId: string;
  brandName: string;
  branchId: string;
  branchName: string;
}

/**
 * Hitung persentase panjang bar proporsi Perolehan Poin relatif terhadap peringkat #1.
 */
export function computeLeaderboardProportionPct(
  totalEarned: number,
  topTotalEarned: number
): number {
  if (topTotalEarned <= 0 || totalEarned <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((totalEarned / topTotalEarned) * 100)));
}

/**
 * Bangun tautan drill-down ke halaman Data Member dengan scope & kata kunci kode member.
 */
export function buildMemberDrilldownHref(member: {
  code: string;
  brandId?: string | null;
  branchId?: string | null;
}): string {
  const params = new URLSearchParams();
  if (member.brandId) params.set("brandId", member.brandId);
  if (member.branchId) params.set("branchId", member.branchId);
  if (member.code) params.set("search", member.code);
  const qs = params.toString();
  return qs ? `/admin/member?${qs}` : "/admin/member";
}

function LevelPill({
  level,
  onDark = false,
}: {
  level: string;
  onDark?: boolean;
}) {
  if (onDark) {
    const darkClasses =
      level === "Platinum"
        ? "bg-[#DDF3E4] text-[#0E4A22] border-[#9FD5AE]"
        : level === "Gold"
        ? "bg-[#F6F3D4] text-[#5C5208] border-[#DFD893]"
        : "bg-[#F3F5F1] text-[#12261A] border-[#DCE4DC]";
    return (
      <span
        className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-[11.5px] font-semibold leading-4 whitespace-nowrap ${darkClasses}`}
      >
        {level}
      </span>
    );
  }

  const variant =
    level === "Platinum" ? "success" : level === "Gold" ? "warn" : "neutral";
  return <StatusPill variant={variant}>{level}</StatusPill>;
}

function getRunnerUpCardStyles(rank: number) {
  if (rank === 2) {
    return {
      card: "bg-[#F7FAF7] border-[#DCE4DC] hover:border-[var(--brand)] hover:bg-[var(--card)]",
      rankBadge: "bg-[#E8EBE6] text-[#1F2E24] border-[#8A978E]",
      avatar: "bg-[#174A2E] text-white",
    };
  }
  if (rank === 3) {
    return {
      card: "bg-[#FAFBF8] border-[#DCE4DC] hover:border-[var(--brand)] hover:bg-[var(--card)]",
      rankBadge: "bg-[#FDE8D8] text-[#7C2D12] border-[#C2410C]/45",
      avatar: "bg-[var(--mint)] text-[var(--brand)] border border-[#B8DEC4]",
    };
  }
  return {
    card: "bg-[var(--card)] border-[var(--line)] hover:border-[var(--brand)]",
    rankBadge: "bg-[var(--in)] text-[var(--ink)] border-[var(--line)]",
    avatar: "bg-[var(--in)] text-[var(--ink)] border border-[var(--line)]",
  };
}

export function TopMembersCard({
  members,
  allMembersHref = "/admin/member",
  layout = "compact",
}: {
  members: TopMemberItem[];
  allMembersHref?: string;
  layout?: "compact" | "wide";
}) {
  const champion = members[0] ?? null;
  const runnersUp = members.slice(1);
  const isWide = layout === "wide";

  return (
    <div
      className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] px-5 py-[18px] min-w-0 flex flex-col"
      style={{ boxShadow: "var(--sh)" }}
    >
      <div className="flex items-start justify-between gap-2 mb-3.5">
        <div className="min-w-0">
          <h2 className="text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ink)] flex items-center gap-2">
            <Trophy
              size={17}
              strokeWidth={1.75}
              className="text-[var(--brand)] shrink-0"
              aria-hidden="true"
            />
            <span>Top 5 member</span>
          </h2>
          <p className="text-[12px] font-normal text-[var(--mut)] mt-0.5">
            Peringkat keseluruhan · Nama, Level Member &amp; Outlet
          </p>
        </div>
        <Link
          href={allMembersHref}
          className="text-[13px] font-semibold text-[var(--brand)] hover:underline whitespace-nowrap shrink-0"
        >
          Semua member
        </Link>
      </div>

      {!champion ? (
        <EmptyState
          icon={<Trophy size={24} />}
          title="Belum ada peringkat member"
          description="Daftarkan member dan catat transaksi pertama di kasir."
        />
      ) : isWide ? (
        <ol
          aria-label="Daftar peringkat Top 5 member"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3"
        >
          {members.map((m, idx) => {
            const rank = idx + 1;
            const isFirst = rank === 1;
            const styles = getRunnerUpCardStyles(rank);
            const initials = getMemberInitials(m.name);

            return (
              <li key={m.id} className="min-w-0">
                <Link
                  href={buildMemberDrilldownHref(m)}
                  className={`group h-full min-h-[168px] flex flex-col justify-between gap-3 rounded-[18px] border p-4 transition-all hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] ${
                    isFirst
                      ? "bg-gradient-to-br from-[#10331F] to-[#174A2E] border-[#1E6B35] text-white"
                      : styles.card
                  }`}
                  aria-label={`Peringkat ${rank}: ${m.name}, Level Member ${m.level}, Outlet ${m.branchName || "-"}. Buka data member.`}
                >
                  <div className="flex items-center justify-between gap-2">
                    {isFirst ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#78350F] border border-[#D97706]/50 text-[11px] font-bold tabular-nums">
                        <Crown size={11} strokeWidth={2.2} aria-hidden="true" />
                        <span>#1</span>
                      </span>
                    ) : (
                      <span
                        className={`inline-flex items-center justify-center h-6 min-w-[26px] px-2 rounded-full border text-[11px] font-bold tabular-nums ${styles.rankBadge}`}
                      >
                        #{rank}
                      </span>
                    )}
                    <LevelPill level={m.level} onDark={isFirst} />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span
                      aria-hidden="true"
                      className={`w-10 h-10 rounded-[12px] text-[13px] font-bold grid place-items-center shrink-0 tracking-tight ${
                        isFirst
                          ? "bg-[#E2F2E7] text-[#10331F] shadow-xs"
                          : styles.avatar
                      }`}
                    >
                      {initials}
                    </span>
                    <ArrowUpRight
                      size={15}
                      aria-hidden="true"
                      className={`transition-all group-hover:translate-x-0.5 group-hover:-translate-y-0.5 shrink-0 ${
                        isFirst
                          ? "text-[#B8D2C0] group-hover:text-white"
                          : "text-[var(--mut)] group-hover:text-[var(--brand)]"
                      }`}
                    />
                  </div>

                  <div className="min-w-0">
                    <div
                      className={`text-[14px] font-bold truncate transition-colors ${
                        isFirst
                          ? "text-white"
                          : "text-[var(--ink)] group-hover:text-[var(--brand)]"
                      }`}
                      title={m.name}
                    >
                      {m.name}
                    </div>
                    <div
                      className={`mt-1 flex items-center gap-1 text-[11.5px] min-w-0 ${
                        isFirst ? "text-[#D5EAD9]" : "text-[var(--mut)]"
                      }`}
                      title={m.branchName || "Outlet belum ditentukan"}
                    >
                      <MapPin
                        size={12}
                        strokeWidth={1.8}
                        className={`shrink-0 ${
                          isFirst ? "text-[#A8D5B5]" : ""
                        }`}
                        aria-hidden="true"
                      />
                      <span className="truncate">
                        {m.branchName || "Outlet belum ditentukan"}
                      </span>
                    </div>
                  </div>
                </Link>
              </li>
            );
          })}
        </ol>
      ) : (
        <div className="flex-1 flex flex-col gap-2.5">
          {/* Kartu Hero Peringkat #1 */}
          <Link
            href={buildMemberDrilldownHref(champion)}
            className="group relative overflow-hidden rounded-[18px] bg-gradient-to-br from-[#10331F] to-[#174A2E] border border-[#1E6B35] p-4 text-white transition-all hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] flex flex-col justify-between"
            aria-label={`Peringkat 1: ${champion.name}, Level Member ${champion.level}, Outlet ${champion.branchName || "-"}. Buka data member.`}
          >
            <div className="flex items-start justify-between gap-3 mb-3">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#FEF3C7] text-[#78350F] border border-[#D97706]/50 text-[11px] font-bold tracking-tight">
                <Crown size={12} strokeWidth={2.2} aria-hidden="true" />
                <span>Peringkat #1</span>
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <LevelPill level={champion.level} onDark />
                <ArrowUpRight
                  size={15}
                  aria-hidden="true"
                  className="text-[#B8D2C0] group-hover:text-white group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all"
                />
              </div>
            </div>

            <div className="flex items-center gap-3 min-w-0">
              <span
                aria-hidden="true"
                className="w-11 h-11 rounded-[14px] bg-[#E2F2E7] text-[#10331F] text-[14px] font-bold grid place-items-center shrink-0 shadow-xs"
              >
                {getMemberInitials(champion.name)}
              </span>
              <div className="min-w-0 flex-1">
                <div
                  className="text-[16px] font-bold tracking-[-0.015em] text-white truncate"
                  title={champion.name}
                >
                  {champion.name}
                </div>
                <div
                  className="mt-0.5 flex items-center gap-1.5 text-[12px] font-medium text-[#D5EAD9] min-w-0"
                  title={champion.branchName || "Outlet belum ditentukan"}
                >
                  <MapPin
                    size={13}
                    strokeWidth={1.85}
                    className="text-[#A8D5B5] shrink-0"
                    aria-hidden="true"
                  />
                  <span className="truncate">
                    {champion.branchName || "Outlet belum ditentukan"}
                  </span>
                </div>
              </div>
            </div>
          </Link>

          {/* Grid Kartu Peringkat #2–#5 */}
          {runnersUp.length > 0 && (
            <ol
              aria-label="Daftar peringkat Top 2 hingga 5 member"
              className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 flex-1"
            >
              {runnersUp.map((m, idx) => {
                const rank = idx + 2;
                const styles = getRunnerUpCardStyles(rank);
                const initials = getMemberInitials(m.name);

                return (
                  <li key={m.id} className="min-w-0">
                    <Link
                      href={buildMemberDrilldownHref(m)}
                      className={`group h-full flex flex-col justify-between gap-2.5 rounded-[16px] border p-3.5 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] ${styles.card}`}
                      aria-label={`Peringkat ${rank}: ${m.name}, Level Member ${m.level}, Outlet ${m.branchName || "-"}. Buka data member.`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center justify-center h-6 min-w-[26px] px-2 rounded-full border text-[11px] font-bold tabular-nums ${styles.rankBadge}`}
                        >
                          #{rank}
                        </span>
                        <div className="flex items-center gap-1.5 min-w-0">
                          <LevelPill level={m.level} />
                          <ArrowUpRight
                            size={13}
                            aria-hidden="true"
                            className="text-[var(--mut)] group-hover:text-[var(--brand)] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all shrink-0"
                          />
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          aria-hidden="true"
                          className={`w-9 h-9 rounded-[11px] text-[12px] font-bold grid place-items-center shrink-0 tracking-tight ${styles.avatar}`}
                        >
                          {initials}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div
                            className="text-[13.5px] font-bold text-[var(--ink)] truncate group-hover:text-[var(--brand)] transition-colors"
                            title={m.name}
                          >
                            {m.name}
                          </div>
                          <div
                            className="mt-0.5 flex items-center gap-1 text-[11.5px] font-normal text-[var(--mut)] min-w-0"
                            title={m.branchName || "Outlet belum ditentukan"}
                          >
                            <MapPin
                              size={12}
                              strokeWidth={1.75}
                              className="shrink-0"
                              aria-hidden="true"
                            />
                            <span className="truncate">
                              {m.branchName || "Outlet belum ditentukan"}
                            </span>
                          </div>
                        </div>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}
