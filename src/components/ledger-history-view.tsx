"use client";

import { useState, useEffect, useCallback } from "react";
import { useSession } from "next-auth/react";
import {
  History,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  SlidersHorizontal,
  Ban,
  Download,
  Search,
  Gift,
  UserPlus,
  WalletCards,
  X,
} from "lucide-react";
import { LedgerType } from "@prisma/client";
import { getLedgerList } from "@/app/actions/ledger";
import { cancelRedemption } from "@/app/actions/redemption";
import { formatRupiah, formatTanggal, formatTanggalWaktu, toWibDateString } from "@/lib/format";
import { formatPhoneDisplay } from "@/lib/phone";
import { BUNDLE_SLOT_LABELS } from "@/lib/reward-tiers";
import {
  ConfirmDialog,
  Overlay,
  btnDanger,
  btnPrimary,
  btnSecondary,
} from "@/components/ui/overlay";
import { ListSkeleton, TableSkeleton } from "@/components/ui/skeleton";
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

interface LedgerFilter {
  types: LedgerType[];
  startDate: string;
  endDate: string;
}

/** `types` kosong = semua jenis. */
const NO_FILTER: LedgerFilter = { types: [], startDate: "", endDate: "" };
const PERIODS = [
  [0, "Hari ini"],
  [6, "7 hari"],
  [29, "30 hari"],
  [59, "60 hari"],
] as const;
const daysAgo = (days: number) => toWibDateString(new Date(Date.now() - days * 86_400_000));

function periodLabel({ startDate, endDate }: LedgerFilter) {
  if (!startDate && !endDate) return "Semua tanggal";
  const preset =
    endDate === daysAgo(0) && PERIODS.find(([days]) => startDate === daysAgo(days));
  if (preset) return preset[1];
  return `${startDate ? formatTanggal(startDate) : "Awal"} s.d. ${
    endDate ? formatTanggal(endDate) : "sekarang"
  }`;
}

interface LedgerItem {
  id: string;
  points: number;
  type: LedgerType;
  note: string | null;
  createdAt: Date | string;
  branch: { id: string; name: string };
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
    isVoided: boolean;
    voidReason: string | null;
  } | null;
  redemption: {
    id: string;
    voucherCode: string;
    status?: "UNUSED" | "USED" | "CANCELLED";
    shift: string | null;
    usedAt: Date | string | null;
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

const shortDateTime = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Jakarta",
});

const PAGE_SIZES = [15, 30, 50, 100];

const TYPE_FILTER_LABEL: Record<LedgerType, string> = {
  EARN: "Belanja",
  BONUS: "Bonus daftar",
  REDEEM: "Tukar",
  ADJUST: "Koreksi",
};
const TYPE_ICON = {
  EARN: WalletCards,
  BONUS: UserPlus,
  REDEEM: Gift,
  ADJUST: SlidersHorizontal,
} satisfies Record<LedgerType, unknown>;
const ALL_TYPES = Object.keys(TYPE_FILTER_LABEL) as LedgerType[];

const VOUCHER_STATUS = {
  UNUSED: "Belum dipakai",
  USED: "Sudah ditukar",
  CANCELLED: "Dibatalkan",
} as const;

const SHIFT_LABEL: Record<string, string> = {
  PAGI: "Pagi",
  SIANG: "Siang",
  MALAM: "Malam",
};

function formatPoints(points: number) {
  return `${points > 0 ? "+" : ""}${points.toLocaleString("id-ID")}`;
}

function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-2.5">
      <dt className="shrink-0 text-[var(--mut)]">{label}</dt>
      <dd className="min-w-0 break-words text-right font-semibold">{children}</dd>
    </div>
  );
}

function LedgerDetail({ item, showPhone }: { item: LedgerItem; showPhone: boolean }) {
  const badge = typeLabel(item.type);
  const { transaction: tx, redemption: rd } = item;
  const shift = tx?.shift ?? rd?.shift;
  return (
    <>
      <div className="rounded-[16px] bg-[var(--bg)] px-4 py-4">
        <StatusPill variant={badge.variant}>{badge.label}</StatusPill>
        <div
          className={`mt-2 text-[32px] font-bold leading-none tracking-[-0.025em] tabular-nums ${
            item.points >= 0 ? "text-[var(--brand)]" : "text-[var(--bad)]"
          }`}
        >
          {formatPoints(item.points)} <span className="text-[15px]">poin</span>
        </div>
        <div className="mt-2 text-[12.5px] text-[var(--mut)]">
          {formatTanggalWaktu(item.createdAt)}
        </div>
      </div>
      <dl className="mt-2 divide-y divide-[var(--line)]">
        <DetailRow label="Member">{item.member.name}</DetailRow>
        <DetailRow label="Kode member">
          <span className="font-mono">{item.member.code}</span>
        </DetailRow>
        {showPhone && (
          <DetailRow label="No. HP">{formatPhoneDisplay(item.member.phone)}</DetailRow>
        )}
        {tx && <DetailRow label="Total belanja">{formatRupiah(tx.amount)}</DetailRow>}
        {tx?.isVoided && (
          <DetailRow label="Status transaksi">
            <span className="text-[var(--bad)]">
              Di-void{tx.voidReason ? `: ${tx.voidReason}` : ""}
            </span>
          </DetailRow>
        )}
        {rd && (
          <>
            <DetailRow label="Reward">{rd.reward.name}</DetailRow>
            {rd.items?.map((it) => (
              <DetailRow key={it.slot} label={BUNDLE_SLOT_LABELS[it.slot] ?? it.slot}>
                {it.reward.name}
              </DetailRow>
            ))}
            <DetailRow label="Kode voucher">
              <span className="font-mono">{rd.voucherCode}</span>
            </DetailRow>
            {rd.status && (
              <DetailRow label="Status voucher">{VOUCHER_STATUS[rd.status]}</DetailRow>
            )}
            {rd.usedAt && (
              <DetailRow label="Ditukar pada">{formatTanggalWaktu(rd.usedAt)}</DetailRow>
            )}
            {rd.cancelledAt && (
              <DetailRow label="Dibatalkan pada">
                {formatTanggalWaktu(rd.cancelledAt)}
              </DetailRow>
            )}
            {rd.cancelReason && (
              <DetailRow label="Alasan batal">{rd.cancelReason}</DetailRow>
            )}
          </>
        )}
        {shift && <DetailRow label="Shift">{SHIFT_LABEL[shift] ?? shift}</DetailRow>}
        <DetailRow label="Outlet">{item.branch.name}</DetailRow>
        <DetailRow label="Petugas">{item.createdBy?.name ?? "Sistem"}</DetailRow>
        {item.note && <DetailRow label="Keterangan">{item.note}</DetailRow>}
      </dl>
    </>
  );
}

function LedgerTableSection({
  brandId,
  branchId,
  canCancel,
  showPhone,
  onTotalCountChange,
  externalReloadSignal,
  initialSearch,
}: {
  brandId?: string;
  branchId?: string;
  canCancel: boolean;
  showPhone: boolean;
  onTotalCountChange?: (count: number) => void;
  externalReloadSignal?: number;
  initialSearch?: string;
}) {
  const [items, setItems] = useState<LedgerItem[]>([]);
  const [search, setSearch] = useState(initialSearch ?? "");
  const [debouncedSearch, setDebouncedSearch] = useState(initialSearch ?? "");
  const [filter, setFilter] = useState(NO_FILTER);
  const { types, startDate, endDate } = filter;
  const [filterOpen, setFilterOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);
  const [totalCount, setTotalCount] = useState(0);
  const [detail, setDetail] = useState<LedgerItem | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<{
    redemptionId: string;
    voucherCode: string;
    rewardName: string;
    memberName: string;
  } | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [search]);

  // Data di layar milik `loadedQuery`; begitu filter atau halaman berubah, skeleton tampil
  const query = JSON.stringify([
    debouncedSearch,
    types,
    startDate,
    endDate,
    brandId,
    branchId,
    page,
    pageSize,
  ]);
  const [loadedQuery, setLoadedQuery] = useState<string | null>(null);
  const loading = loadedQuery !== query;

  const loadData = useCallback(() => {
    let isMounted = true;
    getLedgerList({
      search: debouncedSearch,
      types,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      brandId,
      branchId,
      page,
      limit: pageSize,
    })
      .then((res) => {
        if (isMounted) {
          setItems(res.items as LedgerItem[]);
          setTotalPages(res.totalPages);
          setTotalCount(res.totalCount);
          onTotalCountChange?.(res.totalCount);
          setLoadedQuery(query);
        }
      })
      .catch((err: unknown) => {
        if (isMounted) {
          const msg =
            err instanceof Error ? err.message : "Gagal memuat riwayat poin";
          toast.error(msg);
          setLoadedQuery(query);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [
    debouncedSearch,
    types,
    startDate,
    endDate,
    brandId,
    branchId,
    page,
    pageSize,
    query,
    onTotalCountChange,
  ]);

  function reload() {
    setLoadedQuery(null);
    loadData();
  }

  useEffect(() => {
    return loadData();
  }, [loadData, externalReloadSignal]);

  function applyFilter(next: LedgerFilter) {
    setFilter(next);
    setPage(1);
  }

  function resetFilters() {
    setSearch("");
    applyFilter(NO_FILTER);
  }

  function openDetail(item: LedgerItem) {
    setDetail(item);
    setDetailOpen(true);
  }

  function openCancel(item: LedgerItem) {
    if (!item.redemption) return;
    setCancelTarget({
      redemptionId: item.redemption.id,
      voucherCode: item.redemption.voucherCode,
      rewardName: item.redemption.reward.name,
      memberName: item.member.name,
    });
    setCancelReason("");
    setDetailOpen(false);
    setCancelOpen(true);
  }

  function isCancellable(item: LedgerItem) {
    return canCancel && item.type === "REDEEM" && item.redemption?.status === "USED";
  }

  async function handleExport() {
    setExporting(true);
    try {
      const res = await fetch("/api/ledger/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          search: debouncedSearch,
          types,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
          brandId,
          branchId,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error || "Gagal mengekspor riwayat poin");
      }
      const count = Number(res.headers.get("X-Row-Count"));
      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download =
        res.headers.get("Content-Disposition")?.match(/filename="(.+)"/)?.[1] ??
        "riwayat-poin.csv";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      toast.success(`${count.toLocaleString("id-ID")} baris riwayat poin diekspor.`);
      setExportOpen(false);
    } catch (err: unknown) {
      toast.error(
        err instanceof TypeError || !(err instanceof Error)
          ? "Ekspor terputus. Periksa koneksi, lalu coba lagi."
          : err.message
      );
    } finally {
      setExporting(false);
    }
  }

  async function handleConfirmCancel() {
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
      setCancelOpen(false);
      reload();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal membatalkan penukaran"
      );
    } finally {
      setCancelling(false);
    }
  }

  const activeFilters = types.length + Number(Boolean(startDate || endDate));

  return (
    <>
      {/* Pencarian, filter, dan daftar mutasi (kartu < 640px, tabel >= 640px) */}
      <div
        className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-3.5 sm:px-5 sm:py-[18px] min-w-0"
        style={{ boxShadow: "var(--sh)" }}
      >
        <div className="flex items-center gap-2 sm:flex-wrap sm:gap-2.5">
          <label className="relative min-w-0 flex-1 sm:max-w-[420px]">
            <span className="sr-only">Cari riwayat</span>
            <Search
              size={17}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--mut)]"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari member / kode / HP"
              className="w-full min-h-[44px] rounded-[12px] border border-[var(--line)] bg-[var(--in)] pl-10 pr-3.5 text-[14px] text-[var(--ink)] focus:outline-none focus:border-[var(--brand)]"
            />
          </label>
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => setFilterOpen(true)}
            className={`${btnSecondary} relative max-sm:w-11 max-sm:px-0!`}
          >
            <SlidersHorizontal size={16} />
            <span className="max-sm:sr-only">Filter</span>
            {activeFilters > 0 && (
              <span
                aria-label={`${activeFilters} filter aktif`}
                className="grid size-5 place-items-center max-sm:absolute max-sm:-right-1.5 max-sm:-top-1.5 rounded-full bg-[var(--btn)] text-[11px] font-bold text-white"
              >
                {activeFilters}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={reload}
            disabled={loading}
            aria-label="Segarkan"
            title="Segarkan"
            className={`${btnSecondary} px-3! max-sm:hidden sm:ml-auto`}
          >
            <RefreshCw size={16} />
          </button>
          <button
            type="button"
            onClick={() => setExportOpen(true)}
            disabled={loading || search !== debouncedSearch || totalCount === 0}
            className={`${btnPrimary} max-sm:w-11 max-sm:px-0!`}
          >
            <Download size={16} />
            <span className="max-sm:sr-only">Ekspor</span>
          </button>
        </div>

        {activeFilters > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {(startDate || endDate) && (
              <FilterChip
                label={periodLabel(filter)}
                onRemove={() => applyFilter({ ...filter, startDate: "", endDate: "" })}
              />
            )}
            {types.map((t) => (
              <FilterChip
                key={t}
                label={TYPE_FILTER_LABEL[t]}
                onRemove={() => applyFilter({ ...filter, types: types.filter((x) => x !== t) })}
              />
            ))}
            <button
              type="button"
              onClick={resetFilters}
              className="min-h-[36px] px-2 text-[13px] font-semibold text-[var(--brand)] cursor-pointer hover:underline"
            >
              Hapus semua
            </button>
          </div>
        )}

        <div className="mt-2 sm:mt-4">
        {loading ? (
          <>
            <div className="sm:hidden">
              <ListSkeleton rows={8} />
            </div>
            <div className="hidden sm:block">
              <TableSkeleton columns={6} rows={items.length || pageSize} />
            </div>
          </>
        ) : (
          <div className="animate-in fade-in duration-200 motion-reduce:animate-none">
            {/* Daftar ringkas HP (< 640px); rincian lengkap ada di slide over */}
            <div className="sm:hidden">
              {items.length === 0 ? (
                <EmptyState
                  icon={<History size={24} />}
                  title="Tidak ada riwayat yang cocok"
                  description="Ubah filter pencarian atau rentang tanggal."
                />
              ) : (
                <ul className="divide-y divide-[var(--line)]">
                  {items.map((item) => {
                    const Icon = TYPE_ICON[item.type];
                    const rd = item.redemption;
                    return (
                      <li
                        key={item.id}
                        className="relative flex items-center gap-3 py-2.5 active:bg-[var(--in)] has-focus-visible:outline-2 has-focus-visible:outline-[var(--brand)]"
                      >
                        <span
                          aria-hidden="true"
                          className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-[var(--in)] text-[var(--brand)]"
                        >
                          <Icon size={17} />
                        </span>
                        <div className="min-w-0 flex-1">
                          {/* after:inset-0 membuat seluruh baris bisa ditekan */}
                          <button
                            type="button"
                            onClick={() => openDetail(item)}
                            className="block w-full truncate text-left text-[14px] font-bold leading-snug text-[var(--ink)] cursor-pointer outline-none after:absolute after:inset-0 after:content-['']"
                          >
                            {item.member.name}
                          </button>
                          <span className="block truncate text-[12px] text-[var(--mut)]">
                            {rd?.status === "CANCELLED" && (
                              <b className="font-semibold text-[var(--bad)]">Dibatalkan · </b>
                            )}
                            {TYPE_FILTER_LABEL[item.type]}
                            {rd
                              ? ` · ${rd.reward.name}`
                              : item.transaction && ` · ${formatRupiah(item.transaction.amount)}`}
                          </span>
                        </div>
                        <div className="shrink-0 text-right">
                          <b
                            className={`block text-[14.5px] font-bold leading-snug tabular-nums ${
                              item.points >= 0 ? "text-[var(--brand)]" : "text-[var(--bad)]"
                            }`}
                          >
                            {formatPoints(item.points)}
                          </b>
                          <span className="text-[11.5px] tabular-nums text-[var(--mut)]">
                            {shortDateTime.format(new Date(item.createdAt))}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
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
                      onClick={() => openDetail(item)}
                      className="hover:bg-[var(--bg)]/60 transition-colors cursor-pointer"
                    >
                      <td className="px-3.5 py-3 text-[13px] text-[var(--mut)] whitespace-nowrap">
                        {formatTanggalWaktu(item.createdAt)}
                      </td>
                      <td className="px-3.5 py-3">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openDetail(item);
                          }}
                          aria-label={`Lihat detail riwayat ${item.member.name}`}
                          className="rounded text-left font-bold text-[var(--ink)] cursor-pointer hover:underline"
                        >
                          {item.member.name}
                        </button>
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
                          {formatPoints(item.points)}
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
                        {item.createdBy ? item.createdBy.name : "Sistem"}
                      </td>
                    </tr>
                  );
                })}
              </DataTable>
            </div>
          </div>
        )}

        {/* Paginasi */}
        <div className="pt-4 mt-2 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-[var(--mut)]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <label className="inline-flex items-center gap-2">
              Baris per halaman
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                className="min-h-[40px] rounded-[10px] border border-[var(--line)] bg-[var(--card)] px-2.5 text-[13px] font-semibold text-[var(--ink)] cursor-pointer"
              >
                {PAGE_SIZES.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <span className="tabular-nums" aria-live="polite">
              {totalCount === 0
                ? "0 data"
                : `${((page - 1) * pageSize + 1).toLocaleString("id-ID")}–${Math.min(
                    page * pageSize,
                    totalCount
                  ).toLocaleString("id-ID")} dari ${totalCount.toLocaleString("id-ID")}`}
            </span>
          </div>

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
      </div>

      <LedgerFilterPanel
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        value={filter}
        onApply={(next) => {
          applyFilter(next);
          setFilterOpen(false);
        }}
        scope={{ search: debouncedSearch, brandId, branchId }}
      />

      <Overlay
        side
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title="Detail riwayat poin"
        footer={
          detail && isCancellable(detail) ? (
            <button
              type="button"
              className={`${btnDanger} w-full`}
              onClick={() => openCancel(detail)}
            >
              <Ban size={16} />
              Batalkan penukaran
            </button>
          ) : (
            <button
              type="button"
              className={`${btnPrimary} w-full`}
              onClick={() => setDetailOpen(false)}
            >
              Tutup
            </button>
          )
        }
      >
        {detail && <LedgerDetail item={detail} showPhone={showPhone} />}
      </Overlay>

      <ConfirmDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        onConfirm={handleExport}
        busy={exporting}
        title="Ekspor riwayat poin?"
        description={
          <>
            <b className="text-[var(--ink)]">{totalCount.toLocaleString("id-ID")} baris</b> yang
            cocok dengan filter akan diunduh sebagai CSV, bukan hanya yang tampil di halaman ini.
          </>
        }
        confirmLabel="Ya, ekspor"
      >
        <dl className="divide-y divide-[var(--line)] rounded-[14px] bg-[var(--bg)] px-4">
          <DetailRow label="Pencarian">{debouncedSearch.trim() || "Semua member"}</DetailRow>
          <DetailRow label="Jenis">
            {types.map((t) => TYPE_FILTER_LABEL[t]).join(", ") || "Semua jenis"}
          </DetailRow>
          <DetailRow label="Tanggal">{periodLabel(filter)}</DetailRow>
        </dl>
      </ConfirmDialog>

      <ConfirmDialog
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        onConfirm={handleConfirmCancel}
        busy={cancelling}
        disabled={cancelReason.trim().length < 3}
        danger
        title="Batalkan penukaran?"
        description={
          cancelTarget && (
            <>
              <b className="text-[var(--ink)]">{cancelTarget.rewardName}</b> milik{" "}
              <b className="text-[var(--ink)]">{cancelTarget.memberName}</b> (
              <span className="font-mono">{cancelTarget.voucherCode}</span>). Poin dan stok
              dikembalikan, dan pembatalan tercatat di riwayat.
            </>
          )
        }
        confirmLabel="Ya, batalkan"
        cancelLabel="Kembali"
      >
        <label className="grid gap-1.5 text-[13px] font-semibold">
          Alasan pembatalan (wajib)
          <textarea
            required
            rows={3}
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Contoh: salah pilih menu"
            className="w-full rounded-[12px] border border-[var(--line)] bg-[var(--in)] px-3.5 py-2.5 text-[14px] font-normal text-[var(--ink)] focus:border-[var(--brand)] focus:outline-none"
          />
        </label>
      </ConfirmDialog>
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
        <div className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 sm:p-5 shadow-[var(--sh)]">
<TableSkeleton columns={6} />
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
              showPhone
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
        subtitle={`${subtitle} (${totalCount.toLocaleString("id-ID")} entri)`}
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
        showPhone={role !== "CASHIER"}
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

function FilterChip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <button
      type="button"
      onClick={onRemove}
      aria-label={`Hapus filter ${label}`}
      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[var(--in)] px-3 text-[13px] font-semibold text-[var(--ink)] cursor-pointer hover:bg-[var(--line)]"
    >
      {label}
      <X size={14} aria-hidden="true" />
    </button>
  );
}

interface FilterPanelProps {
  value: LedgerFilter;
  onApply: (next: LedgerFilter) => void;
  scope: { search: string; brandId?: string; branchId?: string };
  open: boolean;
  onClose: () => void;
}

/** Pilihan di sini baru berlaku setelah tombol "Tampilkan" ditekan. */
function LedgerFilterPanel({ value, onApply, scope, open, onClose }: FilterPanelProps) {
  const [draft, setDraft] = useState(value);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setDraft(value);
  }

  const [startDate, endDate] =
    draft.startDate && draft.endDate && draft.startDate > draft.endDate
      ? [draft.endDate, draft.startDate]
      : [draft.startDate, draft.endDate];
  const { types } = draft;
  const { search, brandId, branchId } = scope;
  const key = JSON.stringify([types, startDate, endDate, search, brandId, branchId]);
  const [counted, setCounted] = useState<{ key: string; total: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const timer = setTimeout(() => {
      getLedgerList({
        search,
        types,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        brandId,
        branchId,
        page: 1,
        limit: 1,
      })
        .then((res) => active && setCounted({ key, total: res.totalCount }))
        .catch(() => {}); // jumlah hanya info; filter tetap bisa diterapkan
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, key, search, types, startDate, endDate, brandId, branchId]);

  const total = counted?.key === key ? counted.total : null;
  const today = daysAgo(0);
  const chip = (on: boolean) =>
    `min-h-[40px] rounded-full px-3.5 text-[13px] font-semibold cursor-pointer ${
      on ? "bg-[var(--btn)] text-white" : "bg-[var(--in)] text-[var(--ink)] hover:bg-[var(--line)]"
    }`;

  return (
    <Overlay
      side
      open={open}
      onClose={onClose}
      title="Filter"
      footer={
        <>
          <button type="button" className={btnSecondary} onClick={() => setDraft(NO_FILTER)}>
            Reset
          </button>
          <button
            type="button"
            className={`${btnPrimary} flex-1`}
            onClick={() => onApply({ types, startDate, endDate })}
          >
            {total === null
              ? "Tampilkan data"
              : total === 0
                ? "Tidak ada yang cocok"
                : `Tampilkan ${total.toLocaleString("id-ID")} data`}
          </button>
        </>
      }
    >
      <fieldset>
        <legend className="mb-2.5 text-[14px] font-bold">Periode</legend>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            aria-pressed={!draft.startDate && !draft.endDate}
            className={chip(!draft.startDate && !draft.endDate)}
            onClick={() => setDraft({ ...draft, startDate: "", endDate: "" })}
          >
            Semua
          </button>
          {PERIODS.map(([days, label]) => {
            const from = daysAgo(days);
            const on = draft.startDate === from && draft.endDate === today;
            return (
              <button
                key={days}
                type="button"
                aria-pressed={on}
                className={chip(on)}
                onClick={() => setDraft({ ...draft, startDate: from, endDate: today })}
              >
                {label}
              </button>
            );
          })}
        </div>
        <div className="mt-3.5 grid grid-cols-2 gap-2.5">
          {(
            [
              ["startDate", "Dari"],
              ["endDate", "Sampai"],
            ] as const
          ).map(([field, label]) => (
            <label key={field} className="grid min-w-0 gap-1 text-[13px] text-[var(--mut)]">
              {label}
              <input
                type="date"
                max={today}
                value={draft[field]}
                onChange={(e) => setDraft({ ...draft, [field]: e.target.value })}
                className="min-h-[44px] w-full min-w-0 rounded-[12px] border border-[var(--line)] bg-[var(--in)] px-3 text-[14px] text-[var(--ink)]"
              />
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="mt-6">
        <legend className="text-[14px] font-bold">Jenis mutasi</legend>
        <p className="mb-1.5 mt-0.5 text-[13px] text-[var(--mut)]">
          Boleh lebih dari satu. Kosong berarti semua jenis.
        </p>
        {ALL_TYPES.map((option) => (
          <label
            key={option}
            className="flex min-h-[44px] cursor-pointer items-center gap-3 text-[14px]"
          >
            <input
              type="checkbox"
              checked={types.includes(option)}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  types: ALL_TYPES.filter((t) => (t === option ? e.target.checked : types.includes(t))),
                })
              }
              className="size-[18px] accent-[var(--brand)]"
            />
            {TYPE_FILTER_LABEL[option]}
          </label>
        ))}
      </fieldset>
    </Overlay>
  );
}
