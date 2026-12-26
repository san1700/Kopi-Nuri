"use client";

import { useState } from "react";
import { KeyRound, Loader2, Power, RefreshCw, UserCog, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { setCashiersActiveAction } from "@/app/actions/bulk";
import {
  createCashier,
  getOutletCashiers,
  resetCashierPassword,
} from "@/app/actions/pengaturan";
import {
  BulkBar,
  BulkFailures,
  DetailRow,
  NameList,
  RowCheckbox,
  SelectAll,
  bulkBtn,
  cardClass,
  inputClass,
  toggled,
} from "@/components/ui/data-tools";
import { DataTable, EmptyState, FormField, PageHeader, StatusPill } from "@/components/ui/kopi-ui";
import { ConfirmDialog, Overlay, btnPrimary, btnSecondary } from "@/components/ui/overlay";
import { ListSkeleton, TableSkeleton } from "@/components/ui/skeleton";
import { useServerData } from "@/components/ui/use-server-data";
import { formatTanggal } from "@/lib/format";

type Cashier = Awaited<ReturnType<typeof getOutletCashiers>>["users"][number];

const loadCashiers = () => getOutletCashiers();

export default function AdminStafPage() {
  const list = useServerData(loadCashiers, null, "Gagal memuat daftar kasir");
  const users = list.data?.users ?? [];
  const { loading, reload } = list;

  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [detail, setDetail] = useState<Cashier | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [form, setForm] = useState<"add" | "reset" | null>(null);
  const [toggle, setToggle] = useState<{ users: Cashier[]; isActive: boolean } | null>(null);
  const [toggleOpen, setToggleOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failures, setFailures] = useState<
    Array<{ id: string; name: string; error: string }> | null
  >(null);
  const chosen = users.filter((u) => selected.has(u.id));

  function openDetail(u: Cashier) {
    setDetail(u);
    setDetailOpen(true);
  }
  function askToggle(targets: Cashier[], isActive: boolean) {
    setToggle({ users: targets, isActive });
    setDetailOpen(false);
    setToggleOpen(true);
  }

  async function submitForm(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const adding = form === "add";
    if (adding) data.set("role", "CASHIER");
    else if (detail) data.set("userId", detail.id);

    setSaving(true);
    try {
      const res = await (adding ? createCashier(data) : resetCashierPassword(data));
      if (!res.success) {
        toast.error(res.error || "Gagal menyimpan");
        return;
      }
      toast.success(
        adding ? `Akun kasir ${data.get("name")} dibuat.` : `Password ${detail?.name} diganti.`
      );
      setForm(null);
      if (adding) reload();
    } catch {
      toast.error(adding ? "Gagal membuat akun kasir" : "Gagal mengganti password");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggle() {
    if (!toggle) return;
    setSaving(true);
    try {
      const res = await setCashiersActiveAction(
        toggle.users.map((u) => u.id),
        toggle.isActive
      );
      const verb = toggle.isActive ? "diaktifkan" : "dinonaktifkan";
      if (res.done > 0) {
        toast.success(
          toggle.users.length === 1
            ? `${toggle.users[0].name} ${verb}.`
            : `${res.done} akun kasir ${verb}.`
        );
      }
      if (res.failed.length > 0) {
        setFailures(
          res.failed.map((f) => ({
            ...f,
            name: toggle.users.find((u) => u.id === f.id)?.name ?? "Kasir",
          }))
        );
      }
      setToggleOpen(false);
      setSelected(new Set());
      reload();
    } catch {
      toast.error("Gagal mengubah status kasir");
    } finally {
      setSaving(false);
    }
  }

  const empty = (
    <EmptyState
      icon={<UserCog size={24} />}
      title="Belum ada akun kasir"
      description="Klik “Tambah kasir” untuk membuat yang pertama."
    />
  );

  return (
    <div>
      <PageHeader
        title="Akun kasir"
        subtitle="Kelola akses kasir outlet"
        actions={
          <button type="button" className={`${btnPrimary} max-sm:w-full`} onClick={() => setForm("add")}>
            <UserPlus size={17} />
            Tambah kasir
          </button>
        }
      />

      <div className={cardClass}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[16.5px] font-bold tracking-[-0.02em]">
            {loading && !list.data ? "Daftar kasir" : `${users.length} akun kasir`}
          </h2>
          <button
            type="button"
            onClick={() => {
              setSelected(new Set());
              reload();
            }}
            disabled={loading}
            aria-label="Segarkan"
            title="Segarkan"
            className={`${btnSecondary} px-3!`}
          >
            <RefreshCw size={16} />
          </button>
        </div>

        <div className="mt-2 sm:mt-4">
          {loading ? (
            <>
              <div className="sm:hidden">
                <ListSkeleton rows={4} />
              </div>
              <div className="hidden sm:block">
                <TableSkeleton columns={5} rows={users.length || 4} />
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
                          label={`Pilih ${u.name}`}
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
                          <span className="block truncate font-mono text-[12px] text-[var(--mut)]">
                            {u.username}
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
                      ids={users.map((u) => u.id)}
                      selected={selected}
                      onChange={setSelected}
                    />,
                    "Nama",
                    "Username",
                    "Dibuat",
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
                          label={`Pilih ${u.name}`}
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
                      <td className="whitespace-nowrap px-3.5 py-3 text-[13px] text-[var(--mut)]">
                        {formatTanggal(u.createdAt)}
                      </td>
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
        </div>
      </div>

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
        title="Detail akun kasir"
        footer={
          detail && (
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
            <DetailRow label="Outlet">{detail.branch?.name ?? "—"}</DetailRow>
            <DetailRow label="Dibuat">{formatTanggal(detail.createdAt)}</DetailRow>
          </dl>
        )}
      </Overlay>

      <Overlay
        open={form !== null}
        onClose={() => setForm(null)}
        busy={saving}
        title={form === "reset" ? `Ganti password ${detail?.name}` : "Tambah kasir"}
        description={
          form === "reset"
            ? "Kasir yang sedang masuk akan keluar dan perlu memakai password baru."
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
                  : `${toggle.users.length} akun kasir`
              }?`
            : ""
        }
        description={
          toggle?.isActive
            ? "Kasir bisa masuk dan melayani member lagi."
            : "Kasir langsung keluar dan tidak bisa masuk sampai diaktifkan lagi. Riwayat transaksinya tetap tersimpan."
        }
        confirmLabel={toggle?.isActive ? "Ya, aktifkan" : "Ya, nonaktifkan"}
      >
        {toggle && toggle.users.length > 1 && <NameList names={toggle.users.map((u) => u.name)} />}
      </ConfirmDialog>

      <BulkFailures items={failures} onClose={() => setFailures(null)} />
    </div>
  );
}
