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
  const [branchName, setBranchName] = useState("");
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
        setBranchName(res.branchName);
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
        title={`Akun kasir — ${branchName || "Outlet"}`}
        subtitle="Kelola akun kasir khusus untuk outlet Anda."
        actions={
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="inline-flex items-center gap-2 border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px] font-semibold cursor-pointer disabled:opacity-50"
          >
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
            Segarkan
          </button>
        }
      />

      <section className="grid grid-cols-1 lg:grid-cols-[1fr_1.6fr] gap-4">
        <form
          onSubmit={handleCreate}
          className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] px-5 py-[18px] space-y-3.5"
          style={{ boxShadow: "var(--sh)" }}
        >
          <h2 className="text-[16px] font-bold text-[var(--ink)] flex items-center gap-2">
            <UserCog size={18} className="text-[var(--brand)]" />
            Tambah akun kasir outlet
          </h2>

          <FormField label="Nama lengkap">
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Kasir Shift Siang"
              className="border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
            />
          </FormField>

          <FormField label="Username">
            <input
              type="text"
              required
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value)}
              placeholder="kasir_siang"
              className="border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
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
              className="border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
            />
          </FormField>

          <button
            type="submit"
            disabled={isPending}
            className="w-full inline-flex items-center justify-center gap-2 bg-[var(--btn)] text-white rounded-[12px] py-3 text-[14px] font-semibold cursor-pointer disabled:opacity-50"
          >
            {isPending ? <Loader2 size={16} className="animate-spin" /> : <UserPlus size={16} />}
            Buat akun kasir
          </button>
        </form>

        <div
          className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] px-5 py-[18px]"
          style={{ boxShadow: "var(--sh)" }}
        >
          <h2 className="text-[16px] font-bold text-[var(--ink)] mb-3.5">
            Daftar kasir outlet ({users.length})
          </h2>

          <DataTable
            columns={["Nama", "Username", "Outlet", "Status", "Aksi"]}
            isEmpty={!loading && users.length === 0}
            empty={<p className="text-center text-[var(--mut)] py-6">Belum ada akun kasir di outlet ini.</p>}
          >
            {users.map((u) => (
              <tr key={u.id}>
                <td className="px-3.5 py-3 font-medium text-[var(--ink)]">{u.name}</td>
                <td className="px-3.5 py-3 font-mono text-[13px] text-[var(--mut)]">{u.username}</td>
                <td className="px-3.5 py-3 text-[12.5px] text-[var(--mut)]">{u.branch?.name ?? "-"}</td>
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
      </section>

      {resetTarget && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div
            className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] max-w-sm w-full p-6 space-y-4"
            style={{ boxShadow: "var(--sh)" }}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[16px] font-bold text-[var(--ink)]">Reset password kasir</h3>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="text-[var(--mut)] cursor-pointer"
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
                className="w-full border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="px-4 py-2 text-[13.5px] font-semibold text-[var(--mut)] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="bg-[var(--btn)] text-white rounded-[12px] px-4 py-2 text-[13.5px] font-semibold cursor-pointer disabled:opacity-50"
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
