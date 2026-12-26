"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { Shift, VoucherStatus } from "@prisma/client";
import { Ban, Download, FileSpreadsheet, Gift, RefreshCw, WalletCards } from "lucide-react";
import { toast } from "sonner";
import {
  getReportRedemptions,
  getReportSummary,
  getReportTransactions,
} from "@/app/actions/laporan";
import { voidTransaction } from "@/app/actions/transaction";
import { downloadCsv } from "@/lib/download-csv";
import { formatRupiah, formatTanggalWaktu } from "@/lib/format";
import type {
  ReportFilter,
  ReportListParams,
  ReportRedemption,
  ReportSummary,
  ReportTransaction,
} from "@/lib/laporan";
import { formatPhoneDisplay } from "@/lib/phone";
import { BUNDLE_SLOT_LABELS } from "@/lib/reward-tiers";
import { RepeatVisitAlertBanner } from "@/components/admin/repeat-visit-banner";
import {
  BulkBar,
  CheckGroup,
  ClearFilters,
  DEFAULT_PAGE_SIZE,
  DetailRow,
  FilterButton,
  FilterChip,
  FilterOverlay,
  Pager,
  PeriodChip,
  PeriodFields,
  RowCheckbox,
  SHIFT_LABEL,
  SHIFT_OPTIONS,
  SearchBox,
  SelectAll,
  SortHeader,
  bulkBtn,
  cardClass,
  inputClass,
  orderedPeriod,
  periodLabel,
  toggled,
  type Period,
} from "@/components/ui/data-tools";
import { DataTable, EmptyState, PageHeader, SegmentedControl, StatusPill } from "@/components/ui/kopi-ui";
import {
  ConfirmDialog,
  Overlay,
  btnDanger,
  btnPrimary,
  btnSecondary,
} from "@/components/ui/overlay";
import { ListSkeleton, TableSkeleton } from "@/components/ui/skeleton";
import { useDebounced, useServerData } from "@/components/ui/use-server-data";

type Kind = "transactions" | "redemptions";
type Row = ReportTransaction | ReportRedemption;
type TxStatus = "ACTIVE" | "VOID";

interface Filter extends Period {
  shifts: Shift[];
  txStatus: TxStatus[];
  cashierIds: string[];
  voucherStatus: VoucherStatus[];
}

const TX_STATUS_OPTIONS = [
  { value: "ACTIVE", label: "Aktif" },
  { value: "VOID", label: "Void" },
] as const;
const VOUCHER_OPTIONS = [
  { value: "USED", label: "Selesai" },
  { value: "UNUSED", label: "Belum dipakai" },
  { value: "CANCELLED", label: "Dibatalkan" },
] as const;
const VOUCHER_PILL = {
  USED: "success",
  UNUSED: "warn",
  CANCELLED: "danger",
} as const;
const labelOf = (options: ReadonlyArray<{ value: string; label: string }>, value: string) =>
  options.find((o) => o.value === value)?.label ?? value;

const NOUN: Record<Kind, string> = { transactions: "transaksi", redemptions: "penukaran" };
const isTx = (row: Row): row is ReportTransaction => "amount" in row;

const shortDateTime = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Jakarta",
});

function loadRows({ kind, ...params }: ReportListParams & { kind: Kind }): Promise<{
  items: Row[];
  totalCount: number;
}> {
  return kind === "transactions" ? getReportTransactions(params) : getReportRedemptions(params);
}

/** Hanya filter milik tab yang sedang dibuka yang dikirim. */
function toParams(kind: Kind, f: Filter): ReportFilter {
  return {
    ...orderedPeriod(f),
    shifts: f.shifts,
    ...(kind === "transactions"
      ? { txStatus: f.txStatus, cashierIds: f.cashierIds }
      : { voucherStatus: f.voucherStatus }),
  };
}

function RowStatus({ row }: { row: Row }) {
  if (isTx(row)) {
    return (
      <StatusPill variant={row.isVoided ? "danger" : "success"}>
        {row.isVoided ? "Void" : "Aktif"}
      </StatusPill>
    );
  }
  return (
    <StatusPill variant={VOUCHER_PILL[row.status]}>
      {labelOf(VOUCHER_OPTIONS, row.status)}
    </StatusPill>
  );
}

export function LaporanClient({
  isGM,
  brands,
  outlets,
  initial,
}: {
  isGM: boolean;
  brands: Array<{ id: string; name: string }>;
  outlets: Array<{ id: string; name: string; brandId: string }>;
  initial: Period & { shifts: Shift[]; brandId: string; branchId: string };
}) {
  const [kind, setKind] = useState<Kind>("transactions");
  const [filter, setFilter] = useState<Filter>({
    startDate: initial.startDate,
    endDate: initial.endDate,
    shifts: initial.shifts,
    txStatus: [],
    cashierIds: [],
    voucherStatus: [],
  });
  const [brandId, setBrandId] = useState(initial.brandId);
  const [branchId, setBranchId] = useState(initial.branchId);
  const scope = { brandId: brandId || undefined, branchId: branchId || undefined };

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounced(search);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [sort, setSort] = useState<{ by: "createdAt" | "amount"; dir: "asc" | "desc" }>({
    by: "createdAt",
    dir: "desc",
  });
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());

  const [filterOpen, setFilterOpen] = useState(false);
  const [detail, setDetail] = useState<Row | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [voidOpen, setVoidOpen] = useState(false);
  const [voidReason, setVoidReason] = useState("");
  const [voiding, setVoiding] = useState(false);
  const [exportMode, setExportMode] = useState<"all" | "selected">("all");
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  const params = { ...toParams(kind, filter), ...scope, search: debouncedSearch };
  const list = useServerData(
    loadRows,
    {
      ...params,
      kind,
      page,
      limit: pageSize,
      sort: kind === "transactions" ? sort.by : "createdAt",
      dir: sort.dir,
    },
    "Gagal memuat laporan"
  );
  const summary = useServerData(
    getReportSummary,
    { ...orderedPeriod(filter), shifts: filter.shifts, ...scope },
    "Gagal memuat rekap"
  );

  const rows = list.data?.items ?? [];
  const totalCount = list.data?.totalCount ?? 0;
  const loading = list.loading;
  const cashiers = summary.data?.cashiers ?? [];

  // Filter utama disimpan di URL supaya tetap ada saat halaman dimuat ulang
  const url = new URLSearchParams({
    from: filter.startDate,
    to: filter.endDate,
    ...(filter.shifts.length ? { shift: filter.shifts.join(",") } : {}),
    ...(brandId ? { brandId } : {}),
    ...(branchId ? { branchId } : {}),
  }).toString();
  useEffect(() => {
    window.history.replaceState(null, "", `?${url}`);
  }, [url]);

  /** Isi tabel berubah: kembali ke halaman 1 dan lepas pilihan yang tidak lagi tampil. */
  function resetView() {
    setPage(1);
    setSelected(new Set());
  }
  function applyFilter(next: Filter) {
    setFilter(next);
    resetView();
  }
  function changeKind(next: Kind) {
    setKind(next);
    setSort({ by: "createdAt", dir: "desc" });
    resetView();
  }
  function sortBy(by: "createdAt" | "amount") {
    setSort({ by, dir: sort.by === by && sort.dir === "desc" ? "asc" : "desc" });
    resetView();
  }
  function reload() {
    setSelected(new Set());
    list.reload();
    summary.reload();
  }
  function openDetail(row: Row) {
    setDetail(row);
    setDetailOpen(true);
  }
  function openExport(mode: "all" | "selected") {
    setExportMode(mode);
    setExportOpen(true);
  }

  async function handleVoid() {
    if (!detail) return;
    setVoiding(true);
    try {
      const res = await voidTransaction({ transactionId: detail.id, reason: voidReason.trim() });
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      toast.success("Transaksi di-void. Poin member sudah ditarik kembali.");
      setVoidOpen(false);
      reload();
    } catch {
      toast.error("Gagal membatalkan transaksi");
    } finally {
      setVoiding(false);
    }
  }

  async function handleExport() {
    setExporting(true);
    try {
      const count = await downloadCsv("/api/laporan/export", {
        kind,
        ...params,
        ...(exportMode === "selected" ? { ids: [...selected] } : {}),
      });
      toast.success(`${count.toLocaleString("id-ID")} baris ${NOUN[kind]} diekspor.`);
      setExportOpen(false);
      if (exportMode === "selected") setSelected(new Set());
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Gagal mengekspor laporan");
    } finally {
      setExporting(false);
    }
  }

  const chips: Array<{ key: string; label: string; next: Filter }> = [
    ...filter.shifts.map((x) => ({
      key: x,
      label: `Shift ${SHIFT_LABEL[x]}`,
      next: { ...filter, shifts: filter.shifts.filter((y) => y !== x) },
    })),
    ...(kind === "transactions"
      ? [
          ...filter.txStatus.map((x) => ({
            key: x,
            label: labelOf(TX_STATUS_OPTIONS, x),
            next: { ...filter, txStatus: filter.txStatus.filter((y) => y !== x) },
          })),
          ...filter.cashierIds.map((x) => ({
            key: x,
            label: cashiers.find((c) => c.id === x)?.name ?? "Kasir",
            next: { ...filter, cashierIds: filter.cashierIds.filter((y) => y !== x) },
          })),
        ]
      : filter.voucherStatus.map((x) => ({
          key: x,
          label: labelOf(VOUCHER_OPTIONS, x),
          next: { ...filter, voucherStatus: filter.voucherStatus.filter((y) => y !== x) },
        }))),
  ];

  const empty = (
    <EmptyState
      icon={<FileSpreadsheet size={24} />}
      title={`Tidak ada ${NOUN[kind]} yang cocok`}
      description="Ubah pencarian, filter, atau periodenya."
    />
  );
  const exportCount = exportMode === "selected" ? selected.size : totalCount;

  return (
    <div>
      <PageHeader
        title="Laporan"
        subtitle={isGM ? "Transaksi & penukaran lintas outlet" : "Transaksi & penukaran outlet ini"}
      />

      {isGM && (
        <div className={`${cardClass} mb-4 grid gap-3 sm:grid-cols-2`}>
          <label className="grid gap-1.5 text-[13px] font-medium">
            Brand
            <select
              value={brandId}
              onChange={(e) => {
                setBrandId(e.target.value);
                setBranchId("");
                applyFilter({ ...filter, cashierIds: [] });
              }}
              className={inputClass}
            >
              <option value="">Semua brand</option>
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1.5 text-[13px] font-medium">
            Outlet
            <select
              value={branchId}
              onChange={(e) => {
                setBranchId(e.target.value);
                applyFilter({ ...filter, cashierIds: [] });
              }}
              className={inputClass}
            >
              <option value="">Semua outlet</option>
              {outlets
                .filter((o) => !brandId || o.brandId === brandId)
                .map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
            </select>
          </label>
        </div>
      )}

      <div className="mb-3.5">
        <SegmentedControl
          value={kind}
          onChange={changeKind}
          options={[
            { value: "transactions", label: "Transaksi" },
            { value: "redemptions", label: "Penukaran" },
          ]}
        />
      </div>

      {summary.data?.repeatVisit && <RepeatVisitAlertBanner report={summary.data.repeatVisit} />}

      <ShiftRecap
        kind={kind}
        summary={summary.data}
        loading={summary.loading}
        period={periodLabel(filter)}
      />

      <div className={`${cardClass} mt-4`}>
        <div className="flex items-center gap-2 sm:flex-wrap sm:gap-2.5">
          <SearchBox
            value={search}
            onChange={(next) => {
              setSearch(next);
              resetView();
            }}
            label={`Cari ${NOUN[kind]}`}
            placeholder={
              kind === "transactions" ? "Cari member / kode / HP" : "Cari member / voucher / reward"
            }
          />
          <FilterButton count={chips.length} onClick={() => setFilterOpen(true)} />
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
            onClick={() => openExport("all")}
            disabled={loading || search !== debouncedSearch || totalCount === 0}
            className={`${btnPrimary} max-sm:w-11 max-sm:px-0!`}
          >
            <Download size={16} />
            <span className="max-sm:sr-only">Ekspor</span>
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <PeriodChip label={periodLabel(filter)} onClick={() => setFilterOpen(true)} />
          {chips.map((chip) => (
            <FilterChip
              key={chip.key}
              label={chip.label}
              onRemove={() => applyFilter(chip.next)}
            />
          ))}
          {chips.length > 0 && (
            <ClearFilters
              onClick={() =>
                applyFilter({
                  ...filter,
                  shifts: [],
                  txStatus: [],
                  cashierIds: [],
                  voucherStatus: [],
                })
              }
            />
          )}
        </div>

        <div className="mt-2 sm:mt-4">
          {loading ? (
            <>
              <div className="sm:hidden">
                <ListSkeleton rows={8} />
              </div>
              <div className="hidden sm:block">
                <TableSkeleton columns={7} rows={rows.length || pageSize} />
              </div>
            </>
          ) : (
            <div className="animate-in fade-in duration-200 motion-reduce:animate-none">
              <div className="sm:hidden">
                {rows.length === 0 ? (
                  empty
                ) : (
                  <ul className="divide-y divide-[var(--line)]">
                    {rows.map((row) => (
                      <MobileRow
                        key={row.id}
                        row={row}
                        checked={selected.has(row.id)}
                        onCheck={(on) => setSelected(toggled(selected, row.id, on))}
                        onOpen={() => openDetail(row)}
                      />
                    ))}
                  </ul>
                )}
              </div>
              <div className="hidden sm:block">
                <DataTable
                  isEmpty={rows.length === 0}
                  empty={empty}
                  columns={[
                    <SelectAll
                      key="all"
                      ids={rows.map((r) => r.id)}
                      selected={selected}
                      onChange={setSelected}
                    />,
                    <SortHeader
                      key="time"
                      label="Waktu"
                      dir={sort.by === "createdAt" ? sort.dir : null}
                      onClick={() => sortBy("createdAt")}
                    />,
                    "Shift",
                    "Member",
                    ...(kind === "transactions"
                      ? [
                          "Kasir",
                          <SortHeader
                            key="amount"
                            label="Nominal"
                            dir={sort.by === "amount" ? sort.dir : null}
                            onClick={() => sortBy("amount")}
                          />,
                        ]
                      : ["Reward"]),
                    "Poin",
                    "Status",
                  ]}
                >
                  {rows.map((row) => (
                    <DesktopRow
                      key={row.id}
                      row={row}
                      checked={selected.has(row.id)}
                      onCheck={(on) => setSelected(toggled(selected, row.id, on))}
                      onOpen={() => openDetail(row)}
                    />
                  ))}
                </DataTable>
              </div>
            </div>
          )}
          <Pager
            page={page}
            pageSize={pageSize}
            totalCount={totalCount}
            loading={loading}
            onPage={(next) => {
              setPage(next);
              setSelected(new Set());
            }}
            onPageSize={(size) => {
              setPageSize(size);
              resetView();
            }}
          />
        </div>
      </div>

      {kind === "redemptions" && summary.data && summary.data.rewardUsage.length > 0 && (
        <RewardUsageCard usage={summary.data.rewardUsage} />
      )}

      {selected.size > 0 && (
        <BulkBar label={`${selected.size} dipilih`} onClear={() => setSelected(new Set())}>
          <button type="button" className={bulkBtn} onClick={() => openExport("selected")}>
            <Download size={16} />
            Ekspor
          </button>
        </BulkBar>
      )}

      <ReportFilterPanel
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        kind={kind}
        value={filter}
        base={{ ...scope, search: debouncedSearch }}
        cashiers={cashiers}
        onApply={(next) => {
          applyFilter(next);
          setFilterOpen(false);
        }}
      />

      <Overlay
        side
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={`Detail ${NOUN[kind]}`}
        footer={
          detail && isTx(detail) && !isGM && !detail.isVoided ? (
            <button
              type="button"
              className={`${btnDanger} w-full`}
              onClick={() => {
                setVoidReason("");
                setDetailOpen(false);
                setVoidOpen(true);
              }}
            >
              <Ban size={16} />
              Void transaksi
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
        {detail && <ReportDetail row={detail} />}
      </Overlay>

      <ConfirmDialog
        open={voidOpen}
        onClose={() => setVoidOpen(false)}
        onConfirm={handleVoid}
        busy={voiding}
        disabled={voidReason.trim().length < 3}
        danger
        title="Void transaksi ini?"
        description="Omzet dan poin dari transaksi ini ditarik kembali. Tindakan ini tidak bisa dibatalkan."
        confirmLabel="Ya, void"
      >
        {detail && isTx(detail) && (
          <dl className="divide-y divide-[var(--line)] rounded-[14px] bg-[var(--bg)] px-4">
            <DetailRow label="Member">{detail.member.name}</DetailRow>
            <DetailRow label="Nominal">{formatRupiah(detail.amount)}</DetailRow>
            <DetailRow label="Poin ditarik">
              <span className="text-[var(--bad)]">
                -{detail.pointsEarned.toLocaleString("id-ID")}
              </span>
            </DetailRow>
          </dl>
        )}
        <label className="mt-4 grid gap-1.5 text-[13px] font-semibold">
          Alasan (minimal 3 karakter)
          <textarea
            rows={3}
            value={voidReason}
            onChange={(e) => setVoidReason(e.target.value)}
            placeholder="Contoh: salah ketik nominal"
            className={`${inputClass} py-2.5`}
          />
        </label>
      </ConfirmDialog>

      <ConfirmDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        onConfirm={handleExport}
        busy={exporting}
        title={`Ekspor ${NOUN[kind]}?`}
        description={
          <>
            <b className="text-[var(--ink)]">{exportCount.toLocaleString("id-ID")} baris</b>{" "}
            {exportMode === "selected"
              ? "yang dipilih akan diunduh sebagai CSV."
              : "yang cocok dengan filter akan diunduh sebagai CSV, bukan hanya yang tampil di halaman ini."}{" "}
            Nomor HP member ikut di dalamnya.
          </>
        }
        confirmLabel="Ya, ekspor"
      >
        {exportMode === "all" && (
          <dl className="divide-y divide-[var(--line)] rounded-[14px] bg-[var(--bg)] px-4">
            <DetailRow label="Periode">{periodLabel(filter)}</DetailRow>
            <DetailRow label="Pencarian">{debouncedSearch.trim() || "Semua member"}</DetailRow>
            <DetailRow label="Filter">
              {chips.map((c) => c.label).join(", ") || "Tanpa filter"}
            </DetailRow>
          </dl>
        )}
      </ConfirmDialog>
    </div>
  );
}

/* ---------- Rekap ---------- */

function ShiftRecap({
  kind,
  summary,
  loading,
  period,
}: {
  kind: Kind;
  summary: ReportSummary | null;
  loading: boolean;
  period: string;
}) {
  const cells =
    kind === "transactions"
      ? (summary?.transactions ?? []).map((s) => ({
          key: s.shift as string,
          label: SHIFT_LABEL[s.shift],
          value: formatRupiah(s.amount),
          sub: `${s.count.toLocaleString("id-ID")} transaksi · ${s.points.toLocaleString("id-ID")} poin`,
        }))
      : (summary?.redemptions ?? [])
          .filter((s) => s.shift || s.count > 0)
          .map((s) => ({
            key: s.shift ?? "UNUSED",
            label: s.shift ? SHIFT_LABEL[s.shift] : "Belum dipakai",
            value: `${s.count.toLocaleString("id-ID")} voucher`,
            sub: `${s.points.toLocaleString("id-ID")} poin`,
          }));
  const total =
    kind === "transactions"
      ? formatRupiah((summary?.transactions ?? []).reduce((n, s) => n + s.amount, 0))
      : `${(summary?.redemptions ?? []).reduce((n, s) => n + s.count, 0).toLocaleString("id-ID")} voucher`;

  return (
    <section
      aria-label="Rekap per shift"
      aria-busy={loading}
      className={`${cardClass} transition-opacity ${loading ? "opacity-60" : ""}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-[14px] font-semibold text-[var(--mut)]">
          {kind === "transactions" ? "Omzet" : "Penukaran"} · {period}
        </h2>
        <b className="text-[22px] font-bold tracking-[-0.025em] tabular-nums">
          {summary ? total : "–"}
        </b>
      </div>
      <dl
        className={`mt-3 divide-y divide-[var(--line)] border-t border-[var(--line)] sm:grid sm:divide-x sm:divide-y-0 ${
          cells.length === 4 ? "sm:grid-cols-4" : "sm:grid-cols-3"
        }`}
      >
        {cells.map((cell) => (
          <div
            key={cell.key}
            className="flex min-w-0 items-center justify-between gap-3 py-2.5 sm:block sm:px-4 sm:pb-0 sm:pt-3 sm:first:pl-0"
          >
            <dt className="text-[13px] text-[var(--mut)]">{cell.label}</dt>
            <dd className="min-w-0 text-right sm:text-left">
              <b className="block truncate text-[15.5px] tabular-nums sm:text-[18px]">
                {cell.value}
              </b>
              <span className="text-[12px] text-[var(--mut)] tabular-nums">{cell.sub}</span>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function RewardUsageCard({ usage }: { usage: ReportSummary["rewardUsage"] }) {
  return (
    <section className={`${cardClass} mt-4`}>
      <h2 className="mb-3 text-[16.5px] font-bold tracking-[-0.02em]">Item yang ditukar</h2>
      <ul className="divide-y divide-[var(--line)] sm:hidden">
        {usage.map((it) => (
          <li key={it.rewardId} className="flex items-center justify-between gap-3 py-2.5">
            <div className="min-w-0">
              <b className="block truncate text-[14px]">{it.name}</b>
              <span className="text-[12px] text-[var(--mut)] tabular-nums">
                Pagi {it.byShift.PAGI} · Siang {it.byShift.SIANG} · Malam {it.byShift.MALAM}
              </span>
            </div>
            <b className="tabular-nums text-[var(--brand)]">{it.totalCount}</b>
          </li>
        ))}
      </ul>
      <div className="hidden sm:block">
        <DataTable columns={["Item", "Satuan", "Dari paket", "Pagi", "Siang", "Malam", "Total"]}>
          {usage.map((it) => (
            <tr key={it.rewardId} className="text-[13.5px] tabular-nums">
              <td className="px-3.5 py-3 font-semibold">{it.name}</td>
              <td className="px-3.5 py-3">{it.singleCount}</td>
              <td className="px-3.5 py-3">{it.bundleCount}</td>
              <td className="px-3.5 py-3">{it.byShift.PAGI}</td>
              <td className="px-3.5 py-3">{it.byShift.SIANG}</td>
              <td className="px-3.5 py-3">{it.byShift.MALAM}</td>
              <td className="px-3.5 py-3 font-bold text-[var(--brand)]">{it.totalCount}</td>
            </tr>
          ))}
        </DataTable>
      </div>
    </section>
  );
}

/* ---------- Baris & detail ---------- */

interface RowProps {
  row: Row;
  checked: boolean;
  onCheck: (on: boolean) => void;
  onOpen: () => void;
}

function MobileRow({ row, checked, onCheck, onOpen }: RowProps) {
  const inactive = isTx(row) ? row.isVoided : row.status === "CANCELLED";
  const Icon = isTx(row) ? WalletCards : Gift;
  return (
    <li className="relative flex items-center gap-3 py-2.5 active:bg-[var(--in)] has-focus-visible:outline-2 has-focus-visible:outline-[var(--brand)]">
      <RowCheckbox checked={checked} onChange={onCheck} label={`Pilih ${row.member.name}`} />
      <Icon size={17} aria-hidden="true" className="shrink-0 text-[var(--brand)]" />
      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={onOpen}
          className="block w-full truncate text-left text-[14px] font-bold leading-snug cursor-pointer outline-none after:absolute after:inset-0 after:content-['']"
        >
          {row.member.name}
        </button>
        <span className="block truncate text-[12px] text-[var(--mut)]">
          {inactive && (
            <b className="font-semibold text-[var(--bad)]">
              {isTx(row) ? "Void · " : "Dibatalkan · "}
            </b>
          )}
          {isTx(row) ? `${SHIFT_LABEL[row.shift]} · ${row.cashier.name}` : row.reward.name}
        </span>
      </div>
      <div className="shrink-0 text-right">
        <b
          className={`block text-[14px] leading-snug tabular-nums ${
            inactive ? "text-[var(--mut)] line-through" : ""
          }`}
        >
          {isTx(row)
            ? formatRupiah(row.amount)
            : `-${row.pointsSpent.toLocaleString("id-ID")} poin`}
        </b>
        <span className="text-[11.5px] text-[var(--mut)] tabular-nums">
          {shortDateTime.format(new Date(row.createdAt))}
        </span>
      </div>
    </li>
  );
}

function DesktopRow({ row, checked, onCheck, onOpen }: RowProps) {
  const inactive = isTx(row) ? row.isVoided : row.status === "CANCELLED";
  const struck = inactive ? "text-[var(--mut)] line-through" : "";
  return (
    <tr
      onClick={onOpen}
      className={`cursor-pointer transition-colors ${
        checked ? "bg-[var(--mint)]/60" : "hover:bg-[var(--bg)]/60"
      }`}
    >
      <td className="w-10 px-3.5 py-3" onClick={(e) => e.stopPropagation()}>
        <RowCheckbox checked={checked} onChange={onCheck} label={`Pilih ${row.member.name}`} />
      </td>
      <td className="whitespace-nowrap px-3.5 py-3 text-[13px] text-[var(--mut)]">
        {formatTanggalWaktu(row.createdAt)}
      </td>
      <td className="px-3.5 py-3 text-[13px]">{row.shift ? SHIFT_LABEL[row.shift] : "—"}</td>
      <td className="px-3.5 py-3">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpen();
          }}
          aria-label={`Lihat detail ${row.member.name}`}
          className="rounded text-left font-bold cursor-pointer hover:underline"
        >
          {row.member.name}
        </button>
        <div className="font-mono text-[12px] text-[var(--mut)]">{row.member.code}</div>
      </td>
      {isTx(row) ? (
        <>
          <td className="px-3.5 py-3 text-[13px] text-[var(--mut)]">{row.cashier.name}</td>
          <td className={`whitespace-nowrap px-3.5 py-3 font-semibold tabular-nums ${struck}`}>
            {formatRupiah(row.amount)}
          </td>
          <td
            className={`whitespace-nowrap px-3.5 py-3 font-bold tabular-nums ${
              struck || "text-[var(--brand)]"
            }`}
          >
            +{row.pointsEarned.toLocaleString("id-ID")}
          </td>
        </>
      ) : (
        <>
          <td className="px-3.5 py-3 text-[13px]">
            <b>{row.reward.name}</b>
            {row.items.length > 0 && (
              <div className="text-[12px] text-[var(--mut)]">
                {row.items.map((it) => it.reward.name).join(" + ")}
              </div>
            )}
          </td>
          <td
            className={`whitespace-nowrap px-3.5 py-3 font-bold tabular-nums ${
              struck || "text-[var(--bad)]"
            }`}
          >
            -{row.pointsSpent.toLocaleString("id-ID")}
          </td>
        </>
      )}
      <td className="px-3.5 py-3">
        <RowStatus row={row} />
      </td>
    </tr>
  );
}

function ReportDetail({ row }: { row: Row }) {
  const person: ReactNode = (
    <>
      <DetailRow label="Member">{row.member.name}</DetailRow>
      <DetailRow label="Kode member">
        <span className="font-mono">{row.member.code}</span>
      </DetailRow>
      <DetailRow label="No. HP">{formatPhoneDisplay(row.member.phone)}</DetailRow>
    </>
  );
  return (
    <>
      <div className="rounded-[16px] bg-[var(--bg)] p-4">
        <RowStatus row={row} />
        <div className="mt-2 text-[28px] font-bold leading-none tracking-[-0.025em] tabular-nums">
          {isTx(row)
            ? formatRupiah(row.amount)
            : `-${row.pointsSpent.toLocaleString("id-ID")} poin`}
        </div>
        <div className="mt-2 text-[12.5px] text-[var(--mut)]">
          {formatTanggalWaktu(row.createdAt)}
        </div>
      </div>
      <dl className="mt-2 divide-y divide-[var(--line)]">
        {person}
        {isTx(row) ? (
          <>
            <DetailRow label="Poin didapat">+{row.pointsEarned.toLocaleString("id-ID")}</DetailRow>
            <DetailRow label="Kasir">{row.cashier.name}</DetailRow>
            {row.isVoided && (
              <>
                <DetailRow label="Alasan void">{row.voidReason ?? "—"}</DetailRow>
                <DetailRow label="Di-void oleh">{row.voidedBy?.name ?? "—"}</DetailRow>
                {row.voidedAt && (
                  <DetailRow label="Di-void pada">{formatTanggalWaktu(row.voidedAt)}</DetailRow>
                )}
              </>
            )}
          </>
        ) : (
          <>
            <DetailRow label="Reward">{row.reward.name}</DetailRow>
            {row.items.map((it) => (
              <DetailRow key={it.slot} label={BUNDLE_SLOT_LABELS[it.slot] ?? it.slot}>
                {it.reward.name}
              </DetailRow>
            ))}
            <DetailRow label="Kode voucher">
              <span className="font-mono">{row.voucherCode}</span>
            </DetailRow>
            {row.usedAt && (
              <DetailRow label="Ditukar pada">{formatTanggalWaktu(row.usedAt)}</DetailRow>
            )}
            {row.usedBy && <DetailRow label="Petugas">{row.usedBy.name}</DetailRow>}
            {row.cancelledAt && (
              <DetailRow label="Dibatalkan pada">{formatTanggalWaktu(row.cancelledAt)}</DetailRow>
            )}
            {row.cancelledBy && (
              <DetailRow label="Dibatalkan oleh">{row.cancelledBy.name}</DetailRow>
            )}
            {row.cancelReason && <DetailRow label="Alasan batal">{row.cancelReason}</DetailRow>}
          </>
        )}
        {row.shift && <DetailRow label="Shift">{SHIFT_LABEL[row.shift]}</DetailRow>}
        <DetailRow label="Outlet">{row.branch.name}</DetailRow>
      </dl>
    </>
  );
}

/* ---------- Filter ---------- */

interface FilterPanelProps {
  open: boolean;
  onClose: () => void;
  kind: Kind;
  value: Filter;
  base: { brandId?: string; branchId?: string; search: string };
  cashiers: Array<{ id: string; name: string }>;
  onApply: (next: Filter) => void;
}

/** Pilihan di sini baru berlaku setelah tombol "Tampilkan" ditekan. */
function ReportFilterPanel({
  open,
  onClose,
  kind,
  value,
  base,
  cashiers,
  onApply,
}: FilterPanelProps) {
  const [draft, setDraft] = useState(value);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setDraft(value);
  }
  const [count, setCount] = useState<{ key: string; total: number } | null>(null);
  const next = { ...draft, ...orderedPeriod(draft) };
  const key = JSON.stringify({ ...toParams(kind, next), ...base, kind, limit: 1 });

  useEffect(() => {
    if (!open) return;
    let active = true;
    const timer = setTimeout(() => {
      loadRows(JSON.parse(key))
        .then((res) => active && setCount({ key, total: res.totalCount }))
        .catch(() => {}); // jumlah hanya info; tombol tetap bisa dipakai
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, key]);

  return (
    <FilterOverlay
      open={open}
      onClose={onClose}
      onReset={() =>
        setDraft({ ...draft, shifts: [], txStatus: [], cashierIds: [], voucherStatus: [] })
      }
      onApply={() => onApply(next)}
      total={count?.key === key ? count.total : null}
    >
      <PeriodFields value={draft} onChange={(period) => setDraft({ ...draft, ...period })} />
      <CheckGroup
        legend="Shift"
        options={SHIFT_OPTIONS}
        value={draft.shifts}
        onChange={(shifts) => setDraft({ ...draft, shifts })}
      />
      {kind === "transactions" ? (
        <>
          <CheckGroup
            legend="Status"
            options={TX_STATUS_OPTIONS}
            value={draft.txStatus}
            onChange={(txStatus) => setDraft({ ...draft, txStatus })}
          />
          {cashiers.length > 1 && (
            <CheckGroup
              legend="Petugas"
              options={cashiers.map((c) => ({ value: c.id, label: c.name }))}
              value={draft.cashierIds}
              onChange={(cashierIds) => setDraft({ ...draft, cashierIds })}
            />
          )}
        </>
      ) : (
        <CheckGroup
          legend="Status voucher"
          options={VOUCHER_OPTIONS}
          value={draft.voucherStatus}
          onChange={(voucherStatus) => setDraft({ ...draft, voucherStatus })}
        />
      )}
    </FilterOverlay>
  );
}
