"use client";

import { useState } from "react";
import { Gift, Pencil, Plus, Power, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { setRewardsActiveAction } from "@/app/actions/bulk";
import { deleteReward, getRewardsList } from "@/app/actions/reward";
import { useGmScope } from "@/components/admin/gm-scope";
import { RewardFormModal } from "@/components/reward-form-modal";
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
  NameList,
  Pager,
  RowCheckbox,
  SearchBox,
  SelectAll,
  bulkBtn,
  cardClass,
  toggled,
} from "@/components/ui/data-tools";
import { DataTable, EmptyState, PageHeader, StatusPill } from "@/components/ui/kopi-ui";
import {
  ConfirmDialog,
  Overlay,
  btnPrimary,
  btnSecondary,
  useLast,
} from "@/components/ui/overlay";
import { ListSkeleton, TableSkeleton } from "@/components/ui/skeleton";
import { useServerData } from "@/components/ui/use-server-data";
import {
  BUNDLE_SLOT_LABELS,
  REWARD_POINT_TIERS,
  formatMerchTypeLabel,
} from "@/lib/reward-tiers";

const loadRewards = (brandId: string) => getRewardsList(false, brandId);
type Reward = Awaited<ReturnType<typeof loadRewards>>[number];

const TYPE_OPTIONS = [
  { value: "DRINK", label: "Minuman" },
  { value: "FOOD", label: "Makanan" },
  { value: "SNACK", label: "Snack" },
  { value: "MERCH", label: "Merchandise" },
  { value: "BUNDLE", label: "Paket 1000" },
] as const;
type RewardType = (typeof TYPE_OPTIONS)[number]["value"];
const TIER_OPTIONS = REWARD_POINT_TIERS.map((tier) => ({
  value: String(tier),
  label: `${tier.toLocaleString("id-ID")} poin`,
}));
const STATUS_OPTIONS = [
  { value: "ACTIVE", label: "Aktif" },
  { value: "INACTIVE", label: "Nonaktif" },
] as const;

interface RewardFilter {
  types: RewardType[];
  tiers: string[];
  statuses: Array<(typeof STATUS_OPTIONS)[number]["value"]>;
}
const NO_FILTER: RewardFilter = { types: [], tiers: [], statuses: [] };

const typeOf = (r: Reward): RewardType | null =>
  r.kind === "BUNDLE" ? "BUNDLE" : r.kind === "MERCH" ? "MERCH" : r.category;

function typeLabel(r: Reward) {
  const type = typeOf(r);
  if (type === "BUNDLE") return "Paket 1000";
  const merch = type === "MERCH" && formatMerchTypeLabel(r.merchType);
  return merch ? `Merchandise, ${merch}` : type ? BUNDLE_SLOT_LABELS[type] : "Lainnya";
}

const stockLabel = (r: Reward) =>
  r.stock === null ? "Tanpa batas" : r.stock > 0 ? r.stock.toLocaleString("id-ID") : "Habis";

/** Kosong berarti semua. */
function matches(r: Reward, f: RewardFilter) {
  const type = typeOf(r);
  return (
    (f.types.length === 0 || (type !== null && f.types.includes(type))) &&
    (f.tiers.length === 0 || f.tiers.includes(String(r.pointsCost))) &&
    (f.statuses.length === 0 || f.statuses.includes(r.isActive ? "ACTIVE" : "INACTIVE"))
  );
}

const labelOf = (options: ReadonlyArray<{ value: string; label: string }>, value: string) =>
  options.find((o) => o.value === value)?.label ?? value;

export default function AdminRewardPage() {
  const gm = useGmScope();
  const showBrand = !gm?.brandId;
  const list = useServerData(loadRewards, gm?.brandId ?? "ALL", "Gagal memuat katalog reward");
  const all = list.data ?? [];

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState(NO_FILTER);
  // Pilihan di panel baru berlaku setelah tombol "Tampilkan" ditekan
  const [draftFilter, setDraftFilter] = useState(NO_FILTER);
  const [filterOpen, setFilterOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [detail, setDetail] = useState<Reward | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [form, setForm] = useState<{ reward: Reward | null } | null>(null);
  const [toggle, setToggle] = useState<{ rewards: Reward[]; isActive: boolean } | null>(null);
  const [toggleOpen, setToggleOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Reward | null>(null);
  const lastDelete = useLast(deleteTarget);
  const [saving, setSaving] = useState(false);
  const [failures, setFailures] = useState<
    Array<{ id: string; name: string; error: string }> | null
  >(null);

  const query = search.trim().toLowerCase();
  const found = all.filter((r) =>
    `${r.name} ${r.description ?? ""} ${typeLabel(r)}`.toLowerCase().includes(query)
  );
  const visible = found.filter((r) => matches(r, filter));
  const currentPage = Math.min(page, Math.max(1, Math.ceil(visible.length / pageSize)));
  const rewards = visible.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const chosen = rewards.filter((r) => selected.has(r.id));
  const chips = [
    ...filter.types.map((x) => ({
      label: labelOf(TYPE_OPTIONS, x),
      next: { ...filter, types: filter.types.filter((y) => y !== x) },
    })),
    ...filter.tiers.map((x) => ({
      label: labelOf(TIER_OPTIONS, x),
      next: { ...filter, tiers: filter.tiers.filter((y) => y !== x) },
    })),
    ...filter.statuses.map((x) => ({
      label: labelOf(STATUS_OPTIONS, x),
      next: { ...filter, statuses: filter.statuses.filter((y) => y !== x) },
    })),
  ];

  function resetView() {
    setPage(1);
    setSelected(new Set());
  }
  function applyFilter(next: RewardFilter) {
    setFilter(next);
    resetView();
  }
  function openDetail(r: Reward) {
    setDetail(r);
    setDetailOpen(true);
  }
  function askToggle(targets: Reward[], isActive: boolean) {
    setToggle({ rewards: targets, isActive });
    setDetailOpen(false);
    setToggleOpen(true);
  }

  async function handleToggle() {
    if (!toggle) return;
    setSaving(true);
    try {
      const res = await setRewardsActiveAction(
        toggle.rewards.map((r) => r.id),
        toggle.isActive
      );
      const verb = toggle.isActive ? "diaktifkan" : "dinonaktifkan";
      if (res.done > 0) {
        toast.success(
          toggle.rewards.length === 1
            ? `${toggle.rewards[0].name} ${verb}.`
            : `${res.done} reward ${verb}.`
        );
      }
      if (res.failed.length > 0) {
        setFailures(
          res.failed.map((f) => ({
            ...f,
            name: toggle.rewards.find((r) => r.id === f.id)?.name ?? "Reward",
          }))
        );
      }
      setToggleOpen(false);
      setSelected(new Set());
      list.reload();
    } catch {
      toast.error("Gagal mengubah status reward");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await deleteReward(deleteTarget.id);
      toast.success(`${deleteTarget.name} dihapus.`);
      setDeleteTarget(null);
      list.reload();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Gagal menghapus reward");
    } finally {
      setSaving(false);
    }
  }

  const checkbox = (r: Reward) => (
    <RowCheckbox
      label={`Pilih ${r.name}`}
      checked={selected.has(r.id)}
      onChange={(on) => setSelected(toggled(selected, r.id, on))}
    />
  );
  const status = (r: Reward) => (
    <StatusPill variant={r.isActive ? "success" : "neutral"}>
      {r.isActive ? "Aktif" : "Nonaktif"}
    </StatusPill>
  );
  const empty = (
    <EmptyState
      icon={<Gift size={24} />}
      title={all.length > 0 ? "Tidak ada reward yang cocok" : "Belum ada reward"}
      description={
        all.length > 0
          ? "Ubah pencarian atau filternya."
          : "Klik “Tambah reward” untuk membuat yang pertama."
      }
    />
  );

  return (
    <div>
      <PageHeader
        title="Katalog reward"
        subtitle="Yang bisa ditukar member dengan poin"
        actions={
          <button
            type="button"
            className={`${btnPrimary} max-sm:w-full`}
            onClick={() => setForm({ reward: null })}
          >
            <Plus size={17} />
            Tambah reward
          </button>
        }
      />

      <div className={cardClass}>
        <div className="flex items-center gap-2">
          <SearchBox
            value={search}
            onChange={(next) => {
              setSearch(next);
              resetView();
            }}
            label="Cari reward"
            placeholder="Cari reward"
          />
          <FilterButton
            count={chips.length}
            onClick={() => {
              setDraftFilter(filter);
              setFilterOpen(true);
            }}
          />
          <button
            type="button"
            onClick={() => {
              setSelected(new Set());
              list.reload();
            }}
            disabled={list.loading}
            aria-label="Segarkan"
            title="Segarkan"
            className={`${btnSecondary} px-3! max-sm:hidden sm:ml-auto`}
          >
            <RefreshCw size={16} />
          </button>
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

        <div className="mt-2 sm:mt-4">
          {list.loading ? (
            <>
              <div className="sm:hidden">
                <ListSkeleton rows={6} />
              </div>
              <div className="hidden sm:block">
                <TableSkeleton columns={7} rows={rewards.length || 8} />
              </div>
            </>
          ) : (
            <div className="animate-in fade-in duration-200 motion-reduce:animate-none">
              <div className="sm:hidden">
                {rewards.length === 0 ? (
                  empty
                ) : (
                  <ul className="divide-y divide-[var(--line)]">
                    {rewards.map((r) => (
                      <li
                        key={r.id}
                        className="relative flex items-center gap-3 py-3 active:bg-[var(--in)] has-focus-visible:outline-2 has-focus-visible:outline-[var(--brand)]"
                      >
                        {checkbox(r)}
                        <div className="min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() => openDetail(r)}
                            className="block w-full truncate text-left text-[14px] font-bold leading-snug cursor-pointer outline-none after:absolute after:inset-0 after:content-['']"
                          >
                            {r.name}
                          </button>
                          <span className="block truncate text-[12.5px] text-[var(--mut)]">
                            {r.pointsCost.toLocaleString("id-ID")} poin · {typeLabel(r)}
                          </span>
                        </div>
                        {status(r)}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="hidden sm:block">
                <DataTable
                  isEmpty={rewards.length === 0}
                  empty={empty}
                  columns={[
                    <SelectAll
                      key="all"
                      ids={rewards.map((r) => r.id)}
                      selected={selected}
                      onChange={setSelected}
                    />,
                    "Reward",
                    "Jenis",
                    "Poin",
                    "Stok",
                    "Ditukar",
                    "Status",
                  ]}
                >
                  {rewards.map((r) => (
                    <tr
                      key={r.id}
                      onClick={() => openDetail(r)}
                      className={`cursor-pointer transition-colors ${
                        selected.has(r.id) ? "bg-[var(--mint)]/60" : "hover:bg-[var(--bg)]/60"
                      }`}
                    >
                      <td className="w-px px-3.5 py-3">{checkbox(r)}</td>
                      <td className="px-3.5 py-3">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openDetail(r);
                          }}
                          aria-label={`Lihat detail ${r.name}`}
                          className="rounded text-left font-bold cursor-pointer hover:underline"
                        >
                          {r.name}
                        </button>
                        {showBrand && (
                          <span className="block text-[12.5px] text-[var(--mut)]">
                            {r.brand.name}
                          </span>
                        )}
                      </td>
                      <td className="px-3.5 py-3 text-[13px]">{typeLabel(r)}</td>
                      <td className="whitespace-nowrap px-3.5 py-3 font-semibold tabular-nums">
                        {r.pointsCost.toLocaleString("id-ID")}
                      </td>
                      <td
                        className={`whitespace-nowrap px-3.5 py-3 text-[13px] tabular-nums ${
                          r.stock === 0 && r.kind !== "MERCH" ? "font-semibold text-[var(--bad)]" : ""
                        }`}
                      >
                        {/* Stok merchandise diatur tiap outlet di menu Stok merch */}
                        {r.kind === "MERCH" ? "Per outlet" : stockLabel(r)}
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-3 text-[13px] tabular-nums">
                        {r.redemptionCount.toLocaleString("id-ID")}×
                      </td>
                      <td className="px-3.5 py-3">{status(r)}</td>
                    </tr>
                  ))}
                </DataTable>
              </div>
            </div>
          )}
          <Pager
            page={currentPage}
            pageSize={pageSize}
            totalCount={visible.length}
            loading={list.loading}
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

      <FilterOverlay
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        onReset={() => setDraftFilter(NO_FILTER)}
        onApply={() => {
          applyFilter(draftFilter);
          setFilterOpen(false);
        }}
        total={found.filter((r) => matches(r, draftFilter)).length}
      >
        <div className="-mt-6">
          <CheckGroup
            legend="Jenis"
            options={TYPE_OPTIONS}
            value={draftFilter.types}
            onChange={(types) => setDraftFilter({ ...draftFilter, types })}
          />
          <CheckGroup
            legend="Paket poin"
            options={TIER_OPTIONS}
            value={draftFilter.tiers}
            onChange={(tiers) => setDraftFilter({ ...draftFilter, tiers })}
          />
          <CheckGroup
            legend="Status"
            options={STATUS_OPTIONS}
            value={draftFilter.statuses}
            onChange={(statuses) => setDraftFilter({ ...draftFilter, statuses })}
          />
        </div>
      </FilterOverlay>

      {chosen.length > 0 && (
        <BulkBar label={`${chosen.length} dipilih`} onClear={() => setSelected(new Set())}>
          {chosen.some((r) => !r.isActive) && (
            <button
              type="button"
              className={bulkBtn}
              onClick={() => askToggle(chosen.filter((r) => !r.isActive), true)}
            >
              Aktifkan
            </button>
          )}
          {chosen.some((r) => r.isActive) && (
            <button
              type="button"
              className={bulkBtn}
              onClick={() => askToggle(chosen.filter((r) => r.isActive), false)}
            >
              Nonaktifkan
            </button>
          )}
        </BulkBar>
      )}

      <Overlay
        side
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title="Detail reward"
        footer={
          detail && (
            <>
              <button
                type="button"
                className={btnSecondary}
                onClick={() => askToggle([detail], !detail.isActive)}
              >
                <Power size={16} />
                {detail.isActive ? "Nonaktifkan" : "Aktifkan"}
              </button>
              <button
                type="button"
                className={`${btnPrimary} flex-1`}
                onClick={() => {
                  setDetailOpen(false);
                  setForm({ reward: detail });
                }}
              >
                <Pencil size={16} />
                Ubah
              </button>
            </>
          )
        }
      >
        {detail && (
          <>
            <h3 className="text-[17px] font-bold leading-snug tracking-[-0.02em]">{detail.name}</h3>
            {detail.description && (
              <p className="mt-1 text-[13.5px] text-[var(--mut)]">{detail.description}</p>
            )}
            <dl className="mt-3 divide-y divide-[var(--line)]">
              <DetailRow label="Brand">{detail.brand.name}</DetailRow>
              <DetailRow label="Jenis">{typeLabel(detail)}</DetailRow>
              <DetailRow label="Harga">
                {detail.pointsCost.toLocaleString("id-ID")} poin
              </DetailRow>
              <DetailRow label={detail.kind === "MERCH" ? "Stok awal per outlet" : "Stok"}>
                {stockLabel(detail)}
              </DetailRow>
              <DetailRow label="Sudah ditukar">
                {detail.redemptionCount.toLocaleString("id-ID")} kali
              </DetailRow>
              {detail.kind === "SINGLE" && (
                <DetailRow label="Cara menukar">
                  {!detail.isRedeemableAlone
                    ? "Hanya sebagai isi Paket 1000"
                    : detail.isBundleOption
                      ? "Satuan atau isi Paket 1000"
                      : "Satuan"}
                </DetailRow>
              )}
              <DetailRow label="Status">{detail.isActive ? "Aktif" : "Nonaktif"}</DetailRow>
            </dl>
            <div className="mt-4 border-t border-[var(--line)] pt-4">
              {detail.redemptionCount === 0 ? (
                <button
                  type="button"
                  className={`${btnSecondary} w-full text-[var(--bad)]!`}
                  onClick={() => {
                    setDetailOpen(false);
                    setDeleteTarget(detail);
                  }}
                >
                  <Trash2 size={16} />
                  Hapus reward
                </button>
              ) : (
                <p className="text-[13px] text-[var(--mut)]">
                  Sudah pernah ditukar, jadi tidak bisa dihapus. Nonaktifkan kalau tidak dipakai.
                </p>
              )}
            </div>
          </>
        )}
      </Overlay>

      <ConfirmDialog
        open={toggleOpen}
        onClose={() => setToggleOpen(false)}
        onConfirm={handleToggle}
        busy={saving}
        danger={toggle?.isActive === false}
        title={
          toggle
            ? `${toggle.isActive ? "Aktifkan" : "Nonaktifkan"} ${
                toggle.rewards.length === 1
                  ? toggle.rewards[0].name
                  : `${toggle.rewards.length} reward`
              }?`
            : ""
        }
        description={
          toggle?.isActive
            ? "Reward langsung bisa ditukar member."
            : "Reward tidak bisa ditukar sampai diaktifkan lagi. Riwayat penukarannya tetap tersimpan."
        }
        confirmLabel={toggle?.isActive ? "Ya, aktifkan" : "Ya, nonaktifkan"}
      >
        {toggle && toggle.rewards.length > 1 && (
          <NameList names={toggle.rewards.map((r) => r.name)} />
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        busy={saving}
        danger
        title={`Hapus ${lastDelete?.name}?`}
        description="Reward hilang dari katalog dan tidak bisa dikembalikan."
        confirmLabel="Ya, hapus permanen"
      />

      <BulkFailures items={failures} onClose={() => setFailures(null)} />

      {form && (
        <RewardFormModal
          brandId={gm?.brandId}
          brands={gm?.brands ?? []}
          initialData={form.reward}
          onClose={() => setForm(null)}
          onSuccess={list.reload}
        />
      )}
    </div>
  );
}
