"use client";

import React, { useEffect, useState, useCallback } from "react";
import Image from "next/image";
import {
  ArrowLeft,
  Building2,
  ChevronRight,
  History,
  Loader2,
  Store,
  Trophy,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  getGmBrandCards,
  getGmOutletCardsByBrand,
  getOutletSummaryAndTop10,
} from "@/app/actions/gm-drilldown";
import type {
  GmBrandCard,
  GmOutletCardsResult,
  OutletSummaryAndTop10,
} from "@/lib/gm-drilldown";
import type { MemberLevel } from "@/lib/points";
import {
  EmptyState,
  PageHeader,
  StatCard,
  StatusPill,
} from "@/components/ui/kopi-ui";

interface GmDrilldownViewProps {
  mode: "member" | "ledger";
  pageTitle: string;
  initialBrandId?: string | null;
  initialBranchId?: string | null;
  onOutletReset?: () => void;
  renderOutletContent: (ctx: {
    brandId: string;
    brandName: string;
    branchId: string;
    branchName: string;
    isInitialDrilldown: boolean;
  }) => React.ReactNode;
}

function levelPillVariant(level: MemberLevel) {
  if (level === "Platinum") return "success" as const;
  if (level === "Gold") return "warn" as const;
  return "neutral" as const;
}

function BrandAvatar({
  name,
  logoUrl,
  primaryColor,
}: {
  name: string;
  logoUrl: string | null;
  primaryColor: string;
}) {
  if (logoUrl) {
    return (
      <div className="w-14 h-11 rounded-[12px] bg-white border border-[var(--line)] px-1.5 py-1 flex items-center justify-center shrink-0 overflow-hidden">
        <Image
          src={logoUrl}
          alt={name}
          width={48}
          height={36}
          className="object-contain w-full h-full"
        />
      </div>
    );
  }
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
  return (
    <div
      className="w-11 h-11 rounded-[12px] flex items-center justify-center text-white font-bold text-[14px] shrink-0"
      style={{ backgroundColor: primaryColor || "#1F5C2E" }}
    >
      {initials || "BN"}
    </div>
  );
}

export function GmDrilldownView({
  mode,
  pageTitle,
  initialBrandId = null,
  initialBranchId = null,
  onOutletReset,
  renderOutletContent,
}: GmDrilldownViewProps) {
  const [selectedBrandId, setSelectedBrandId] = useState<string | null>(
    initialBrandId
  );
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(
    initialBranchId
  );
  const [isInitialSession, setIsInitialSession] = useState(
    Boolean(initialBranchId)
  );

  const [brandCards, setBrandCards] = useState<GmBrandCard[]>([]);
  const [loadingBrands, setLoadingBrands] = useState(true);

  const [outletData, setOutletData] = useState<GmOutletCardsResult | null>(null);
  const [loadingOutlets, setLoadingOutlets] = useState(Boolean(initialBrandId));

  const [outletSummary, setOutletSummary] =
    useState<OutletSummaryAndTop10 | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(Boolean(initialBranchId));

  const loadOutletCards = useCallback(
    (brandId: string, isCancelled?: () => boolean) => {
      getGmOutletCardsByBrand(brandId)
        .then((res) => {
          if (!isCancelled?.()) {
            setOutletData(res);
          }
        })
        .catch((err: unknown) => {
          if (!isCancelled?.()) {
            toast.error(
              err instanceof Error ? err.message : "Gagal memuat daftar Outlet"
            );
          }
        })
        .finally(() => {
          if (!isCancelled?.()) {
            setLoadingOutlets(false);
          }
        });
    },
    []
  );

  const loadOutletSummary = useCallback(
    (
      branchId: string,
      options?: {
        isCancelled?: () => boolean;
        syncBrandIfMissing?: boolean;
      }
    ) => {
      getOutletSummaryAndTop10(branchId)
        .then((res) => {
          if (!options?.isCancelled?.()) {
            setOutletSummary(res);
            if (options?.syncBrandIfMissing && res.brand?.id) {
              setSelectedBrandId(res.brand.id);
            }
          }
        })
        .catch((err: unknown) => {
          if (!options?.isCancelled?.()) {
            toast.error(
              err instanceof Error
                ? err.message
                : "Gagal memuat ringkasan Outlet"
            );
          }
        })
        .finally(() => {
          if (!options?.isCancelled?.()) {
            setLoadingSummary(false);
          }
        });
    },
    []
  );

  useEffect(() => {
    let isMounted = true;
    const isCancelled = () => !isMounted;

    getGmBrandCards()
      .then((cards) => {
        if (isMounted) setBrandCards(cards);
      })
      .catch((err: unknown) => {
        if (isMounted) {
          toast.error(
            err instanceof Error ? err.message : "Gagal memuat daftar Brand"
          );
        }
      })
      .finally(() => {
        if (isMounted) setLoadingBrands(false);
      });

    if (initialBrandId) {
      loadOutletCards(initialBrandId, isCancelled);
    }

    if (initialBranchId) {
      loadOutletSummary(initialBranchId, {
        isCancelled,
        syncBrandIfMissing: !initialBrandId,
      });
    }

    return () => {
      isMounted = false;
    };
  }, [initialBrandId, initialBranchId, loadOutletCards, loadOutletSummary]);

  const clearInitialDrilldownSession = useCallback(() => {
    setIsInitialSession(false);
    onOutletReset?.();
  }, [onOutletReset]);

  const handleSelectBrand = useCallback(
    (brandId: string) => {
      clearInitialDrilldownSession();
      setSelectedBrandId(brandId);
      setSelectedBranchId(null);
      setOutletSummary(null);
      setLoadingOutlets(true);
      loadOutletCards(brandId);
    },
    [clearInitialDrilldownSession, loadOutletCards]
  );

  const handleSelectOutlet = useCallback(
    (branchId: string) => {
      clearInitialDrilldownSession();
      setSelectedBranchId(branchId);
      setLoadingSummary(true);
      loadOutletSummary(branchId);
    },
    [clearInitialDrilldownSession, loadOutletSummary]
  );

  const handleBackToBrands = useCallback(() => {
    clearInitialDrilldownSession();
    setSelectedBrandId(null);
    setSelectedBranchId(null);
    setOutletData(null);
    setOutletSummary(null);
  }, [clearInitialDrilldownSession]);

  const handleBackToOutlets = useCallback(() => {
    clearInitialDrilldownSession();
    setSelectedBranchId(null);
    setOutletSummary(null);
  }, [clearInitialDrilldownSession]);

  // =========================================================================
  // LEVEL 1: KARTU-KARTU BRAND
  // =========================================================================
  if (!selectedBrandId) {
    return (
      <div>
        <PageHeader
          title={pageTitle}
          subtitle="Pilih Brand untuk menelusuri Outlet, Top 10 Member, dan detail (lihat saja)"
        />

        {loadingBrands ? (
          <div
            className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] py-14 text-center text-[var(--mut)]"
            style={{ boxShadow: "var(--sh)" }}
          >
            <Loader2
              size={24}
              className="animate-spin mx-auto mb-2 text-[var(--brand)]"
            />
            Memuat kartu Brand...
          </div>
        ) : brandCards.length === 0 ? (
          <div
            className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-6"
            style={{ boxShadow: "var(--sh)" }}
          >
            <EmptyState
              icon={<Building2 size={24} />}
              title="Belum ada Brand"
              description="Data Brand Bento Group belum tersedia."
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {brandCards.map((brand) => (
              <button
                key={brand.id}
                type="button"
                onClick={() => handleSelectBrand(brand.id)}
                className="text-left bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 sm:p-5 hover:border-[var(--brand)] transition-colors cursor-pointer flex flex-col justify-between gap-4 group min-w-0"
                style={{ boxShadow: "var(--sh)" }}
              >
                <div className="min-w-0">
                  <div className="flex items-center justify-between gap-2.5">
                    <BrandAvatar
                      name={brand.name}
                      logoUrl={brand.logoUrl}
                      primaryColor={brand.primaryColor}
                    />
                    <StatusPill variant={brand.isActive ? "success" : "neutral"}>
                      {brand.isActive ? "Aktif" : "Nonaktif"}
                    </StatusPill>
                  </div>
                  <div className="min-w-0 mt-3">
                    <h3 className="font-bold text-[15.5px] text-[var(--ink)] leading-snug break-words">
                      {brand.name}
                    </h3>
                    <p className="text-[12px] text-[var(--mut)] mt-0.5">
                      {brand.outletCount} Outlet ({brand.activeOutletCount} aktif)
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-3 border-t border-[var(--line)]">
                  <div className="min-w-0">
                    <div className="text-[11.5px] text-[var(--mut)]">
                      Total Member
                    </div>
                    <div className="text-[20px] font-bold text-[var(--ink)] tabular-nums">
                      {brand.totalMembers.toLocaleString("id-ID")}
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11.5px] text-[var(--mut)]">
                      {mode === "ledger" ? "Mutasi Poin" : "Member Aktif"}
                    </div>
                    <div className="text-[20px] font-bold text-[var(--brand)] tabular-nums">
                      {(mode === "ledger"
                        ? brand.totalLedgerCount
                        : brand.activeMembers
                      ).toLocaleString("id-ID")}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[13px] font-semibold text-[var(--brand)] pt-1">
                  <span>Lihat daftar Outlet</span>
                  <ChevronRight
                    size={16}
                    className="transition-transform group-hover:translate-x-0.5 shrink-0"
                  />
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // LEVEL 2: KARTU-KARTU OUTLET DI BAWAH BRAND TERPILIH
  // =========================================================================
  if (!selectedBranchId) {
    const brandName = outletData?.brand.name ?? "Brand";

    return (
      <div>
        <PageHeader
          title={pageTitle}
          subtitle={`${brandName} — Pilih Outlet untuk melihat ringkasan & detail (lihat saja)`}
          actions={
            <button
              type="button"
              onClick={handleBackToBrands}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] rounded-[12px] px-3.5 py-2 min-h-[42px] sm:min-h-0 text-[13.5px] font-semibold cursor-pointer hover:border-[var(--brand)] transition-colors"
              style={{ boxShadow: "var(--sh)" }}
            >
              <ArrowLeft size={16} />
              Kembali ke Brand
            </button>
          }
        />

        {/* Breadcrumb */}
        <nav
          aria-label="Navigasi Brand ke Outlet"
          className="flex flex-wrap items-center gap-1.5 text-[13px] text-[var(--mut)] mb-4"
        >
          <button
            type="button"
            onClick={handleBackToBrands}
            className="font-semibold text-[var(--brand)] hover:underline cursor-pointer"
          >
            Semua Brand
          </button>
          <ChevronRight size={14} />
          <span className="font-semibold text-[var(--ink)]">{brandName}</span>
        </nav>

        {loadingOutlets ? (
          <div
            className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] py-14 text-center text-[var(--mut)]"
            style={{ boxShadow: "var(--sh)" }}
          >
            <Loader2
              size={24}
              className="animate-spin mx-auto mb-2 text-[var(--brand)]"
            />
            Memuat kartu Outlet...
          </div>
        ) : !outletData || outletData.outlets.length === 0 ? (
          <div
            className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-6"
            style={{ boxShadow: "var(--sh)" }}
          >
            <EmptyState
              icon={<Store size={24} />}
              title="Belum ada Outlet"
              description="Brand ini belum memiliki outlet terdaftar."
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {outletData.outlets.map((outlet) => (
              <button
                key={outlet.id}
                type="button"
                onClick={() => handleSelectOutlet(outlet.id)}
                className="text-left bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 sm:p-5 hover:border-[var(--brand)] transition-colors cursor-pointer flex flex-col justify-between gap-4 group min-w-0"
                style={{ boxShadow: "var(--sh)" }}
              >
                <div className="min-w-0">
                  <div className="flex items-center justify-between gap-2.5">
                    {outletData.brand.logoUrl ? (
                      <BrandAvatar
                        name={outletData.brand.name}
                        logoUrl={outletData.brand.logoUrl}
                        primaryColor={outletData.brand.primaryColor}
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-[12px] bg-[var(--mint)] text-[var(--brand)] flex items-center justify-center shrink-0">
                        <Store size={19} />
                      </div>
                    )}
                    <StatusPill variant={outlet.isActive ? "success" : "neutral"}>
                      {outlet.isActive ? "Aktif" : "Nonaktif"}
                    </StatusPill>
                  </div>
                  <div className="min-w-0 mt-3">
                    <h3 className="font-bold text-[15px] text-[var(--ink)] leading-snug break-words">
                      {outlet.name}
                    </h3>
                    {outlet.address ? (
                      <p className="text-[12px] text-[var(--mut)] mt-0.5 line-clamp-2">
                        {outlet.address}
                      </p>
                    ) : (
                      <p className="text-[12px] text-[var(--mut)] mt-0.5">
                        {brandName}
                      </p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-3 border-t border-[var(--line)]">
                  <div className="min-w-0">
                    <div className="text-[11.5px] text-[var(--mut)]">
                      Total Member
                    </div>
                    <div className="text-[20px] font-bold text-[var(--ink)] tabular-nums">
                      {outlet.totalMembers.toLocaleString("id-ID")}
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11.5px] text-[var(--mut)]">
                      {mode === "ledger" ? "Mutasi Poin" : "Member Aktif"}
                    </div>
                    <div className="text-[20px] font-bold text-[var(--brand)] tabular-nums">
                      {(mode === "ledger"
                        ? outlet.totalLedgerCount
                        : outlet.activeMembers
                      ).toLocaleString("id-ID")}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[13px] font-semibold text-[var(--brand)] pt-1">
                  <span>
                    {mode === "ledger"
                      ? "Lihat Top 10 & Riwayat"
                      : "Lihat Top 10 & Member"}
                  </span>
                  <ChevronRight
                    size={16}
                    className="transition-transform group-hover:translate-x-0.5 shrink-0"
                  />
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // LEVEL 3: RINGKASAN OUTLET (TOTAL MEMBER + TOP 10 MEMBER) + TABEL LENGKAP
  // =========================================================================
  const activeBrandName =
    outletSummary?.brand.name ?? outletData?.brand.name ?? "Brand";
  const activeBranchName =
    outletSummary?.branch.name ??
    outletData?.outlets.find((o) => o.id === selectedBranchId)?.name ??
    "Outlet";

  return (
    <div>
      <PageHeader
        title={pageTitle}
        subtitle={`${activeBrandName} • ${activeBranchName} (lihat saja)`}
        actions={
          <button
            type="button"
            onClick={handleBackToOutlets}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] rounded-[12px] px-3.5 py-2 min-h-[42px] sm:min-h-0 text-[13.5px] font-semibold cursor-pointer hover:border-[var(--brand)] transition-colors"
            style={{ boxShadow: "var(--sh)" }}
          >
            <ArrowLeft size={16} />
            Kembali ke Outlet
          </button>
        }
      />

      {/* Breadcrumb */}
      <nav
        aria-label="Navigasi Brand, Outlet, dan Detail"
        className="flex flex-wrap items-center gap-1.5 text-[13px] text-[var(--mut)] mb-4"
      >
        <button
          type="button"
          onClick={handleBackToBrands}
          className="font-semibold text-[var(--brand)] hover:underline cursor-pointer"
        >
          Semua Brand
        </button>
        <ChevronRight size={14} />
        <button
          type="button"
          onClick={handleBackToOutlets}
          className="font-semibold text-[var(--brand)] hover:underline cursor-pointer"
        >
          {activeBrandName}
        </button>
        <ChevronRight size={14} />
        <span className="font-semibold text-[var(--ink)]">
          {activeBranchName}
        </span>
      </nav>

      {/* Ringkasan Total Member + Top 10 Member */}
      {loadingSummary ? (
        <div
          className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] py-10 text-center text-[var(--mut)] mb-4"
          style={{ boxShadow: "var(--sh)" }}
        >
          <Loader2
            size={22}
            className="animate-spin mx-auto mb-2 text-[var(--brand)]"
          />
          Memuat ringkasan & Top 10 Member...
        </div>
      ) : outletSummary ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 mb-4">
          <div className="lg:col-span-4 min-w-0 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-4">
            <StatCard
              label="Total Member"
              value={outletSummary.totalMembers.toLocaleString("id-ID")}
              icon={<Users size={18} />}
              sub={`${outletSummary.activeMembers.toLocaleString("id-ID")} member aktif di ${outletSummary.branch.name}`}
            />
            <StatCard
              label="Total Mutasi Poin"
              value={outletSummary.totalLedgerCount.toLocaleString("id-ID")}
              icon={<History size={18} />}
              sub={`${outletSummary.brand.name} • ${outletSummary.branch.name}`}
            />
          </div>

          <div
            className="lg:col-span-8 bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 sm:px-5 sm:py-[18px] min-w-0"
            style={{ boxShadow: "var(--sh)" }}
          >
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="min-w-0">
                <h2 className="text-[16px] font-bold tracking-[-0.02em] text-[var(--ink)]">
                  Top 10 Member
                </h2>
                <p className="text-[12px] text-[var(--mut)]">
                  Peringkat member aktif {outletSummary.branch.name} berdasarkan
                  akumulasi perolehan poin
                </p>
              </div>
              <span className="w-8 h-8 rounded-[10px] bg-[var(--mint)] text-[var(--brand)] grid place-items-center shrink-0">
                <Trophy size={17} />
              </span>
            </div>

            {outletSummary.top10Members.length === 0 ? (
              <EmptyState
                icon={<Trophy size={22} />}
                title="Belum ada Top 10 Member"
                description="Belum ada member aktif terdaftar di outlet ini."
              />
            ) : (
              <>
                {/* Tampilan Kartu Mobile (< 640px) */}
                <div className="sm:hidden space-y-2.5">
                  {outletSummary.top10Members.map((m) => (
                    <div
                      key={m.id}
                      className="rounded-[14px] border border-[var(--line)] bg-[var(--in)]/45 p-3 space-y-2 min-w-0"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <span className="w-7 h-7 rounded-[8px] bg-[var(--card)] border border-[var(--line)] text-[12px] font-bold text-[var(--brand)] grid place-items-center shrink-0 tabular-nums">
                            {m.rank}
                          </span>
                          <div className="min-w-0">
                            <div className="text-[13.5px] font-semibold text-[var(--ink)] truncate">
                              {m.name}
                            </div>
                            <div className="text-[11.5px] font-mono text-[var(--mut)]">
                              {m.code}
                            </div>
                          </div>
                        </div>
                        <div className="shrink-0">
                          <StatusPill variant={levelPillVariant(m.level)}>
                            {m.level}
                          </StatusPill>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[var(--line)] text-[12px]">
                        <div className="min-w-0">
                          <div className="text-[11px] text-[var(--mut)]">
                            Perolehan Poin
                          </div>
                          <div className="font-semibold text-[var(--brand)] tabular-nums">
                            {m.totalEarned.toLocaleString("id-ID")} poin
                          </div>
                        </div>
                        <div className="min-w-0">
                          <div className="text-[11px] text-[var(--mut)]">
                            Saldo Poin
                          </div>
                          <div className="font-semibold text-[var(--ink)] tabular-nums">
                            {m.balance.toLocaleString("id-ID")} poin
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Tampilan Tabel Penuh (>= 640px) */}
                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--line)] text-[11.5px] font-medium text-[var(--mut)]">
                        <th className="py-2 pr-2.5 w-8 font-medium">#</th>
                        <th className="py-2 pr-3 font-medium">Member</th>
                        <th className="py-2 pr-3 font-medium">Level Member</th>
                        <th className="py-2 pr-3 text-right font-medium">
                          Perolehan Poin
                        </th>
                        <th className="py-2 text-right font-medium">
                          Saldo Poin
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--line)]">
                      {outletSummary.top10Members.map((m) => (
                        <tr key={m.id}>
                          <td className="py-2 pr-2.5 align-middle">
                            <span className="w-6 h-6 rounded-[7px] bg-[var(--in)] border border-[var(--line)] text-[11.5px] font-semibold text-[var(--mut)] grid place-items-center tabular-nums">
                              {m.rank}
                            </span>
                          </td>
                          <td className="py-2 pr-3 align-middle min-w-0">
                            <div className="text-[13px] font-semibold text-[var(--ink)] truncate max-w-[180px] sm:max-w-[240px]">
                              {m.name}
                            </div>
                            <div className="text-[11px] font-mono text-[var(--mut)]">
                              {m.code}
                            </div>
                          </td>
                          <td className="py-2 pr-3 align-middle whitespace-nowrap">
                            <StatusPill variant={levelPillVariant(m.level)}>
                              {m.level}
                            </StatusPill>
                          </td>
                          <td className="py-2 pr-3 align-middle text-right text-[13px] font-semibold text-[var(--brand)] whitespace-nowrap tabular-nums">
                            {m.totalEarned.toLocaleString("id-ID")} poin
                          </td>
                          <td className="py-2 align-middle text-right text-[13px] font-semibold text-[var(--ink)] whitespace-nowrap tabular-nums">
                            {m.balance.toLocaleString("id-ID")} poin
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      ) : null}

      {/* Tabel Lengkap (Data Member atau Riwayat Poin) */}
      {renderOutletContent({
        brandId: selectedBrandId,
        brandName: activeBrandName,
        branchId: selectedBranchId,
        branchName: activeBranchName,
        isInitialDrilldown:
          isInitialSession && selectedBranchId === initialBranchId,
      })}
    </div>
  );
}
