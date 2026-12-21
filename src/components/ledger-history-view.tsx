"use client";

import { useState, useEffect, useCallback } from "react";
import { useSession } from "next-auth/react";
import {
  History,
  ChevronLeft,
  ChevronRight,
  Loader2,
  RefreshCw,
  SlidersHorizontal,
  Ban,
  X,
} from "lucide-react";
import { LedgerType } from "@prisma/client";
import { getLedgerList } from "@/app/actions/ledger";
import { cancelRedemption } from "@/app/actions/redemption";
import { formatTanggalWaktu } from "@/lib/format";
import { toast } from "sonner";
import { AdjustPointsModal } from "@/components/adjust-points-modal";
import { GmDrilldownView } from "@/components/admin/gm-drilldown-view";
import type { StaffRole } from "@/types/next-auth";
import {
  PageHeader,
  DataTable,
  StatusPill,
  EmptyState,
} from "@/components/ui/kopi-ui";

interface LedgerHistoryViewProps {
  title?: string;
  subtitle?: string;
  allowAdjust?: boolean;
  allowCancel?: boolean;
  initialRole?: StaffRole;
  initialSearch?: string;
  initialBrandId?: string;
  initialBranchId?: string;
}

interface LedgerItem {
  id: string;
  points: number;
  type: LedgerType;
  note: string | null;
  createdAt: Date | string;
  member: {
    id: string;
    code: string;
    name: string;
    phone: string;
  };
  createdBy: {
    id: string;
    name: string;
    role: string;
  } | null;
  transaction: {
    id: string;
    amount: number;
    shift: string;
  } | null;
  redemption: {
    id: string;
    voucherCode: string;
    status?: "UNUSED" | "USED" | "CANCELLED";
    cancelledAt?: Date | string | null;
    cancelReason?: string | null;
    reward: {
      name: string;
      kind?: string;
    };
    items?: Array<{
      slot: string;
      reward: {
        name: string;
      };
    }>;
  } | null;
}

function typeLabel(t: LedgerType) {
  if (t === "EARN") return { label: "Belanja", variant: "success" as const };
  if (t === "REDEEM") return { label: "Tukar", variant: "warn" as const };
  if (t === "BONUS") return { label: "Bonus daftar", variant: "neutral" as const };
  return { label: "Koreksi", variant: "danger" as const };
}

function LedgerTableSection({
  brandId,
  branchId,
  canCancel,
  onTotalCountChange,
  externalReloadSignal,
  initialSearch,
}: {
  brandId?: string;
  branchId?: string;
  canCancel: boolean;
  onTotalCountChange?: (count: number) => void;
  externalReloadSignal?: number;
  initialSearch?: string;
}) {
  const [items, setItems] = useState<LedgerItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(initialSearch ?? "");
  const [debouncedSearch, setDebouncedSearch] = useState(initialSearch ?? "");
  const [type, setType] = useState<LedgerType | "ALL">("ALL");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [cancelTarget, setCancelTarget] = useState<{
    redemptionId: string;
    voucherCode: string;
    rewardName: string;
    memberName: string;
  } | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [search]);

  const loadData = useCallback(() => {
    let isMounted = true;
    getLedgerList({
      search: debouncedSearch,
      type,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      brandId,
      branchId,
      page,
      limit: 15,
    })
      .then((res) => {
        if (isMounted) {
          setItems(res.items as LedgerItem[]);
          setTotalPages(res.totalPages);
          onTotalCountChange?.(res.totalCount);
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (isMounted) {
          const msg =
            err instanceof Error ? err.message : "Gagal memuat riwayat poin";
          toast.error(msg);
          setLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [
    debouncedSearch,
    type,
    startDate,
    endDate,
    brandId,
    branchId,
    page,
    onTotalCountChange,
  ]);

  useEffect(() => {
    return loadData();
  }, [loadData, externalReloadSignal]);

  function resetFilters() {
    setSearch("");
    setType("ALL");
    setStartDate("");
    setEndDate("");
    setPage(1);
  }

  async function handleConfirmCancel(e: React.FormEvent) {
    e.preventDefault();
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      await cancelRedemption({
        redemptionId: cancelTarget.redemptionId,
        reason: cancelReason,
      });
      toast.success(
        `Penukaran ${cancelTarget.voucherCode} dibatalkan; poin & stok dikembalikan.`
      );
      setCancelTarget(null);
      setCancelReason("");
      loadData();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal membatalkan penukaran"
      );
    } finally {
      setCancelling(false);
    }
  }

  return (
    <>
      {/* Filter Bar */}
      <div
        className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 sm:px-5 sm:py-4 min-w-0"
        style={{ boxShadow: "var(--sh)" }}
      >
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari member / kode / HP"
            className="w-full sm:flex-1 sm:min-w-[200px] min-w-0 border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 min-h-[44px] sm:min-h-0 text-[14px] focus:outline-none focus:border-[var(--brand)]"
          />

          <select
            value={type}
            onChange={(e) => {
              setType(e.target.value as LedgerType | "ALL");
              setPage(1);
            }}
            className="w-full sm:w-auto min-w-0 border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 min-h-[44px] sm:min-h-0 text-[14px]"
          >
            <option value="ALL">Semua jenis mutasi</option>
            <option value="EARN">Belanja (Earn)</option>
            <option value="BONUS">Bonus daftar</option>
            <option value="REDEEM">Penukaran (Redeem)</option>
            <option value="ADJUST">Koreksi (Adjust)</option>
          </select>

          <div className="grid grid-cols-1 min-[380px]:grid-cols-2 sm:contents gap-2.5 w-full">
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setPage(1);
              }}
              className="w-full sm:w-auto min-w-0 border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 min-h-[44px] sm:min-h-0 text-[14px]"
              aria-label="Dari tanggal"
            />
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setPage(1);
              }}
              className="w-full sm:w-auto min-w-0 border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 min-h-[44px] sm:min-h-0 text-[14px]"
              aria-label="Sampai tanggal"
            />
          </div>

          <div className="grid grid-cols-2 sm:contents gap-2.5 w-full">
            <button
              type="button"
              onClick={resetFilters}
              className="w-full sm:w-auto inline-flex items-center justify-center border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 min-h-[42px] sm:min-h-0 text-[13px] font-semibold cursor-pointer"
            >
              Reset
            </button>

            <button
              type="button"
              onClick={() => loadData()}
              disabled={loading}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 min-h-[42px] sm:min-h-0 text-[13px] font-semibold cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
              Segarkan
            </button>
          </div>
        </div>
      </div>

      {/* Daftar Mutasi (Kartu Mobile < 640px, Tabel Penuh >= 640px) */}
      <div
        className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 sm:px-5 sm:py-[18px] mt-3.5 sm:mt-4 min-w-0"
        style={{ boxShadow: "var(--sh)" }}
      >
        {loading ? (
          <div className="py-12 text-center text-[var(--mut)]">
            <Loader2
              size={24}
              className="animate-spin mx-auto mb-2 text-[var(--brand)]"
            />
            Memuat riwayat poin...
          </div>
        ) : (
          <>
            {/* Tampilan Kartu Mobile (< 640px) */}
            <div className="sm:hidden">
              {items.length === 0 ? (
                <EmptyState
                  icon={<History size={24} />}
                  title="Tidak ada riwayat yang cocok"
                  description="Ubah filter pencarian atau rentang tanggal."
                />
              ) : (
                <div className="space-y-3">
                  {items.map((item) => {
                    const badge = typeLabel(item.type);
                    const showCancelButton =
                      canCancel &&
                      item.type === "REDEEM" &&
                      item.redemption?.status === "USED";
                    return (
                      <div
                        key={item.id}
                        className="rounded-[16px] border border-[var(--line)] bg-[var(--in)]/45 p-3.5 space-y-2.5 min-w-0"
                      >
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="min-w-0 flex-1">
                            <h3 className="font-bold text-[14.5px] text-[var(--ink)] leading-snug break-words">
                              {item.member.name}
                            </h3>
                            <div className="text-[12px] font-mono text-[var(--mut)] mt-0.5">
                              {item.member.code}
                            </div>
                          </div>
                          <b
                            className={`shrink-0 text-[16px] font-bold tabular-nums ${
                              item.points >= 0
                                ? "text-[var(--brand)]"
                                : "text-[var(--bad)]"
                            }`}
                          >
                            {item.points >= 0
                              ? `+${item.points}`
                              : item.points}
                          </b>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <StatusPill variant={badge.variant}>
                            {badge.label}
                          </StatusPill>
                          <span className="text-[11.5px] text-[var(--mut)]">
                            {formatTanggalWaktu(item.createdAt)}
                          </span>
                        </div>

                        <div className="pt-2 border-t border-[var(--line)] text-[12.5px] text-[var(--ink)] space-y-1">
                          <div className="break-words">{item.note || "—"}</div>
                          {item.redemption && (
                            <div className="space-y-0.5">
                              <span className="block text-[12px] font-mono text-[var(--mut)]">
                                Voucher: {item.redemption.voucherCode}
                                {item.redemption.status === "CANCELLED" && (
                                  <span className="ml-2 font-sans font-bold text-[var(--bad)]">
                                    (DIBATALKAN)
                                  </span>
                                )}
                              </span>
                              {item.redemption.items &&
                                item.redemption.items.length > 0 && (
                                  <span className="block text-[11.5px] text-[var(--brand)] font-medium">
                                    Isi paket:{" "}
                                    {item.redemption.items
                                      .map((it) => it.reward.name)
                                      .join(" + ")}
                                  </span>
                                )}
                            </div>
                          )}
                        </div>

                        <div className="pt-2 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[12px] text-[var(--mut)]">
                            Petugas:{" "}
                            <b className="font-semibold text-[var(--ink)]">
                              {item.createdBy ? item.createdBy.name : "Sistem"}
                            </b>
                          </span>
                          {showCancelButton && (
                            <button
                              type="button"
                              onClick={() => {
                                setCancelTarget({
                                  redemptionId: item.redemption!.id,
                                  voucherCode: item.redemption!.voucherCode,
                                  rewardName: item.redemption!.reward.name,
                                  memberName: item.member.name,
                                });
                                setCancelReason("");
                              }}
                              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-[10px] text-[12.5px] font-semibold bg-[var(--badbg)] text-[var(--bad)] hover:opacity-90 cursor-pointer"
                            >
                              <Ban size={14} />
                              Batalkan
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Tampilan Tabel Penuh (>= 640px) */}
            <div className="hidden sm:block">
              <DataTable
                columns={[
                  "Waktu",
                  "Member",
                  "Tipe",
                  "Perubahan poin",
                  "Keterangan",
                  "Petugas",
                ]}
                isEmpty={items.length === 0}
                empty={
                  <EmptyState
                    icon={<History size={24} />}
                    title="Tidak ada riwayat yang cocok"
                    description="Ubah filter pencarian atau rentang tanggal."
                  />
                }
              >
                {items.map((item) => {
                  const badge = typeLabel(item.type);
                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-[var(--bg)]/50 transition-colors"
                    >
                      <td className="px-3.5 py-3 text-[13px] text-[var(--mut)] whitespace-nowrap">
                        {formatTanggalWaktu(item.createdAt)}
                      </td>
                      <td className="px-3.5 py-3">
                        <b className="text-[var(--ink)]">{item.member.name}</b>
                        <div className="text-[12px] font-mono text-[var(--mut)]">
                          {item.member.code}
                        </div>
                      </td>
                      <td className="px-3.5 py-3">
                        <StatusPill variant={badge.variant}>
                          {badge.label}
                        </StatusPill>
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap">
                        <b
                          className={
                            item.points >= 0
                              ? "text-[var(--brand)]"
                              : "text-[var(--bad)]"
                          }
                        >
                          {item.points >= 0 ? `+${item.points}` : item.points}
                        </b>
                      </td>
                      <td className="px-3.5 py-3 text-[13px] text-[var(--ink)]">
                        {item.note || "—"}
                        {item.redemption && (
                          <div className="mt-0.5 space-y-0.5">
                            <span className="block text-[12px] font-mono text-[var(--mut)]">
                              Voucher: {item.redemption.voucherCode}
                              {item.redemption.status === "CANCELLED" && (
                                <span className="ml-2 font-sans font-bold text-[var(--bad)]">
                                  (DIBATALKAN)
                                </span>
                              )}
                            </span>
                            {item.redemption.items &&
                              item.redemption.items.length > 0 && (
                                <span className="block text-[11.5px] text-[var(--brand)] font-medium">
                                  Isi paket:{" "}
                                  {item.redemption.items
                                    .map((it) => it.reward.name)
                                    .join(" + ")}
                                </span>
                              )}
                          </div>
                        )}
                      </td>
                      <td className="px-3.5 py-3 text-[13px] text-[var(--mut)] whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span>
                            {item.createdBy ? item.createdBy.name : "Sistem"}
                          </span>
                          {canCancel &&
                            item.type === "REDEEM" &&
                            item.redemption?.status === "USED" && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCancelTarget({
                                    redemptionId: item.redemption!.id,
                                    voucherCode: item.redemption!.voucherCode,
                                    rewardName: item.redemption!.reward.name,
                                    memberName: item.member.name,
                                  });
                                  setCancelReason("");
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[11.5px] font-semibold bg-[var(--badbg)] text-[var(--bad)] hover:opacity-90 cursor-pointer"
                                title="Batalkan penukaran"
                              >
                                <Ban size={12} />
                                Batalkan
                              </button>
                            )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </DataTable>
            </div>
          </>
        )}

        {/* Paginasi */}
        <div className="pt-4 mt-2 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-[var(--mut)]">
          <span>
            Menampilkan halaman <b className="text-[var(--ink)]">{page}</b> dari{" "}
            <b className="text-[var(--ink)]">{totalPages || 1}</b>
          </span>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1 || loading}
              className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-2.5 sm:p-2 inline-flex items-center justify-center border border-[var(--line)] rounded-[10px] bg-[var(--card)] text-[var(--ink)] disabled:opacity-40 cursor-pointer"
              aria-label="Halaman sebelumnya"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages || loading}
              className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-2.5 sm:p-2 inline-flex items-center justify-center border border-[var(--line)] rounded-[10px] bg-[var(--card)] text-[var(--ink)] disabled:opacity-40 cursor-pointer"
              aria-label="Halaman berikutnya"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </div>

      {cancelTarget && (
        <div className="fixed inset-0 bg-black/55 z-50 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmCancel}
            className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] max-w-md w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6 space-y-4"
            style={{ boxShadow: "var(--sh)" }}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ink)]">
                Batalkan Penukaran Reward
              </h3>
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                aria-label="Tutup modal"
                className="w-10 h-10 -mr-2 inline-flex items-center justify-center rounded-[10px] text-[var(--mut)] hover:text-[var(--ink)] hover:bg-[var(--bg)] cursor-pointer shrink-0"
              >
                <X size={18} />
              </button>
            </div>
            <p className="text-[13px] text-[var(--mut)] leading-relaxed">
              Penukaran{" "}
              <b className="text-[var(--ink)]">{cancelTarget.rewardName}</b>{" "}
              milik{" "}
              <b className="text-[var(--ink)]">{cancelTarget.memberName}</b>{" "}
              (kode{" "}
              <span className="font-mono">{cancelTarget.voucherCode}</span>)
              akan ditandai dibatalkan. Sistem akan menulis entri koreksi poin
              baru dan mengembalikan stok.
            </p>
            <div>
              <label className="block text-[12.5px] font-bold text-[var(--ink)] mb-1">
                Alasan pembatalan (wajib){" "}
                <span className="text-[var(--bad)]">*</span>
              </label>
              <textarea
                required
                minLength={3}
                rows={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Contoh: Salah pilih menu / member batal ambil"
                className="w-full border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[13.5px] focus:outline-none focus:border-[var(--brand)]"
              />
            </div>
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] rounded-[12px] px-4 py-2.5 min-h-[42px] sm:min-h-0 text-[13.5px] font-semibold cursor-pointer"
              >
                Tutup
              </button>
              <button
                type="submit"
                disabled={cancelling || cancelReason.trim().length < 3}
                className="bg-[var(--bad)] text-white rounded-[12px] px-4 py-2.5 min-h-[42px] sm:min-h-0 text-[13.5px] font-semibold cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                {cancelling && <Loader2 size={15} className="animate-spin" />}
                Ya, batalkan penukaran
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}

export function LedgerHistoryView({
  title = "Riwayat poin & mutasi",
  subtitle = "Pantau semua mutasi poin: belanja, bonus daftar, penukaran, dan koreksi admin.",
  allowAdjust = false,
  allowCancel = false,
  initialRole,
  initialSearch,
  initialBrandId,
  initialBranchId,
}: LedgerHistoryViewProps) {
  const { data: session, status } = useSession();
  const role = initialRole ?? session?.user?.role;
  const canAdjust = allowAdjust && role === "SM";
  const canCancel =
    (allowCancel || allowAdjust) && (role === "SM" || role === "CASHIER");
  const [totalCount, setTotalCount] = useState(0);
  const [adjustModalOpen, setAdjustModalOpen] = useState(false);
  const [reloadSignal, setReloadSignal] = useState(0);

  if (!role && status === "loading") {
    return (
      <div>
        <PageHeader title={title} subtitle="Memuat sesi..." />
        <div
          className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] py-14 text-center text-[var(--mut)]"
          style={{ boxShadow: "var(--sh)" }}
        >
          <Loader2
            size={24}
            className="animate-spin mx-auto mb-2 text-[var(--brand)]"
          />
          Memuat riwayat poin...
        </div>
      </div>
    );
  }

  // GM: 3-level drill-down Kartu Brand -> Kartu Outlet -> Total Member + Top 10 + Tabel Riwayat (read-only)
  if (role === "GM") {
    return (
      <GmDrilldownView
        key={`${initialBrandId ?? ""}-${initialBranchId ?? ""}-${initialSearch ?? ""}`}
        mode="ledger"
        pageTitle={title}
        initialBrandId={initialBrandId}
        initialBranchId={initialBranchId}
        renderOutletContent={({ brandId, branchId, isInitialDrilldown }) => {
          const effectiveSearch = isInitialDrilldown ? initialSearch : "";
          return (
            <LedgerTableSection
              key={`${brandId}-${branchId}-${effectiveSearch ?? ""}`}
              brandId={brandId}
              branchId={branchId}
              canCancel={false}
              initialSearch={effectiveSearch}
            />
          );
        }}
      />
    );
  }

  // SM & CASHIER: tetap langsung melihat tabel outletnya sendiri
  return (
    <div>
      <PageHeader
        title={title}
        subtitle={`${subtitle} (${totalCount} entri)`}
        actions={
          canAdjust ? (
            <button
              type="button"
              onClick={() => setAdjustModalOpen(true)}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-[#D97A06] text-white rounded-[12px] px-4 py-2.5 min-h-[42px] sm:min-h-0 text-[14px] font-semibold cursor-pointer hover:opacity-95"
            >
              <SlidersHorizontal size={16} />
              Koreksi poin (ADJUST)
            </button>
          ) : undefined
        }
      />

      <LedgerTableSection
        canCancel={canCancel}
        onTotalCountChange={setTotalCount}
        externalReloadSignal={reloadSignal}
        initialSearch={initialSearch}
      />

      {adjustModalOpen && (
        <AdjustPointsModal
          onClose={() => setAdjustModalOpen(false)}
          onSuccess={() => setReloadSignal((n) => n + 1)}
        />
      )}
    </div>
  );
}
