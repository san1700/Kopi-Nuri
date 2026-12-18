"use client";

import React, { useMemo, useState } from "react";
import { Building2, Store } from "lucide-react";
import { formatRupiah } from "@/lib/format";
import { EmptyState, StatusPill } from "@/components/ui/kopi-ui";

export interface BrandComparisonItem {
  brandId: string;
  brandName: string;
  isActive: boolean;
  memberCount: number;
  txCount: number;
  omzet: number;
  pointsEarned: number;
}

export interface OutletComparisonItem {
  branchId: string;
  branchName: string;
  brandId: string;
  brandName: string;
  isActive: boolean;
  memberCount: number;
  txCount: number;
  omzet: number;
  pointsEarned: number;
}

function getHeatmapTone(value: number, maxValue: number): string {
  if (value <= 0 || maxValue <= 0) {
    return "bg-[var(--bg)] text-[var(--mut)] border-[var(--line)]";
  }
  const ratio = value / maxValue;
  if (ratio <= 0.33) {
    return "bg-[#166534]/[0.07] dark:bg-[#56C279]/[0.10] text-[var(--ink)] border-[#166534]/15 dark:border-[#56C279]/20";
  }
  if (ratio <= 0.66) {
    return "bg-[#166534]/[0.13] dark:bg-[#56C279]/[0.18] text-[var(--ink)] border-[#166534]/25 dark:border-[#56C279]/30";
  }
  return "bg-[#166534]/[0.21] dark:bg-[#56C279]/[0.26] text-[#10331F] dark:text-[#EDF2EE] border-[#166534]/35 dark:border-[#56C279]/40 font-semibold";
}

function FilterToggle({
  label,
  checked,
  onToggle,
}: {
  label: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onToggle}
      className="inline-flex items-center gap-2 text-[12px] font-medium text-[var(--mut)] hover:text-[var(--ink)] cursor-pointer select-none"
    >
      <span
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
          checked
            ? "bg-[var(--brand)] border-[var(--brand)]"
            : "bg-[var(--in)] border-[var(--line)]"
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform ${
            checked ? "translate-x-4" : "translate-x-0.5"
          }`}
        />
      </span>
      <span className="text-left leading-tight">{label}</span>
    </button>
  );
}

/**
 * Perbandingan antar brand dengan Grouped Horizontal Bar (Omzet & Transaksi)
 * serta toggle untuk menyembunyikan brand non-aktif / Tahap 2 (aktif default).
 */
export function BrandComparisonCard({
  items,
  periodLabel,
}: {
  items: BrandComparisonItem[];
  periodLabel?: string;
}) {
  const [hideInactive, setHideInactive] = useState(true);

  const visibleItems = useMemo(() => {
    const filtered = hideInactive ? items.filter((b) => b.isActive) : items;
    return [...filtered].sort(
      (a, b) => b.omzet - a.omzet || b.txCount - a.txCount || a.brandName.localeCompare(b.brandName)
    );
  }, [items, hideInactive]);

  const maxOmzet = Math.max(...visibleItems.map((b) => b.omzet), 0);
  const maxTx = Math.max(...visibleItems.map((b) => b.txCount), 0);

  return (
    <div
      className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] px-5 py-[18px] min-w-0 flex flex-col"
      style={{ boxShadow: "var(--sh)" }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5 mb-3">
        <h2 className="text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ink)] flex items-center gap-2">
          <Building2 size={17} strokeWidth={1.75} className="text-[var(--brand)] shrink-0" />
          <span>Perbandingan antar brand</span>
          {periodLabel && (
            <span className="text-[11.5px] font-medium text-[var(--mut)]">
              · {periodLabel}
            </span>
          )}
        </h2>
        <FilterToggle
          label="Sembunyikan brand non-aktif / Tahap 2"
          checked={hideInactive}
          onToggle={() => setHideInactive((v) => !v)}
        />
      </div>

      {/* Legenda Grouped Bar */}
      <div className="flex flex-wrap items-center gap-4 text-[11.5px] font-medium text-[var(--mut)] mb-3 pb-2.5 border-b border-[var(--line)]">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-[3px] bg-[#166534] dark:bg-[#56C279]" />
          Omzet
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-[3px] bg-[var(--olive)]" />
          Transaksi
        </span>
      </div>

      {visibleItems.length === 0 ? (
        <EmptyState
          icon={<Store size={22} />}
          title="Belum ada brand aktif ditampilkan"
          description="Nonaktifkan filter Tahap 2 untuk melihat seluruh daftar brand."
        />
      ) : (
        <div className="space-y-3">
          {visibleItems.map((b) => {
            const omzetPct = maxOmzet > 0 ? (b.omzet / maxOmzet) * 100 : 0;
            const txPct = maxTx > 0 ? (b.txCount / maxTx) * 100 : 0;

            return (
              <div
                key={b.brandId}
                className="p-3.5 rounded-[14px] bg-[var(--in)]/70 border border-[var(--line)] space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-semibold text-[13.5px] text-[var(--ink)] truncate">
                      {b.brandName}
                    </span>
                    <StatusPill variant={b.isActive ? "success" : "neutral"}>
                      {b.isActive ? "Aktif" : "Tahap 2"}
                    </StatusPill>
                  </div>
                  <span className="text-[12px] text-[var(--mut)] tabular-nums shrink-0">
                    <span className="font-semibold text-[var(--ink)]">
                      {b.memberCount.toLocaleString("id-ID")}
                    </span>{" "}
                    member
                  </span>
                </div>

                {/* Grouped Horizontal Bars: Omzet & Transaksi */}
                <div className="space-y-1.5">
                  <div className="grid grid-cols-[64px_1fr_auto] items-center gap-2.5 text-[12px]">
                    <span className="text-[var(--mut)]">Omzet</span>
                    <div className="h-2 rounded-full bg-[var(--bg)] border border-[var(--line)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#166534] dark:bg-[#56C279] transition-all duration-300"
                        style={{ width: `${omzetPct}%` }}
                      />
                    </div>
                    <span className="font-semibold tabular-nums text-[var(--ink)] text-right whitespace-nowrap min-w-[84px]">
                      {formatRupiah(b.omzet)}
                    </span>
                  </div>

                  <div className="grid grid-cols-[64px_1fr_auto] items-center gap-2.5 text-[12px]">
                    <span className="text-[var(--mut)]">Transaksi</span>
                    <div className="h-2 rounded-full bg-[var(--bg)] border border-[var(--line)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[var(--olive)] transition-all duration-300"
                        style={{ width: `${txPct}%` }}
                      />
                    </div>
                    <span className="font-semibold tabular-nums text-[var(--ink)] text-right whitespace-nowrap min-w-[84px]">
                      {b.txCount.toLocaleString("id-ID")} tx
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Perbandingan antar outlet: Sorted Horizontal Bar + Matrix Heatmap responsif
 * tanpa min-width tabel yang menyebabkan kolom Omzet terpotong.
 */
export function OutletComparisonCard({
  items,
  periodLabel,
}: {
  items: OutletComparisonItem[];
  periodLabel?: string;
}) {
  const [onlyActive, setOnlyActive] = useState(true);

  const sortedItems = useMemo(() => {
    const filtered = onlyActive ? items.filter((o) => o.isActive) : items;
    return [...filtered].sort(
      (a, b) =>
        b.omzet - a.omzet ||
        b.txCount - a.txCount ||
        b.memberCount - a.memberCount ||
        a.branchName.localeCompare(b.branchName)
    );
  }, [items, onlyActive]);

  const maxOmzet = Math.max(...sortedItems.map((o) => o.omzet), 0);
  const maxMembers = Math.max(...sortedItems.map((o) => o.memberCount), 0);
  const maxTx = Math.max(...sortedItems.map((o) => o.txCount), 0);

  return (
    <div
      className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] px-5 py-[18px] min-w-0 flex flex-col"
      style={{ boxShadow: "var(--sh)" }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5 mb-3.5">
        <h2 className="text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ink)] flex items-center gap-2">
          <Store size={17} strokeWidth={1.75} className="text-[var(--brand)] shrink-0" />
          <span>
            Perbandingan antar outlet ({sortedItems.length}
            {onlyActive && sortedItems.length !== items.length ? `/${items.length}` : ""})
          </span>
          {periodLabel && (
            <span className="text-[11.5px] font-medium text-[var(--mut)]">
              · {periodLabel}
            </span>
          )}
        </h2>
        <FilterToggle
          label="Hanya outlet aktif"
          checked={onlyActive}
          onToggle={() => setOnlyActive((v) => !v)}
        />
      </div>

      {sortedItems.length === 0 ? (
        <EmptyState
          icon={<Store size={22} />}
          title="Tidak ada outlet aktif pada filter ini"
          description="Matikan filter 'Hanya outlet aktif' untuk melihat outlet berstatus nonaktif."
        />
      ) : (
        <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-0.5">
          {sortedItems.map((o, idx) => {
            const omzetBarPct = maxOmzet > 0 ? (o.omzet / maxOmzet) * 100 : 0;

            return (
              <div
                key={o.branchId}
                className="p-3.5 rounded-[14px] bg-[var(--in)]/70 border border-[var(--line)] space-y-2.5"
              >
                {/* Header Outlet & Omzet Lengkap (bebas clipping) */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold tabular-nums px-1.5 py-0.5 rounded-[6px] bg-[var(--bg)] border border-[var(--line)] text-[var(--mut)]">
                        #{idx + 1}
                      </span>
                      <span className="font-semibold text-[13.5px] text-[var(--ink)] break-words">
                        {o.branchName}
                      </span>
                      {!o.isActive && (
                        <StatusPill variant="neutral">Nonaktif</StatusPill>
                      )}
                    </div>
                    <div className="text-[12px] text-[var(--mut)] mt-0.5 truncate">
                      {o.brandName}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[14px] font-semibold tabular-nums text-[var(--ink)] whitespace-nowrap">
                      {formatRupiah(o.omzet)}
                    </div>
                    <div className="text-[11px] text-[var(--mut)]">Omzet total</div>
                  </div>
                </div>

                {/* Sorted Horizontal Bar */}
                <div className="h-2 rounded-full bg-[var(--bg)] border border-[var(--line)] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#143D29] dark:bg-[#56C279] transition-all duration-300"
                    style={{ width: `${omzetBarPct}%` }}
                  />
                </div>

                {/* Matrix Heatmap Cells */}
                <div className="grid grid-cols-3 gap-2 text-[11.5px]">
                  <div
                    className={`rounded-[9px] border px-2.5 py-1.5 flex items-center justify-between gap-1 ${getHeatmapTone(
                      o.memberCount,
                      maxMembers
                    )}`}
                  >
                    <span className="text-[11px] opacity-80">Member</span>
                    <span className="font-semibold tabular-nums">
                      {o.memberCount.toLocaleString("id-ID")}
                    </span>
                  </div>
                  <div
                    className={`rounded-[9px] border px-2.5 py-1.5 flex items-center justify-between gap-1 ${getHeatmapTone(
                      o.txCount,
                      maxTx
                    )}`}
                  >
                    <span className="text-[11px] opacity-80">Transaksi</span>
                    <span className="font-semibold tabular-nums">
                      {o.txCount.toLocaleString("id-ID")}
                    </span>
                  </div>
                  <div
                    className={`rounded-[9px] border px-2.5 py-1.5 flex items-center justify-between gap-1 ${getHeatmapTone(
                      o.omzet,
                      maxOmzet
                    )}`}
                  >
                    <span className="text-[11px] opacity-80">Omzet</span>
                    <span className="font-semibold tabular-nums truncate">
                      {o.omzet >= 1_000_000
                        ? `${(o.omzet / 1_000_000).toFixed(1).replace(".", ",")}jt`
                        : o.omzet >= 1_000
                        ? `${Math.round(o.omzet / 1_000)}rb`
                        : String(o.omzet)}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
