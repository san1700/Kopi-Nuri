"use client";

import React from "react";
import Link from "next/link";
import {
  Gift,
  History,
  Plus,
  ShoppingBag,
  SlidersHorizontal,
} from "lucide-react";
import { EmptyState } from "@/components/ui/kopi-ui";

export type ActivityLedgerType = "EARN" | "REDEEM" | "BONUS" | "ADJUST";

export interface RecentActivityItem {
  id: string;
  type: ActivityLedgerType;
  points: number;
  note: string | null;
  createdAt: string | Date;
  member: { name: string; code: string };
  branch?: { id?: string; name: string; brandId?: string } | null;
}

export interface ActivityPresentation {
  typeLabel: "Belanja" | "Penukaran" | "Bonus" | "Koreksi";
  title: string;
  pointsText: string;
  isNegative: boolean;
  iconBgClass: string;
  badgeClass: string;
  iconKind: "earn" | "redeem" | "bonus" | "adjust";
}

const RAW_ACTIVITY_TYPES = new Set<string>([
  "EARN",
  "REDEEM",
  "BONUS",
  "ADJUST",
]);

function fallbackTitleForActivity(
  type: ActivityLedgerType,
  points: number
): string {
  switch (type) {
    case "EARN":
      return "Belanja di outlet";
    case "REDEEM":
      return "Penukaran voucher reward";
    case "BONUS":
      return "Bonus daftar member";
    case "ADJUST":
      return points < 0
        ? "Koreksi pengurangan poin"
        : "Koreksi penambahan poin";
  }
}

export function mapActivityPresentation(
  activity: Pick<RecentActivityItem, "type" | "points" | "note">
): ActivityPresentation {
  const { type, points, note } = activity;
  const trimmedNote = note?.trim() ?? "";
  const hasUsableNote =
    trimmedNote.length > 0 && !RAW_ACTIVITY_TYPES.has(trimmedNote.toUpperCase());
  const title = hasUsableNote
    ? trimmedNote
    : fallbackTitleForActivity(type, points);

  const absFormatted = Math.abs(points).toLocaleString("id-ID");
  const pointsText =
    points < 0 ? `-${absFormatted} poin` : `+${absFormatted} poin`;

  if (type === "EARN") {
    return {
      typeLabel: "Belanja",
      title,
      pointsText,
      isNegative: points < 0,
      iconBgClass: "bg-[var(--mint)] text-[var(--brand)]",
      badgeClass: "bg-[var(--mint)] text-[var(--brand)]",
      iconKind: "earn",
    };
  }

  if (type === "REDEEM") {
    return {
      typeLabel: "Penukaran",
      title,
      pointsText,
      isNegative: true,
      iconBgClass: "bg-[var(--badbg)] text-[var(--bad)]",
      badgeClass: "bg-[var(--badbg)] text-[var(--bad)]",
      iconKind: "redeem",
    };
  }

  if (type === "BONUS") {
    return {
      typeLabel: "Bonus",
      title,
      pointsText,
      isNegative: points < 0,
      iconBgClass: "bg-[var(--warnbg)] text-[var(--warn)]",
      badgeClass: "bg-[var(--warnbg)] text-[var(--warn)]",
      iconKind: "bonus",
    };
  }

  const isNegativeAdjust = points < 0;
  return {
    typeLabel: "Koreksi",
    title,
    pointsText,
    isNegative: isNegativeAdjust,
    iconBgClass: isNegativeAdjust
      ? "bg-[var(--badbg)] text-[var(--bad)]"
      : "bg-[var(--warnbg)] text-[var(--warn)]",
    badgeClass: isNegativeAdjust
      ? "bg-[var(--badbg)] text-[var(--bad)]"
      : "bg-[var(--warnbg)] text-[var(--warn)]",
    iconKind: "adjust",
  };
}

export function formatActivityTimeWib(createdAt: string | Date): string {
  const formatted = new Date(createdAt).toLocaleString("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
  return `${formatted} WIB`;
}

export function shouldShowActivityOutlet(
  role: "GM" | "SM" | "CASHIER",
  scopedBranchId: string
): boolean {
  return role === "GM" && (!scopedBranchId || scopedBranchId === "ALL");
}

export function buildActivityMetaLine(options: {
  memberName: string;
  branchName?: string | null;
  showOutlet: boolean;
  createdAt: string | Date;
}): string {
  const parts = [options.memberName.trim() || "Member"];
  const branch = options.branchName?.trim();
  if (options.showOutlet && branch) {
    parts.push(branch);
  }
  parts.push(formatActivityTimeWib(options.createdAt));
  return parts.join(" · ");
}

export function buildActivityHistoryHref(
  activity: Pick<RecentActivityItem, "member" | "branch">,
  options?: { isGm?: boolean }
): string {
  const params = new URLSearchParams();
  if (options?.isGm && activity.branch?.brandId && activity.branch?.id) {
    params.set("brandId", activity.branch.brandId);
    params.set("branchId", activity.branch.id);
  }
  const searchQuery = activity.member.code?.trim() || activity.member.name?.trim();
  if (searchQuery) {
    params.set("search", searchQuery);
  }
  const qs = params.toString();
  return qs ? `/admin/riwayat?${qs}` : "/admin/riwayat";
}

export function ActivitySemanticIcon({
  iconKind,
}: {
  iconKind: ActivityPresentation["iconKind"];
}) {
  switch (iconKind) {
    case "earn":
      return <ShoppingBag size={16} strokeWidth={1.85} aria-hidden="true" />;
    case "redeem":
      return <Gift size={16} strokeWidth={1.85} aria-hidden="true" />;
    case "bonus":
      return <Plus size={16} strokeWidth={2} aria-hidden="true" />;
    case "adjust":
      return <SlidersHorizontal size={15} strokeWidth={1.85} aria-hidden="true" />;
  }
}

export function RecentActivitiesCard({
  activities,
  role,
  scopedBranchId,
}: {
  activities: RecentActivityItem[];
  role: "GM" | "SM" | "CASHIER";
  scopedBranchId: string;
}) {
  const isGm = role === "GM";
  const showOutlet = shouldShowActivityOutlet(role, scopedBranchId);

  return (
    <section
      aria-labelledby="recent-activities-heading"
      className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 sm:px-5 sm:py-[18px] min-w-0"
      style={{ boxShadow: "var(--sh)" }}
    >
      <div className="flex items-start justify-between gap-2 mb-3">
        <div className="min-w-0">
          <h2
            id="recent-activities-heading"
            className="text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ink)]"
          >
            5 aktivitas terbaru
          </h2>
          <p className="text-[12px] font-normal text-[var(--mut)] mt-0.5">
            5 transaksi terakhir
          </p>
        </div>
        <Link
          href="/admin/riwayat"
          className="text-[13px] font-semibold text-[var(--brand)] hover:underline whitespace-nowrap shrink-0 mt-0.5"
        >
          Lihat semua
        </Link>
      </div>

      {activities.length === 0 ? (
        <EmptyState
          icon={<History size={24} aria-hidden="true" />}
          title="Belum ada aktivitas poin"
          description="Aktivitas belanja, bonus, dan penukaran akan muncul di sini."
        />
      ) : (
        <ul className="divide-y divide-[var(--line)]">
          {activities.map((act) => {
            const pres = mapActivityPresentation(act);
            const timeText = formatActivityTimeWib(act.createdAt);
            const metaLine = buildActivityMetaLine({
              memberName: act.member.name,
              branchName: act.branch?.name,
              showOutlet,
              createdAt: act.createdAt,
            });
            const href = buildActivityHistoryHref(act, { isGm });
            const isoDate = new Date(act.createdAt).toISOString();

            return (
              <li key={act.id} className="py-1 first:pt-0 last:pb-0">
                <Link
                  href={href}
                  className="group grid grid-cols-[36px_1fr_auto] items-center gap-2.5 sm:gap-3 py-2 -mx-2 px-2 rounded-[12px] hover:bg-[var(--in)]/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
                >
                  <span
                    aria-hidden="true"
                    className={`w-9 h-9 rounded-[10px] grid place-items-center shrink-0 ${pres.iconBgClass}`}
                  >
                    <ActivitySemanticIcon iconKind={pres.iconKind} />
                  </span>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`inline-flex items-center text-[11px] leading-4 font-semibold px-2 py-[2px] rounded-full whitespace-nowrap shrink-0 ${pres.badgeClass}`}
                      >
                        {pres.typeLabel}
                      </span>
                      <span
                        className="text-[13px] font-semibold text-[var(--ink)] truncate group-hover:text-[var(--brand)] transition-colors"
                        title={pres.title}
                      >
                        {pres.title}
                      </span>
                    </div>

                    <div
                      className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11.5px] font-normal text-[var(--mut)] mt-0.5 min-w-0"
                      title={metaLine}
                    >
                      <span
                        className="truncate max-w-[150px] sm:max-w-[200px] text-[var(--ink)]/80 font-medium"
                        title={act.member.name}
                      >
                        {act.member.name}
                      </span>
                      {showOutlet && act.branch?.name && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span
                            className="shrink-0 whitespace-nowrap"
                            title={act.branch.name}
                          >
                            {act.branch.name}
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <time
                        dateTime={isoDate}
                        className="shrink-0 whitespace-nowrap tabular-nums"
                      >
                        {timeText}
                      </time>
                    </div>
                  </div>

                  <span
                    className={`text-[12.5px] sm:text-[13px] font-semibold whitespace-nowrap tabular-nums text-right min-w-[66px] sm:min-w-[78px] ${
                      pres.isNegative
                        ? "text-[var(--bad)]"
                        : "text-[var(--brand)]"
                    }`}
                  >
                    {pres.pointsText}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
