"use client";

import { useState, useEffect, useCallback, useTransition } from "react";
import { UserCog, UserPlus, KeyRound, Loader2, X, RefreshCw } from "lucide-react";
import {
  getOutletCashiers,
  createCashier,
  toggleCashierStatus,
  resetCashierPassword,
} from "@/app/actions/pengaturan";
import { toast } from "sonner";
import {
  PageHeader,
  DataTable,
  StatusPill,
  FormField,
} from "@/components/ui/kopi-ui";

interface CashierRow {
  id: string;
  name: string;
  username: string;
  role: string;
  isActive: boolean;
  branchId: string | null;
  createdAt: string | Date;
  branch: { id: string; name: string } | null;
}

export default function AdminStafPage() {
  const [users, setUsers] = useState<CashierRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [isPending, startTransition] = useTransition();

  const [newName, setNewName] = useState("");
  const [newUsername, setNewUsername] = useState("");
  const [newPassword, setNewPassword] = useState("");

  const [resetTarget, setResetTarget] = useState<CashierRow | null>(null);
  const [resetPass, setResetPass] = useState("");

  const loadData = useCallback(() => {
    let mounted = true;
    getOutletCashiers()
      .then((res) => {
        if (!mounted) return;
        setUsers(res.users as CashierRow[]);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!mounted) return;
        toast.error(err instanceof Error ? err.message : "Gagal memuat daftar kasir");
        setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    return loadData();
  }, [loadData]);

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      try {
        const fd = new FormData();
        fd.set("name", newName);
        fd.set("username", newUsername);
        fd.set("password", newPassword);
        fd.set("role", "CASHIER");
        const res = await createCashier(fd);
        if (!res.success) {
          toast.error(res.error || "Gagal menambah akun kasir");
          return;
        }
        toast.success(`Kasir "${newName}" berhasil dibuat`);
        setNewName("");
        setNewUsername("");
        setNewPassword("");
        loadData();
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : "Terjadi kesalahan");
      }
    });
  }

  function handleToggle(u: CashierRow) {
    startTransition(async () => {
      try {
        const res = await toggleCashierStatus(u.id);
        if (!res.success) {
          toast.error(res.error || "Gagal mengubah status kasir");
          return;
        }
        toast.success(
          res.isActive ? `Kasir ${u.name} diaktifkan` : `Kasir ${u.name} dinonaktifkan`
        );
        loadData();
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : "Terjadi kesalahan");
      }
    });
  }

  function handleReset(e: React.FormEvent) {
    e.preventDefault();
    if (!resetTarget) return;
    startTransition(async () => {
      try {
        const fd = new FormData();
        fd.set("userId", resetTarget.id);
        fd.set("newPassword", resetPass);
        const res = await resetCashierPassword(fd);
        if (!res.success) {
          toast.error(res.error || "Gagal mereset password");
          return;
        }
        toast.success(`Password kasir ${resetTarget.name} berhasil direset`);
        setResetTarget(null);
        setResetPass("");
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : "Terjadi kesalahan");
      }
    });
  }

  return (
    <div>
      <PageHeader
        title="Akun kasir"
        subtitle="Kelola akses kasir outlet"
        actions={
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 min-h-[42px] sm:min-h-0 text-[14px] font-semibold cursor-pointer disabled:opacity-50"
          >
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
            Segarkan
          </button>
        }
      />

      <section className="grid grid-cols-1 lg:grid-cols-[1fr_1.6fr] gap-4">
        <form
          onSubmit={handleCreate}
          className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 sm:px-5 sm:py-[18px] space-y-3.5 min-w-0"
          style={{ boxShadow: "var(--sh)" }}
        >
          <h2 className="text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ink)] flex items-center gap-2">
            <UserCog size={18} className="text-[var(--brand)] shrink-0" />
            Tambah akun kasir outlet
          </h2>

          <FormField label="Nama lengkap">
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Kasir Shift Siang"
              className="w-full min-w-0 min-h-[44px] sm:min-h-0 border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
            />
          </FormField>

          <FormField label="Username">
            <input
              type="text"
              required
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value)}
              placeholder="kasir_siang"
              className="w-full min-w-0 min-h-[44px] sm:min-h-0 border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
            />
          </FormField>

          <FormField label="Password awal" hint="Minimal 6 karakter">
            <input
              type="password"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="••••••"
              className="w-full min-w-0 min-h-[44px] sm:min-h-0 border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
            />
          </FormField>

          <button
            type="submit"
            disabled={isPending}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 bg-[var(--btn)] text-white rounded-[12px] py-3 text-[14px] font-semibold cursor-pointer disabled:opacity-50"
          >
            {isPending ? <Loader2 size={16} className="animate-spin" /> : <UserPlus size={16} />}
            Buat akun kasir
          </button>
        </form>

        <div
          className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 sm:px-5 sm:py-[18px] min-w-0"
          style={{ boxShadow: "var(--sh)" }}
        >
          <h2 className="text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ink)] mb-3.5">
            Daftar kasir outlet ({users.length})
          </h2>

          {loading ? (
            <div className="py-10 text-center text-[var(--mut)]">
              <Loader2 size={24} className="animate-spin mx-auto mb-2 text-[var(--brand)]" />
              Memuat daftar kasir...
            </div>
          ) : (
            <>
              {/* Tampilan Kartu Mobile (< 640px) */}
              <div className="sm:hidden">
                {users.length === 0 ? (
                  <p className="text-center text-[var(--mut)] py-6">
                    Belum ada akun kasir di outlet ini.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {users.map((u) => (
                      <div
                        key={u.id}
                        className="rounded-[16px] border border-[var(--line)] bg-[var(--in)]/45 p-3.5 space-y-3 min-w-0"
                      >
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="min-w-0 flex-1">
                            <h3 className="font-bold text-[15px] text-[var(--ink)] leading-snug break-words">
                              {u.name}
                            </h3>
                            <div className="font-mono text-[12.5px] text-[var(--mut)] mt-0.5 truncate">
                              @{u.username}
                            </div>
                            <div className="text-[12px] text-[var(--mut)] mt-0.5 truncate">
                              {u.branch?.name ?? "-"}
                            </div>
                          </div>
                          <div className="shrink-0">
                            <StatusPill variant={u.isActive ? "success" : "danger"}>
                              {u.isActive ? "Aktif" : "Nonaktif"}
                            </StatusPill>
                          </div>
                        </div>

                        <div className="pt-2.5 border-t border-[var(--line)] grid grid-cols-1 min-[360px]:grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setResetTarget(u);
                              setResetPass("");
                            }}
                            className="min-h-[42px] inline-flex items-center justify-center gap-1.5 border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] rounded-[10px] px-3 py-2 text-[12.5px] font-semibold cursor-pointer"
                          >
                            <KeyRound size={14} /> Reset password
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggle(u)}
                            disabled={isPending}
                            className={`min-h-[42px] inline-flex items-center justify-center gap-1.5 border border-[var(--line)] bg-[var(--card)] rounded-[10px] px-3 py-2 text-[12.5px] font-semibold cursor-pointer disabled:opacity-50 ${
                              u.isActive ? "text-[var(--bad)]" : "text-[var(--brand)]"
                            }`}
                          >
                            {u.isActive ? "Nonaktifkan" : "Aktifkan"}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Tampilan Tabel Penuh (>= 640px) */}
              <div className="hidden sm:block">
                <DataTable
                  columns={["Nama", "Username", "Outlet", "Status", "Aksi"]}
                  isEmpty={users.length === 0}
                  empty={
                    <p className="text-center text-[var(--mut)] py-6">
                      Belum ada akun kasir di outlet ini.
                    </p>
                  }
                >
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="px-3.5 py-3 font-medium text-[var(--ink)]">{u.name}</td>
                      <td className="px-3.5 py-3 font-mono text-[13px] text-[var(--mut)]">
                        {u.username}
                      </td>
                      <td className="px-3.5 py-3 text-[12.5px] text-[var(--mut)]">
                        {u.branch?.name ?? "-"}
                      </td>
                      <td className="px-3.5 py-3">
                        <StatusPill variant={u.isActive ? "success" : "danger"}>
                          {u.isActive ? "Aktif" : "Nonaktif"}
                        </StatusPill>
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setResetTarget(u);
                              setResetPass("");
                            }}
                            className="inline-flex items-center gap-1.5 border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] rounded-[10px] px-2.5 py-1.5 text-[12.5px] font-semibold cursor-pointer"
                          >
                            <KeyRound size={13} /> Reset password
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggle(u)}
                            disabled={isPending}
                            className={`inline-flex items-center gap-1 border border-[var(--line)] bg-[var(--card)] rounded-[10px] px-2.5 py-1.5 text-[12.5px] font-semibold cursor-pointer ${
                              u.isActive ? "text-[var(--bad)]" : "text-[var(--brand)]"
                            }`}
                          >
                            {u.isActive ? "Nonaktifkan" : "Aktifkan"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </DataTable>
              </div>
            </>
          )}
        </div>
      </section>

      {resetTarget && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div
            className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] max-w-sm w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6 space-y-4"
            style={{ boxShadow: "var(--sh)" }}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ink)]">
                Reset password kasir
              </h3>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                aria-label="Tutup modal"
                className="w-10 h-10 -mr-2 inline-flex items-center justify-center rounded-[10px] text-[var(--mut)] hover:text-[var(--ink)] hover:bg-[var(--bg)] cursor-pointer shrink-0"
              >
                <X size={18} />
              </button>
            </div>
            <p className="text-[13px] text-[var(--mut)]">
              Reset password untuk <b className="text-[var(--ink)]">{resetTarget.name}</b> ({resetTarget.username}).
            </p>
            <form onSubmit={handleReset} className="space-y-3">
              <input
                type="password"
                required
                minLength={6}
                value={resetPass}
                onChange={(e) => setResetPass(e.target.value)}
                placeholder="Password baru (min 6 karakter)"
                className="w-full min-w-0 min-h-[44px] sm:min-h-0 border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
              />
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="border border-[var(--line)] bg-[var(--card)] rounded-[12px] px-4 py-2.5 min-h-[42px] sm:min-h-0 text-[13.5px] font-semibold text-[var(--mut)] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="bg-[var(--btn)] text-white rounded-[12px] px-4 py-2.5 min-h-[42px] sm:min-h-0 text-[13.5px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  Simpan password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
