"use client";

import { useState, type ReactNode } from "react";
import { Loader2, Power, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { ManageResult } from "@/app/actions/brand-outlet";
import {
  ConfirmDialog,
  Overlay,
  btnPrimary,
  btnSecondary,
  useLast,
} from "@/components/ui/overlay";

export interface Managed {
  id: string;
  name: string;
  isActive: boolean;
  canDelete: boolean;
}

/**
 * Panel samping untuk menambah atau mengubah satu Brand atau Outlet, berikut konfirmasi
 * status dan hapusnya. `item` berisi "new" untuk data baru dan `null` saat tertutup.
 */
export function ManageOverlays<T extends Managed>({
  noun,
  item,
  onClose,
  form,
  extra,
  save,
  setActive,
  statusNote,
  remove,
  keepReason,
}: {
  noun: "Brand" | "Outlet";
  item: T | "new" | null;
  onClose: () => void;
  form: (item: T | null) => ReactNode;
  /** Isi di bawah form; di luar <form> supaya panel lain yang dibuka dari sini tidak ikut menyimpan. */
  extra?: (item: T) => ReactNode;
  save: (item: T | null, data: FormData) => Promise<ManageResult>;
  setActive: (id: string, isActive: boolean) => Promise<ManageResult>;
  statusNote: (item: T) => string;
  remove: (id: string) => Promise<ManageResult>;
  keepReason: string;
}) {
  const shown = useLast(item);
  const current = shown === "new" ? null : shown;
  const [ask, setAsk] = useState<{ kind: "status" | "delete"; item: T } | null>(null);
  const asked = useLast(ask);
  const [busy, setBusy] = useState(false);
  const formId = `form-${noun.toLowerCase()}`;

  async function run(action: () => Promise<ManageResult>, message: string) {
    setBusy(true);
    try {
      const res = await action();
      if (!res.success) {
        toast.error(res.error);
        return false;
      }
      toast.success(message);
      return true;
    } catch {
      toast.error("Gagal menyimpan. Periksa koneksi, lalu coba lagi.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const name = String(data.get("name")).trim();
    const done = await run(
      () => save(current, data),
      current ? `${name} disimpan.` : `${name} ditambahkan, masih nonaktif.`
    );
    if (done) onClose();
  }

  async function handleConfirm() {
    if (!ask) return;
    const { kind, item: target } = ask;
    if (kind === "delete") {
      await run(() => remove(target.id), `${target.name} dihapus.`);
    } else {
      await run(
        () => setActive(target.id, !target.isActive),
        `${target.name} ${target.isActive ? "dinonaktifkan" : "diaktifkan"}.`
      );
    }
    setAsk(null);
  }

  function askAbout(kind: "status" | "delete", target: T) {
    onClose();
    setAsk({ kind, item: target });
  }

  const verb = asked?.item.isActive ? "nonaktifkan" : "aktifkan";

  return (
    <>
      <Overlay
        side
        open={item !== null}
        onClose={onClose}
        busy={busy}
        title={`${current ? "Ubah" : "Tambah"} ${noun}`}
        description={
          current ? current.name : `${noun} dibuat nonaktif, jadi belum terlihat member.`
        }
        footer={
          <>
            {current ? (
              <button
                type="button"
                className={`${btnSecondary} ${current.isActive ? "text-[var(--bad)]!" : ""}`}
                disabled={busy}
                onClick={() => askAbout("status", current)}
              >
                <Power size={16} />
                {current.isActive ? "Nonaktifkan" : "Aktifkan"}
              </button>
            ) : (
              <button type="button" className={btnSecondary} disabled={busy} onClick={onClose}>
                Batal
              </button>
            )}
            <button
              type="submit"
              form={formId}
              className={`${btnPrimary} flex-1`}
              disabled={busy}
            >
              {busy && <Loader2 size={16} className="animate-spin" />}
              {current ? "Simpan" : `Tambah ${noun}`}
            </button>
          </>
        }
      >
        {shown && (
          <form
            key={current?.id ?? "new"}
            id={formId}
            onSubmit={handleSubmit}
            className="space-y-3.5"
          >
            {form(current)}
          </form>
        )}
        {current && extra?.(current)}
        {current && !current.isActive && (
          <div className="mt-4 border-t border-[var(--line)] pt-4">
            {current.canDelete ? (
              <button
                type="button"
                className={`${btnSecondary} w-full text-[var(--bad)]!`}
                disabled={busy}
                onClick={() => askAbout("delete", current)}
              >
                <Trash2 size={16} />
                Hapus {noun}
              </button>
            ) : (
              <p className="text-[13px] text-[var(--mut)]">{keepReason}</p>
            )}
          </div>
        )}
      </Overlay>

      <ConfirmDialog
        open={ask !== null}
        onClose={() => setAsk(null)}
        onConfirm={handleConfirm}
        busy={busy}
        danger={asked?.kind === "delete" || asked?.item.isActive}
        title={
          asked?.kind === "delete"
            ? `Hapus ${asked.item.name}?`
            : `${asked?.item.isActive ? "Nonaktifkan" : "Aktifkan"} ${asked?.item.name}?`
        }
        description={
          asked?.kind === "delete"
            ? `${noun} dihapus permanen dan tidak bisa dikembalikan.`
            : asked && statusNote(asked.item)
        }
        confirmLabel={asked?.kind === "delete" ? "Ya, hapus permanen" : `Ya, ${verb}`}
      />
    </>
  );
}
