"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, List, Store } from "lucide-react";
import { getOutletCounts } from "@/app/actions/gm-drilldown";
import { useGmScope } from "@/components/admin/gm-scope";
import type { OutletCounts } from "@/lib/gm-drilldown";
import { BrandLogo } from "@/components/ui/brand-logo";
import { PageHeader, StatusPill } from "@/components/ui/kopi-ui";
import { btnSecondary } from "@/components/ui/overlay";

const num = (n: number) => n.toLocaleString("id-ID");
const NO_COUNTS: OutletCounts = { members: 0, activeMembers: 0, mutations7d: 0, lastMutationAt: null };

const formatLast = (iso: string) =>
  new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  }).format(new Date(iso));

function sumCounts(list: OutletCounts[]): OutletCounts {
  return list.reduce(
    (sum, c) => ({
      members: sum.members + c.members,
      activeMembers: sum.activeMembers + c.activeMembers,
      mutations7d: sum.mutations7d + c.mutations7d,
      // Keduanya ISO UTC, jadi urutan teks sama dengan urutan waktu
      lastMutationAt:
        (sum.lastMutationAt ?? "") > (c.lastMutationAt ?? "")
          ? sum.lastMutationAt
          : c.lastMutationAt,
    }),
    NO_COUNTS
  );
}

/** Pintu masuk GM ke Data member dan Riwayat poin: pilih Brand, lalu pilih outletnya. */
export function GmScopeCards({ title, kind }: { title: string; kind: "member" | "ledger" }) {
  const gm = useGmScope();
  const pathname = usePathname();
  const [counts, setCounts] = useState<Record<string, OutletCounts> | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    getOutletCounts()
      .then((res) => active && setCounts(res))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [attempt]);

  if (!gm) return null;
  return (
    <div>
      <PageHeader
        title={title}
        subtitle="Pilih Brand dulu, lalu outletnya"
        actions={
          <Link href={gm.href(pathname, { semua: "1" })} className={btnSecondary}>
            <List size={16} aria-hidden="true" />
            {gm.allLabel}
          </Link>
        }
      />
      {failed && (
        <p role="alert" className="mb-3 text-[13px] text-[var(--mut)]">
          Angkanya gagal dimuat.{" "}
          <button
            type="button"
            onClick={() => {
              setFailed(false);
              setAttempt((n) => n + 1);
            }}
            className="font-semibold text-[var(--brand)] underline underline-offset-4 cursor-pointer"
          >
            Coba lagi
          </button>
        </p>
      )}
      <ScopeCards
        need="outlet"
        stats={(outletIds) => {
          const total = counts && sumCounts(outletIds.map((id) => counts[id] ?? NO_COUNTS));
          return {
            amount: total && (kind === "member" ? total.members : total.mutations7d),
            text: describe(kind, total),
          };
        }}
      />
    </div>
  );
}

/**
 * Kartu pilih Brand; dengan `need="outlet"`, kartu outletnya menyusul setelah Brand dipilih.
 * Yang sudah buka menampilkan `stats`, atau `action` kalau halamannya tidak punya angka.
 */
export function ScopeCards({
  need,
  action,
  stats,
}: {
  need: "brand" | "outlet";
  action?: string;
  stats?: (outletIds: string[]) => { amount: number | null; text: string };
}) {
  const gm = useGmScope();
  if (!gm) return null;
  const brand = need === "outlet" ? gm.brand : null;
  const cards = brand
    ? gm.outlets
        .filter((o) => o.brandId === brand.id)
        .map((o) => ({
          id: o.id,
          name: o.name,
          isActive: o.isActive,
          note: o.isActive ? "Aktif" : null,
          closedLabel: "Nonaktif",
          stat: stats?.([o.id]),
          icon: (
            <span
              aria-hidden="true"
              className={`grid size-14 shrink-0 place-items-center rounded-[16px] ${
                o.isActive ? "bg-white/15" : "bg-[var(--in)] text-[var(--mut)]"
              }`}
            >
              <Store size={24} strokeWidth={1.75} />
            </span>
          ),
          pick: () => gm.setScope(brand.id, o.id),
        }))
    : gm.brands.map((b) => {
        const outlets = gm.outlets.filter((o) => o.brandId === b.id);
        const open = outlets.filter((o) => o.isActive).length;
        return {
          id: b.id,
          name: b.name,
          isActive: b.isActive,
          note: open ? `${open} dari ${outlets.length} outlet aktif` : `${outlets.length} outlet`,
          closedLabel: "Belum rilis",
          stat: stats?.(outlets.map((o) => o.id)),
          icon: (
            <BrandLogo
              brand={b}
              className="size-14 rounded-[16px] border border-[var(--line)] text-[16px]"
            />
          ),
          pick: () => gm.setScope(b.id, ""),
        };
      });

  return (
    <div aria-busy={gm.pending} className={`transition-opacity ${gm.pending ? "opacity-60" : ""}`}>
      <h2 className={brand ? "mb-3 text-[16.5px] font-bold tracking-[-0.02em]" : "sr-only"}>
        {brand ? "Pilih outlet" : "Pilih Brand"}
      </h2>
      <ul className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
        {cards.map(({ id, name, isActive, note, closedLabel, stat, icon, pick }) => {
          const mut = isActive ? "text-[#D5EAD9]" : "text-[var(--mut)]";
          return (
            <li
              key={id}
              className={`notch-card notch-link flex flex-col justify-between gap-5 p-4 sm:p-5 ${
                stats ? "sm:min-h-[180px]" : "sm:min-h-[148px]"
              } ${isActive ? "notch-card-hero text-white" : "notch-card-stat"}`}
            >
              <span aria-hidden="true" className="notch-corner">
                <ArrowUpRight size={18} />
              </span>
              <div className="flex min-w-0 items-center gap-3 pr-10">
                {icon}
                <div className="min-w-0">
                  <h3 className="text-[16.5px] font-bold leading-snug tracking-[-0.02em] text-balance">
                    <button
                      type="button"
                      onClick={pick}
                      className={`text-left cursor-pointer outline-none after:absolute after:inset-0 after:rounded-[20px] focus-visible:after:ring-2 ${
                        isActive
                          ? "focus-visible:after:ring-[#7FCF98]"
                          : "focus-visible:after:ring-[var(--brand)]"
                      }`}
                    >
                      {name}
                    </button>
                  </h3>
                  {note && <p className={`text-[13px] ${mut}`}>{note}</p>}
                </div>
              </div>
              {/* Yang belum buka tidak punya angka, kecuali datanya memang ada */}
              {stat && (isActive || stat.amount) ? (
                <p>
                  <strong className="block text-[34px] font-bold leading-none tracking-[-0.03em] tabular-nums sm:text-[40px]">
                    {stat.amount === null ? "–" : num(stat.amount)}
                  </strong>
                  <span className={`mt-1.5 block text-[13px] ${mut}`}>{stat.text}</span>
                </p>
              ) : isActive ? (
                <p className="text-[13.5px] font-semibold">{action}</p>
              ) : (
                <p className="self-start">
                  <StatusPill variant="neutral">{closedLabel}</StatusPill>
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function describe(kind: "member" | "ledger", total: OutletCounts | null) {
  if (kind === "ledger") {
    return total?.lastMutationAt
      ? `mutasi 7 hari terakhir · terakhir ${formatLast(total.lastMutationAt)}`
      : "mutasi 7 hari terakhir";
  }
  if (!total?.members) return "member";
  return total.activeMembers === total.members
    ? "member, semua aktif"
    : `member · ${num(total.activeMembers)} aktif`;
}
