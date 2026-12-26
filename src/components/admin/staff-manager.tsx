"use client";

import { useState } from "react";
import { KeyRound, Loader2, Power, RefreshCw, Trash2, UserCog, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { setStaffActiveAction } from "@/app/actions/bulk";
import {
  createCashier,
  deleteUnusedStaffAction,
  getStaffList,
  resetCashierPassword,
} from "@/app/actions/pengaturan";
import { useGmScope } from "@/components/admin/gm-scope";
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
  inputClass,
  toggled,
} from "@/components/ui/data-tools";
import { DataTable, EmptyState, FormField, PageHeader, StatusPill } from "@/components/ui/kopi-ui";
import {
  ConfirmDialog,
  Overlay,
  btnPrimary,
  btnSecondary,
  useLast,
} from "@/components/ui/overlay";
import { ListSkeleton, TableSkeleton } from "@/components/ui/skeleton";
import { useServerData } from "@/components/ui/use-server-data";
import { formatTanggal } from "@/lib/format";

type Staff = Awaited<ReturnType<typeof getStaffList>>[number];

const ROLE_LABEL = { GM: "General Manager", SM: "Store Manager", CASHIER: "Kasir" } as const;
const ROLE_OPTIONS = (["SM", "CASHIER", "GM"] as const).map((value) => ({
  value,
  label: ROLE_LABEL[value],
}));
const STATUS_OPTIONS = [
  { value: "ACTIVE", label: "Aktif" },
  { value: "INACTIVE", label: "Nonaktif" },
] as const;

interface StaffFilter {
  roles: Array<Staff["role"]>;
  statuses: Array<(typeof STATUS_OPTIONS)[number]["value"]>;
}
const NO_FILTER: StaffFilter = { roles: [], statuses: [] };

/** Kosong berarti semua. */
const matches = (u: Staff, f: StaffFilter) =>
  (f.roles.length === 0 || f.roles.includes(u.role)) &&
  (f.statuses.length === 0 || f.statuses.includes(u.isActive ? "ACTIVE" : "INACTIVE"));

/** Akun kasir outlet untuk SM, atau semua akun staf untuk GM. */
export function StaffManager() {
  const gm = useGmScope();
  const noun = gm ? "akun staf" : "akun kasir";
  const list = useServerData(
    getStaffList,
    { brandId: gm?.brandId, branchId: gm?.branchId },
    `Gagal memuat ${noun}`
  );
  const all = list.data ?? [];

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState(NO_FILTER);
  // Pilihan di panel baru berlaku setelah tombol "Tampilkan" ditekan
  const [draftFilter, setDraftFilter] = useState(NO_FILTER);
  const [filterOpen, setFilterOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const query = search.trim().toLowerCase();
  const found = all.filter((u) =>
    `${u.name} ${u.username} ${u.branch?.name ?? ""}`.toLowerCase().includes(query)
  );
  const visible = found.filter((u) => matches(u, filter));
  const currentPage = Math.min(page, Math.max(1, Math.ceil(visible.length / pageSize)));
  // SM hanya punya beberapa kasir, jadi semuanya tampil tanpa halaman
  const users = gm ? visible.slice((currentPage - 1) * pageSize, currentPage * pageSize) : all;
  const chips = [
    ...filter.roles.map((x) => ({
      label: ROLE_LABEL[x] as string,
      next: { ...filter, roles: filter.roles.filter((y) => y !== x) },
    })),
    ...filter.statuses.map((x) => ({
      label: (x === "ACTIVE" ? "Aktif" : "Nonaktif") as string,
      next: { ...filter, statuses: filter.statuses.filter((y) => y !== x) },
    })),
  ];
  const { loading, reload } = list;

  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [detail, setDetail] = useState<Staff | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [form, setForm] = useState<"add" | "reset" | null>(null);
  const [toggle, setToggle] = useState<{ users: Staff[]; isActive: boolean } | null>(null);
  const [toggleOpen, setToggleOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failures, setFailures] = useState<
    Array<{ id: string; name: string; error: string }> | null
  >(null);
  const [deleteTarget, setDeleteTarget] = useState<Staff | null>(null);
  const lastDelete = useLast(deleteTarget);
  const chosen = users.filter((u) => selected.has(u.id));
  const canManage = (u: Staff) => u.role !== "GM";

  function applyFilter(next: StaffFilter) {
    setFilter(next);
    setPage(1);
    setSelected(new Set());
  }

  function openDetail(u: Staff) {
    setDetail(u);
    setDetailOpen(true);
  }
  function askToggle(targets: Staff[], isActive: boolean) {
    setToggle({ users: targets, isActive });
    setDetailOpen(false);
    setToggleOpen(true);
  }

  async function submitForm(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const adding = form === "add";
    if (adding && !gm) data.set("role", "CASHIER");
    else if (detail) data.set("userId", detail.id);

    setSaving(true);
    try {
      const res = await (adding ? createCashier(data) : resetCashierPassword(data));
      if (!res.success) {
        toast.error(res.error || "Gagal menyimpan");
        return;
      }
      toast.success(
        adding ? `Akun ${data.get("name")} dibuat.` : `Password ${detail?.name} diganti.`
      );
      setForm(null);
      if (adding) reload();
    } catch {
      toast.error(adding ? "Gagal membuat akun" : "Gagal mengganti password");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggle() {
    if (!toggle) return;
    setSaving(true);
    try {
      const res = await setStaffActiveAction(
        toggle.users.map((u) => u.id),
        toggle.isActive
      );
      const verb = toggle.isActive ? "diaktifkan" : "dinonaktifkan";
      if (res.done > 0) {
        toast.success(
          toggle.users.length === 1
            ? `${toggle.users[0].name} ${verb}.`
            : `${res.done} ${noun} ${verb}.`
        );
      }
      if (res.failed.length > 0) {
        setFailures(
          res.failed.map((f) => ({
            ...f,
            name: toggle.users.find((u) => u.id === f.id)?.name ?? "Staf",
          }))
        );
      }
      setToggleOpen(false);
      setSelected(new Set());
      reload();
    } catch {
      toast.error("Gagal mengubah status akun");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      const res = await deleteUnusedStaffAction(deleteTarget.id);
      if (!res.success) {
        toast.error(res.error || "Gagal menghapus akun");
        return;
      }
      toast.success(`Akun ${deleteTarget.name} dihapus.`);
      setDeleteTarget(null);
      reload();
    } catch {
      toast.error("Gagal menghapus akun");
    } finally {
      setSaving(false);
    }
  }

  const empty = (
    <EmptyState
      icon={<UserCog size={24} />}
      title={all.length > 0 ? "Tidak ada akun yang cocok" : `Belum ada ${noun}`}
      description={
        all.length > 0
          ? "Ubah pencarian atau filternya."
          : `Klik “Tambah ${gm ? "staf" : "kasir"}” untuk membuat yang pertama.`
      }
    />
  );

  return (
    <div>
      <PageHeader
        title={gm ? "Pengaturan" : "Akun kasir"}
        subtitle={gm ? undefined : "Kelola akses kasir outlet"}
        actions={
          <button type="button" className={`${btnPrimary} max-sm:w-full`} onClick={() => setForm("add")}>
            <UserPlus size={17} />
            Tambah {gm ? "staf" : "kasir"}
          </button>
        }
      />

      <div className={cardClass}>
        <div className={`flex items-center gap-2 ${gm ? "" : "justify-between"}`}>
          {gm ? (
            <>
              <SearchBox
                value={search}
                onChange={(next) => {
                  setSearch(next);
                  setPage(1);
                  setSelected(new Set());
                }}
                label="Cari akun staf"
                placeholder="Cari nama / username / outlet"
              />
              <FilterButton
                count={chips.length}
                onClick={() => {
                  setDraftFilter(filter);
                  setFilterOpen(true);
                }}
              />
            </>
          ) : (
            <h2 className="text-[16.5px] font-bold tracking-[-0.02em]">
              {loading && !list.data ? "Daftar kasir" : `${users.length} akun kasir`}
            </h2>
          )}
          <button
            type="button"
            onClick={() => {
              setSelected(new Set());
              reload();
            }}
            disabled={loading}
            aria-label="Segarkan"
            title="Segarkan"
            className={`${btnSecondary} px-3! ${gm ? "max-sm:hidden sm:ml-auto" : ""}`}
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
          {loading ? (
            <>
              <div className="sm:hidden">
                <ListSkeleton rows={4} />
              </div>
              <div className="hidden sm:block">
                <TableSkeleton columns={gm ? 6 : 5} rows={users.length || 4} />
              </div>
            </>
          ) : (
            <div className="animate-in fade-in duration-200 motion-reduce:animate-none">
              <div className="sm:hidden">
                {users.length === 0 ? (
                  empty
                ) : (
                  <ul className="divide-y divide-[var(--line)]">
                    {users.map((u) => (
                      <li
                        key={u.id}
                        className="relative flex items-center gap-3 py-3 active:bg-[var(--in)] has-focus-visible:outline-2 has-focus-visible:outline-[var(--brand)]"
                      >
                        <RowCheckbox
                          label={canManage(u) ? `Pilih ${u.name}` : `${u.name}, akun GM`}
                          disabled={!canManage(u)}
                          checked={selected.has(u.id)}
                          onChange={(on) => setSelected(toggled(selected, u.id, on))}
                        />
                        <div className="min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() => openDetail(u)}
                            className="block w-full truncate text-left text-[14px] font-bold leading-snug cursor-pointer outline-none after:absolute after:inset-0 after:content-['']"
                          >
                            {u.name}
                          </button>
                          <span className="block truncate text-[12px] text-[var(--mut)]">
                            {gm ? (
                              `${ROLE_LABEL[u.role]} · ${u.branch?.name ?? "Semua outlet"}`
                            ) : (
                              <span className="font-mono">{u.username}</span>
                            )}
                          </span>
                        </div>
                        <StatusPill variant={u.isActive ? "success" : "neutral"}>
                          {u.isActive ? "Aktif" : "Nonaktif"}
                        </StatusPill>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="hidden sm:block">
                <DataTable
                  isEmpty={users.length === 0}
                  empty={empty}
                  columns={[
                    <SelectAll
                      key="all"
                      ids={users.filter(canManage).map((u) => u.id)}
                      selected={selected}
                      onChange={setSelected}
                    />,
                    "Nama",
                    "Username",
                    ...(gm ? ["Peran", "Outlet"] : ["Dibuat"]),
                    "Status",
                  ]}
                >
                  {users.map((u) => (
                    <tr
                      key={u.id}
                      onClick={() => openDetail(u)}
                      className={`cursor-pointer transition-colors ${
                        selected.has(u.id) ? "bg-[var(--mint)]/60" : "hover:bg-[var(--bg)]/60"
                      }`}
                    >
                      <td className="w-10 px-3.5 py-3" onClick={(e) => e.stopPropagation()}>
                        <RowCheckbox
                          label={canManage(u) ? `Pilih ${u.name}` : `${u.name}, akun GM`}
                          disabled={!canManage(u)}
                          checked={selected.has(u.id)}
                          onChange={(on) => setSelected(toggled(selected, u.id, on))}
                        />
                      </td>
                      <td className="px-3.5 py-3">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openDetail(u);
                          }}
                          aria-label={`Lihat detail ${u.name}`}
                          className="rounded text-left font-bold cursor-pointer hover:underline"
                        >
                          {u.name}
                        </button>
                      </td>
                      <td className="px-3.5 py-3 font-mono text-[13px] text-[var(--mut)]">
                        {u.username}
                      </td>
                      {gm ? (
                        <>
                          <td className="whitespace-nowrap px-3.5 py-3 text-[13px]">
                            {ROLE_LABEL[u.role]}
                          </td>
                          <td className="px-3.5 py-3 text-[13px]">
                            {u.branch?.name ?? "Semua outlet"}
                          </td>
                        </>
                      ) : (
                        <td className="whitespace-nowrap px-3.5 py-3 text-[13px] text-[var(--mut)]">
                          {formatTanggal(u.createdAt)}
                        </td>
                      )}
                      <td className="px-3.5 py-3">
                        <StatusPill variant={u.isActive ? "success" : "neutral"}>
                          {u.isActive ? "Aktif" : "Nonaktif"}
                        </StatusPill>
                      </td>
                    </tr>
                  ))}
                </DataTable>
              </div>
            </div>
          )}
          {gm && (
            <Pager
              page={currentPage}
              pageSize={pageSize}
              totalCount={visible.length}
              loading={loading}
              onPage={(next) => {
                setPage(next);
                setSelected(new Set());
              }}
              onPageSize={(size) => {
                setPageSize(size);
                setPage(1);
                setSelected(new Set());
              }}
            />
          )}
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
        total={found.filter((u) => matches(u, draftFilter)).length}
      >
        <div className="-mt-6">
          <CheckGroup
            legend="Peran"
            options={ROLE_OPTIONS}
            value={draftFilter.roles}
            onChange={(roles) => setDraftFilter({ ...draftFilter, roles })}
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
          {chosen.some((u) => !u.isActive) && (
            <button
              type="button"
              className={bulkBtn}
              onClick={() => askToggle(chosen.filter((u) => !u.isActive), true)}
            >
              Aktifkan
            </button>
          )}
          {chosen.some((u) => u.isActive) && (
            <button
              type="button"
              className={bulkBtn}
              onClick={() => askToggle(chosen.filter((u) => u.isActive), false)}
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
        title={`Detail ${noun}`}
        footer={
          detail &&
          canManage(detail) && (
            <>
              <button
                type="button"
                className={`${btnSecondary} flex-1 ${
                  detail.isActive ? "text-[var(--bad)]!" : "text-[var(--brand)]!"
                }`}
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
                  setForm("reset");
                }}
              >
                <KeyRound size={16} />
                Ganti password
              </button>
            </>
          )
        }
      >
        {detail && (
          <dl className="divide-y divide-[var(--line)]">
            <DetailRow label="Nama">{detail.name}</DetailRow>
            <DetailRow label="Username">
              <span className="font-mono">{detail.username}</span>
            </DetailRow>
            <DetailRow label="Status">{detail.isActive ? "Aktif" : "Nonaktif"}</DetailRow>
            {gm && <DetailRow label="Peran">{ROLE_LABEL[detail.role]}</DetailRow>}
            {gm && <DetailRow label="Brand">{detail.brand?.name ?? "Semua brand"}</DetailRow>}
            <DetailRow label="Outlet">{detail.branch?.name ?? "Semua outlet"}</DetailRow>
            <DetailRow label="Dibuat">{formatTanggal(detail.createdAt)}</DetailRow>
          </dl>
        )}
        {detail && !canManage(detail) && (
          <p className="mt-3 text-[13px] text-[var(--mut)]">
            Akun GM lain hanya bisa diubah tim teknis. Akun kamu sendiri ada di tab Akun saya.
          </p>
        )}
        {gm && detail && canManage(detail) && !detail.isActive && (
          <div className="mt-4 border-t border-[var(--line)] pt-4">
            {detail.canDelete ? (
              <button
                type="button"
                className={`${btnSecondary} w-full text-[var(--bad)]!`}
                onClick={() => {
                  setDetailOpen(false);
                  setDeleteTarget(detail);
                }}
              >
                <Trash2 size={16} />
                Hapus akun
              </button>
            ) : (
              <p className="text-[13px] text-[var(--mut)]">
                Akun ini punya riwayat, jadi tidak bisa dihapus.
              </p>
            )}
          </div>
        )}
      </Overlay>

      <Overlay
        open={form !== null}
        onClose={() => setForm(null)}
        busy={saving}
        title={form === "reset" ? `Ganti password ${detail?.name}` : `Tambah ${gm ? "staf" : "kasir"}`}
        description={
          form === "reset"
            ? "Kalau sedang masuk, akunnya akan keluar dan perlu memakai password baru."
            : gm
              ? "Store Manager mengelola satu outlet. Kasir hanya membuka halaman kasir."
              : "Akun ini hanya bisa membuka halaman kasir di outlet ini."
        }
        footer={
          <>
            <button
              type="button"
              className={btnSecondary}
              disabled={saving}
              onClick={() => setForm(null)}
            >
              Batal
            </button>
            <button type="submit" form="form-kasir" className={btnPrimary} disabled={saving}>
              {saving && <Loader2 size={16} className="animate-spin" />}
              {form === "reset" ? "Simpan password" : "Buat akun"}
            </button>
          </>
        }
      >
        <form id="form-kasir" onSubmit={submitForm} className="space-y-3.5">
          {form === "reset" ? (
            <FormField label="Password baru" hint="Minimal 6 karakter">
              <input
                name="newPassword"
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                className={inputClass}
              />
            </FormField>
          ) : (
            <>
              {gm && (
                <>
                  <FormField label="Peran">
                    <select name="role" defaultValue="CASHIER" className={inputClass}>
                      <option value="CASHIER">Kasir</option>
                      <option value="SM">Store Manager</option>
                    </select>
                  </FormField>
                  <FormField label="Outlet">
                    <select
                      name="branchId"
                      required
                      defaultValue={gm.branchId ?? ""}
                      className={inputClass}
                    >
                      <option value="" disabled>
                        Pilih outlet
                      </option>
                      {gm.outlets
                        .filter((o) => !gm.brandId || o.brandId === gm.brandId)
                        .map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.name}
                            {o.isActive ? "" : " (nonaktif)"}
                          </option>
                        ))}
                    </select>
                  </FormField>
                </>
              )}
              <FormField label="Nama lengkap">
                <input name="name" required placeholder="Kasir Shift Siang" className={inputClass} />
              </FormField>
              <FormField label="Username">
                <input
                  name="username"
                  required
                  autoComplete="off"
                  autoCapitalize="none"
                  placeholder="kasir_siang"
                  className={inputClass}
                />
              </FormField>
              <FormField label="Password awal" hint="Minimal 6 karakter">
                <input
                  name="password"
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  className={inputClass}
                />
              </FormField>
            </>
          )}
        </form>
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
                toggle.users.length === 1
                  ? toggle.users[0].name
                  : `${toggle.users.length} ${noun}`
              }?`
            : ""
        }
        description={
          toggle?.isActive
            ? gm
              ? "Akun bisa masuk lagi memakai password lamanya."
              : "Kasir bisa masuk dan melayani member lagi."
            : `${gm ? "Akun" : "Kasir"} langsung keluar dan tidak bisa masuk sampai diaktifkan lagi. Riwayat transaksinya tetap tersimpan.`
        }
        confirmLabel={toggle?.isActive ? "Ya, aktifkan" : "Ya, nonaktifkan"}
      >
        {toggle && toggle.users.length > 1 && <NameList names={toggle.users.map((u) => u.name)} />}
      </ConfirmDialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        busy={saving}
        danger
        title={`Hapus akun ${lastDelete?.name}?`}
        description={`Akun ${lastDelete?.username} dihapus permanen dan tidak bisa dikembalikan.`}
        confirmLabel="Ya, hapus permanen"
      />

      <BulkFailures items={failures} onClose={() => setFailures(null)} />
    </div>
  );
}
