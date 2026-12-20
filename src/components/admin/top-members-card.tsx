"use client";

import React from "react";
import Link from "next/link";
import { ChevronRight, Trophy } from "lucide-react";
import { EmptyState, StatusPill } from "@/components/ui/kopi-ui";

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
 * Ambil inisial 2 huruf dari nama member untuk avatar leaderboard.
 */
export function getMemberInitials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .map((w) => w.replace(/[^a-zA-Z0-9]/g, ""))
    .filter(Boolean);

  if (words.length === 0) return "MB";
  if (words.length === 1) {
    return words[0].slice(0, 2).toUpperCase();
  }
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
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

function LevelPill({ level }: { level: string }) {
  const variant =
    level === "Platinum" ? "success" : level === "Gold" ? "warn" : "neutral";
  return <StatusPill variant={variant}>{level}</StatusPill>;
}

function getPodiumStyles(rank: number) {
  if (rank === 1) {
    return {
      row: "bg-[var(--mint)]/45 border-[var(--brand)]/30 hover:border-[var(--brand)]",
      rankBadge: "bg-[#FEF3C7] text-[#78350F] border-[#D97706]/50",
      avatar: "bg-[var(--brand)] text-white border border-[var(--brand)]",
      barFill: "bg-[var(--brand)]",
    };
  }
  if (rank === 2) {
    return {
      row: "bg-[var(--in)]/70 border-[var(--line)] hover:border-[var(--brand)]",
      rankBadge: "bg-[#E2E8F0] text-[#1E293B] border-[#64748B]/45",
      avatar: "bg-[#1F4E2D] text-white border border-[#1F4E2D]",
      barFill: "bg-[#246A3D]",
    };
  }
  if (rank === 3) {
    return {
      row: "bg-[var(--in)]/45 border-[var(--line)] hover:border-[var(--brand)]",
      rankBadge: "bg-[#FDE8D8] text-[#7C2D12] border-[#C2410C]/45",
      avatar: "bg-[var(--mint)] text-[var(--brand)] border border-[var(--brand)]/30",
      barFill: "bg-[#2B7646]",
    };
  }
  return {
    row: "bg-[var(--card)] border-[var(--line)] hover:border-[var(--brand)]",
    rankBadge: "bg-[var(--in)] text-[var(--mut)] border-[var(--line)]",
    avatar: "bg-[var(--in)] text-[var(--ink)] border border-[var(--line)]",
    barFill: "bg-[#357E4F]",
  };
}

export function TopMembersCard({
  members,
  showBranchMeta = false,
  allMembersHref = "/admin/member",
}: {
  members: TopMemberItem[];
  showBranchMeta?: boolean;
  allMembersHref?: string;
}) {
  const topTotalEarned = members[0]?.totalEarned ?? 0;

  return (
    <div
      className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] px-5 py-[18px] min-w-0 flex flex-col"
      style={{ boxShadow: "var(--sh)" }}
    >
      <div className="flex items-start justify-between gap-2 mb-3">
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
            Peringkat keseluruhan
          </p>
        </div>
        <Link
          href={allMembersHref}
          className="text-[13px] font-semibold text-[var(--brand)] hover:underline whitespace-nowrap shrink-0"
        >
          Semua member
        </Link>
      </div>

      {members.length === 0 ? (
        <EmptyState
          icon={<Trophy size={24} />}
          title="Belum ada peringkat member"
          description="Daftarkan member dan catat transaksi pertama di kasir."
        />
      ) : (
        <div className="flex-1">
          <div
            aria-hidden="true"
            className="hidden sm:grid sm:grid-cols-[minmax(0,1fr)_96px_138px] sm:items-center sm:gap-3 px-3 pb-2 mb-2 border-b border-[var(--line)] text-[11.5px] font-medium text-[var(--mut)]"
          >
            <span>Member</span>
            <span className="text-center">Level Member</span>
            <span className="text-right">Perolehan Poin</span>
          </div>

          <ol
            aria-label="Peringkat Top 5 member berdasarkan perolehan poin"
            className="space-y-2"
          >
            {members.map((m, idx) => {
              const rank = idx + 1;
              const podium = getPodiumStyles(rank);
              const pct = computeLeaderboardProportionPct(
                m.totalEarned,
                topTotalEarned
              );
              const initials = getMemberInitials(m.name);
              const href = buildMemberDrilldownHref(m);

              return (
                <li key={m.id}>
                  <Link
                    href={href}
                    className={`group block rounded-[14px] border px-3 py-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] ${podium.row}`}
                    aria-label={`Peringkat ${rank}: ${m.name}, Level Member ${m.level}, Perolehan Poin ${m.totalEarned.toLocaleString("id-ID")}, Saldo Poin ${m.balance.toLocaleString("id-ID")}. Buka data member.`}
                  >
                    <div className="flex flex-col sm:grid sm:grid-cols-[minmax(0,1fr)_96px_138px] sm:items-center gap-2 sm:gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-6 h-6 rounded-[8px] border text-[11.5px] font-bold grid place-items-center tabular-nums shrink-0 ${podium.rankBadge}`}
                        >
                          {rank}
                        </span>
                        <span
                          aria-hidden="true"
                          className={`w-9 h-9 rounded-[11px] text-[12px] font-bold grid place-items-center shrink-0 tracking-tight ${podium.avatar}`}
                        >
                          {initials}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div
                            className="text-[13.5px] font-semibold text-[var(--ink)] truncate group-hover:text-[var(--brand)] transition-colors"
                            title={m.name}
                          >
                            {m.name}
                          </div>
                          <div className="text-[11.5px] font-normal text-[var(--mut)] flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums">
                            <span className="font-mono">{m.code}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              Saldo {m.balance.toLocaleString("id-ID")} poin
                            </span>
                            {showBranchMeta && m.branchName ? (
                              <>
                                <span aria-hidden="true">·</span>
                                <span
                                  className="truncate max-w-[130px]"
                                  title={m.branchName}
                                >
                                  {m.branchName}
                                </span>
                              </>
                            ) : null}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pl-[70px] sm:pl-0 sm:contents">
                        <div className="flex items-center gap-1.5 sm:justify-center whitespace-nowrap">
                          <span className="text-[11px] font-medium text-[var(--mut)] sm:hidden">
                            Level Member:
                          </span>
                          <LevelPill level={m.level} />
                        </div>

                        <div className="text-right whitespace-nowrap flex items-center justify-end gap-1.5">
                          <div>
                            <div className="text-[13.5px] font-bold text-[var(--ink)] tabular-nums">
                              {m.totalEarned.toLocaleString("id-ID")} poin
                            </div>
                            <div className="text-[10.5px] font-normal text-[var(--mut)] sm:hidden">
                              Perolehan Poin
                            </div>
                          </div>
                          <ChevronRight
                            size={14}
                            aria-hidden="true"
                            className="text-[var(--mut)] group-hover:text-[var(--brand)] group-hover:translate-x-0.5 transition-all shrink-0"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="mt-2 sm:pl-[74px]">
                      <div
                        role="progressbar"
                        aria-valuenow={pct}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`Proporsi perolehan poin ${m.name}: ${pct}% dari peringkat teratas`}
                        className="h-1.5 w-full rounded-full bg-[var(--in)] border border-[var(--line)] overflow-hidden"
                      >
                        <div
                          className={`h-full rounded-full transition-all ${podium.barFill}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </div>
  );
}
