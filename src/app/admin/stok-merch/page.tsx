"use client";

import { useState, useEffect, useCallback, type ReactNode } from "react";
import { MerchType } from "@prisma/client";
import {
  PackageCheck,
  Minus,
  Plus,
  RefreshCw,
  Shirt,
  Tag,
  CupSoda,
} from "lucide-react";
import { saveMerchStocksAction } from "@/app/actions/bulk";
import { getOutletMerchStocks } from "@/app/actions/reward";
import {
  BulkBar,
  BulkFailures,
  CheckGroup,
  ClearFilters,
  DEFAULT_PAGE_SIZE,
  DetailRow,
  FilterButton,
  FilterChip,
  FilterOverlay,
  Pager,
  SearchBox,
  bulkBtn,
  cardClass,
} from "@/components/ui/data-tools";
import { ConfirmDialog } from "@/components/ui/overlay";
import {
  MERCH_TYPE_LABELS,
  groupMerchItemsByType,
} from "@/lib/reward-tiers";
import { ListSkeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import {
  PageHeader,
  StatusPill,
  EmptyState,
} from "@/components/ui/kopi-ui";

interface MerchStockItem {
  rewardId: string;
  name: string;
  description: string | null;
  pointsCost: number;
  merchType: MerchType | null;
  isActive: boolean;
  outletStock: number;
  hasOverride: boolean;
  waitingVouchers: number;
}

/** null = isian belum berupa angka stok yang sah. */
function parseStock(value: string): number | null {
  return /^\d{1,6}$/.test(value.trim()) ? Number(value) : null;
}

const SECTION_ICONS: Record<MerchType, ReactNode> = {
  KAOS: <Shirt size={18} />,
  TOPI: <Tag size={18} />,
  TUMBLER: <CupSoda size={18} />,
};

type StockState = "HABIS" | "MENIPIS" | "TERSEDIA";

const STOCK_STATES: Record<
  StockState,
  { label: string; variant: "danger" | "warn" | "success" }
> = {
  HABIS: { label: "Habis", variant: "danger" },
  MENIPIS: { label: "Menipis", variant: "warn" },
  TERSEDIA: { label: "Tersedia", variant: "success" },
};

/** Menipis: sisa 1 sampai 3, sama dengan prototype. */
const stockState = (stock: number): StockState =>
  stock <= 0 ? "HABIS" : stock < 4 ? "MENIPIS" : "TERSEDIA";

type TypeKey = MerchType | "LAINNYA";

const typeOf = (it: MerchStockItem): TypeKey => it.merchType ?? "LAINNYA";
const typeLabel = (t: TypeKey) => (t === "LAINNYA" ? "Lainnya" : MERCH_TYPE_LABELS[t]);

interface StockFilter {
  types: TypeKey[];
  states: StockState[];
}
const NO_FILTER: StockFilter = { types: [], states: [] };

/** Kosong berarti semua. */
const matches = (it: MerchStockItem, f: StockFilter) =>
  (f.types.length === 0 || f.types.includes(typeOf(it))) &&
  (f.states.length === 0 || f.states.includes(stockState(it.outletStock)));

const ROW_GRID =
  "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2.5 md:grid-cols-[minmax(0,1fr)_150px_110px_188px]";

function StockRow({
  item,
  role,
  draftValue,
  onDraftChange,
}: {
  item: MerchStockItem;
  role: string;
  draftValue: string;
  onDraftChange: (rewardId: string, val: string) => void;
}) {
  const draft = parseStock(draftValue);
  const state = STOCK_STATES[stockState(item.outletStock)];
  const step = (delta: number) =>
    onDraftChange(item.rewardId, String(Math.max(0, (draft ?? item.outletStock) + delta)));
  const stepClass =
    "grid size-11 shrink-0 place-items-center rounded-[12px] border border-[var(--line)] bg-[var(--card)] cursor-pointer hover:bg-[var(--in)] disabled:cursor-not-allowed disabled:opacity-40";
  return (
    <li className={`${ROW_GRID} py-3`}>
      <div className="flex min-w-0 items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-[var(--mint)] text-[var(--brand)] max-sm:hidden">
          {item.merchType ? SECTION_ICONS[item.merchType] : <PackageCheck size={18} />}
        </span>
        <div className="min-w-0">
          <b className="block break-words text-[14px] leading-snug">{item.name}</b>
          <span className="text-[12.5px] text-[var(--mut)]">
            {item.pointsCost.toLocaleString("id-ID")} poin
            {!item.isActive && " · Nonaktif di katalog"}
            {item.waitingVouchers > 0 && (
              <span className="md:hidden"> · {item.waitingVouchers} voucher menunggu</span>
            )}
          </span>
        </div>
      </div>

      <span className="text-[13px] tabular-nums text-[var(--mut)] max-md:hidden">
        {item.waitingVouchers || "–"}
      </span>
      <span className="max-md:hidden">
        <StatusPill variant={state.variant}>{state.label}</StatusPill>
      </span>

      {role === "SM" ? (
        <div className="justify-self-end">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              className={stepClass}
              aria-label={`Kurangi stok ${item.name}`}
              disabled={(draft ?? item.outletStock) <= 0}
              onClick={() => step(-1)}
            >
              <Minus size={16} />
            </button>
            <input
              inputMode="numeric"
              value={draftValue}
              aria-label={`Stok ${item.name}`}
              aria-invalid={draft === null}
              onFocus={(e) => e.target.select()}
              onChange={(e) => onDraftChange(item.rewardId, e.target.value)}
              className={`h-11 w-16 rounded-[12px] border bg-[var(--in)] text-center text-[16px] font-bold tabular-nums focus:outline-none focus:border-[var(--brand)] ${
                draft === null
                  ? "border-[var(--bad)]"
                  : draft !== item.outletStock
                    ? "border-[var(--brand)]"
                    : "border-[var(--line)]"
              }`}
            />
            <button
              type="button"
              className={stepClass}
              aria-label={`Tambah stok ${item.name}`}
              onClick={() => step(1)}
            >
              <Plus size={16} />
            </button>
          </div>
          {draft === null ? (
            <p className="mt-1 text-right text-[12px] text-[var(--bad)]">Isi angka 0–999.999</p>
          ) : (
            draft !== item.outletStock && (
              <p className="mt-1 text-center text-[12px] text-[var(--mut)]">
                Sebelumnya {item.outletStock}
              </p>
            )
          )}
        </div>
      ) : (
        <b className="justify-self-end text-[15px] tabular-nums">{item.outletStock} pcs</b>
      )}
    </li>
  );
}

export default function AdminStokMerchPage() {
  const [role, setRole] = useState<string>("SM");
  const [branchId, setBranchId] = useState<string>("");
  const [branches, setBranches] = useState<
    Array<{ id: string; name: string; isActive: boolean }>
  >([]);
  const [items, setItems] = useState<MerchStockItem[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState(NO_FILTER);
  // Pilihan di panel baru berlaku setelah tombol "Tampilkan" ditekan
  const [draftFilter, setDraftFilter] = useState(NO_FILTER);
  const [filterOpen, setFilterOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failures, setFailures] = useState<
    Array<{ id: string; name: string; error: string }> | null
  >(null);

  const loadData = useCallback((targetBranchId?: string) => {
    let mounted = true;
    getOutletMerchStocks(targetBranchId)
      .then((res) => {
        if (!mounted) return;
        setRole(res.role);
        setBranchId(res.branch.id);
        setBranches(res.branches);
        const { groups, uncategorized } = groupMerchItemsByType<MerchStockItem>(res.items);
        setItems([...groups.flatMap((g) => g.items), ...uncategorized]);

        const initDrafts: Record<string, string> = {};
        for (const it of res.items) {
          initDrafts[it.rewardId] = String(it.outletStock);
        }
        setDrafts(initDrafts);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!mounted) return;
        toast.error(err instanceof Error ? err.message : "Gagal memuat stok merchandise");
        setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    return loadData();
  }, [loadData]);

  function handleDraftChange(rewardId: string, val: string) {
    setDrafts((prev) => ({
      ...prev,
      [rewardId]: val,
    }));
  }

  const changes =
    role === "SM" && !loading
      ? items.flatMap((item) => {
          const stock = parseStock(drafts[item.rewardId] ?? String(item.outletStock));
          return stock === item.outletStock ? [] : [{ item, stock }];
        })
      : [];
  const hasInvalid = changes.some((c) => c.stock === null);

  function discardChanges() {
    setDrafts(Object.fromEntries(items.map((it) => [it.rewardId, String(it.outletStock)])));
  }

  async function handleSave() {
    setSaving(true);
    try {
      const res = await saveMerchStocksAction(
        changes.map(({ item, stock }) => ({
          rewardId: item.rewardId,
          stock: stock!,
          expectedStock: item.outletStock,
        }))
      );
      if (res.done > 0) toast.success(`Stok ${res.done} item disimpan.`);
      if (res.failed.length > 0) {
        setFailures(
          res.failed.map((f) => ({
            ...f,
            name: items.find((it) => it.rewardId === f.id)?.name ?? "Item",
          }))
        );
      }
      setConfirmOpen(false);
      loadData();
    } catch {
      toast.error("Gagal menyimpan stok");
    } finally {
      setSaving(false);
    }
  }

  const query = search.trim().toLowerCase();
  const found = items.filter((it) => it.name.toLowerCase().includes(query));
  const visible = found.filter((it) => matches(it, filter));
  const currentPage = Math.min(page, Math.max(1, Math.ceil(visible.length / pageSize)));
  const typeKeys = ([...Object.keys(MERCH_TYPE_LABELS), "LAINNYA"] as TypeKey[]).filter(
    (t) => t !== "LAINNYA" || items.some((it) => !it.merchType)
  );
  const chips = [
    ...filter.types.map((x) => ({
      label: typeLabel(x),
      next: { ...filter, types: filter.types.filter((y) => y !== x) },
    })),
    ...filter.states.map((x) => ({
      label: STOCK_STATES[x].label,
      next: { ...filter, states: filter.states.filter((y) => y !== x) },
    })),
  ];

  function applyFilter(next: StockFilter) {
    setFilter(next);
    setPage(1);
  }

  return (
    <div>
      <PageHeader
        title="Stok merchandise"
        subtitle={
          role === "GM"
            ? "Pantau stok Kaos, Topi, dan Tumbler per outlet (lihat saja)"
            : "Kelola ketersediaan stok Kaos, Topi, dan Tumbler outlet"
        }
        actions={
          <>
            {role === "GM" && branches.length > 0 && (
              <select
                aria-label="Pilih Outlet"
                value={branchId}
                onChange={(e) => {
                  setLoading(true);
                  loadData(e.target.value);
                }}
                className="w-full sm:w-auto max-w-full min-w-0 min-h-[44px] sm:min-h-0 border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[13.5px] font-semibold cursor-pointer"
                style={{ boxShadow: "var(--sh)" }}
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} {b.isActive ? "" : "(Nonaktif)"}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                loadData(role === "GM" ? branchId : undefined);
              }}
              disabled={loading}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 min-h-[44px] sm:min-h-0 text-[14px] font-semibold cursor-pointer disabled:opacity-50"
              style={{ boxShadow: "var(--sh)" }}
            >
              <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
              Segarkan
            </button>
          </>
        }
      />

      <div className={cardClass}>
        {loading ? (
          <ListSkeleton />
        ) : items.length === 0 ? (
          <EmptyState
            icon={<PackageCheck size={18} />}
            title="Belum ada merchandise"
            description="GM menambahkan merchandise lewat menu Katalog reward."
          />
        ) : (
          <>
            <div className="flex items-center gap-2">
              <SearchBox
                value={search}
                onChange={(v) => {
                  setSearch(v);
                  setPage(1);
                }}
                label="Cari merchandise"
                placeholder="Cari merchandise"
              />
              <FilterButton
                count={chips.length}
                onClick={() => {
                  setDraftFilter(filter);
                  setFilterOpen(true);
                }}
              />
            </div>
            {chips.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {chips.map((chip) => (
                  <FilterChip
                    key={chip.label}
                    label={chip.label}
                    onRemove={() => applyFilter(chip.next)}
                  />
                ))}
                <ClearFilters onClick={() => applyFilter(NO_FILTER)} />
              </div>
            )}

            {visible.length === 0 ? (
              <EmptyState
                icon={<PackageCheck size={18} />}
                title="Tidak ada yang cocok"
                description="Ubah pencarian atau filternya."
              />
            ) : (
              <>
                <div
                  aria-hidden="true"
                  className={`${ROW_GRID} mt-4 rounded-[10px] bg-[var(--bg)] py-2 text-[12px] font-semibold text-[var(--mut)] max-md:hidden`}
                >
                  <span className="pl-3">Merchandise</span>
                  <span>Voucher menunggu</span>
                  <span>Kondisi</span>
                  <span className={role === "SM" ? "text-center" : "pr-3 text-right"}>Stok</span>
                </div>
                <ul className="divide-y divide-[var(--line)] max-md:mt-2">
                  {visible
                    .slice((currentPage - 1) * pageSize, currentPage * pageSize)
                    .map((it) => (
                      <StockRow
                        key={it.rewardId}
                        item={it}
                        role={role}
                        draftValue={drafts[it.rewardId] ?? String(it.outletStock)}
                        onDraftChange={handleDraftChange}
                      />
                    ))}
                </ul>
                <Pager
                  page={currentPage}
                  pageSize={pageSize}
                  totalCount={visible.length}
                  loading={loading}
                  onPage={setPage}
                  onPageSize={(n) => {
                    setPageSize(n);
                    setPage(1);
                  }}
                />
              </>
            )}
          </>
        )}
      </div>

      <FilterOverlay
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        onReset={() => setDraftFilter(NO_FILTER)}
        onApply={() => {
          applyFilter(draftFilter);
          setFilterOpen(false);
        }}
        total={found.filter((it) => matches(it, draftFilter)).length}
      >
        <CheckGroup
          legend="Jenis"
          options={typeKeys.map((t) => ({ value: t, label: typeLabel(t) }))}
          value={draftFilter.types}
          onChange={(types) => setDraftFilter({ ...draftFilter, types })}
        />
        <CheckGroup
          legend="Kondisi stok"
          options={[
            { value: "HABIS", label: "Habis" },
            { value: "MENIPIS", label: "Menipis (sisa 1–3)" },
            { value: "TERSEDIA", label: "Tersedia" },
          ]}
          value={draftFilter.states}
          onChange={(states) => setDraftFilter({ ...draftFilter, states })}
        />
      </FilterOverlay>

      {changes.length > 0 && (
        <BulkBar
          label={`${changes.length} stok diubah`}
          onClear={discardChanges}
          clearLabel="Batalkan perubahan"
        >
          <button
            type="button"
            className={bulkBtn}
            disabled={hasInvalid}
            onClick={() => setConfirmOpen(true)}
          >
            Simpan
          </button>
        </BulkBar>
      )}

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={handleSave}
        busy={saving}
        disabled={hasInvalid || changes.length === 0}
        title={`Simpan ${changes.length} perubahan stok?`}
        description="Stok baru langsung dipakai kasir dan katalog reward member."
        confirmLabel="Ya, simpan"
      >
        <dl className="max-h-[260px] divide-y divide-[var(--line)] overflow-y-auto rounded-[14px] bg-[var(--bg)] px-4">
          {changes.map(({ item, stock }) => (
            <DetailRow key={item.rewardId} label={item.name}>
              <span className="tabular-nums">
                {item.outletStock} → {stock}
              </span>
            </DetailRow>
          ))}
        </dl>
      </ConfirmDialog>

      <BulkFailures items={failures} onClose={() => setFailures(null)} />
    </div>
  );
}
