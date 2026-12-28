"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  previewRulesAction,
  updateMyGmCredentials,
  updateRulesAction,
} from "@/app/actions/pengaturan";
import { useGmScope } from "@/components/admin/gm-scope";
import { ScopeCards } from "@/components/admin/gm-scope-cards";
import { SettingMove } from "@/components/admin/setting-move";
import { StaffManager } from "@/components/admin/staff-manager";
import { DetailRow, cardClass, inputClass } from "@/components/ui/data-tools";
import { FormField, PageHeader, SegmentedControl } from "@/components/ui/kopi-ui";
import { LeaveGuard } from "@/components/ui/leave-guard";
import { ConfirmDialog, btnPrimary, btnSecondary } from "@/components/ui/overlay";
import { useUrlTab } from "@/components/ui/use-url-tab";
import {
  RULE_FIELDS,
  settingLabel,
  type RuleValues,
  type SettingChange,
} from "@/lib/brand-settings-fields";

const TABS = [
  { value: "aturan", label: "Aturan poin" },
  { value: "staf", label: "Akun staf" },
  { value: "akun", label: "Akun saya" },
] as const;

export function PengaturanClient({
  rules,
  username,
}: {
  rules: RuleValues | null;
  username: string;
}) {
  const gm = useGmScope();
  const [tab, selectTab] = useUrlTab(TABS);

  return (
    <div>
      {tab !== "staf" && (
        <PageHeader
          title="Pengaturan"
          subtitle={
            tab === "aturan"
              ? "Pilih Brand dulu, aturan poin dan level berbeda untuk tiap Brand"
              : undefined
          }
        />
      )}
      <div data-leave className="mb-3.5">
        <SegmentedControl options={[...TABS]} value={tab} onChange={selectTab} />
      </div>
      {tab === "aturan" &&
        (gm?.brand && rules ? (
          <RulesForm
            key={gm.brand.id}
            brandId={gm.brand.id}
            brandName={gm.brand.name}
            initial={rules}
          />
        ) : (
          <ScopeCards need="brand" action="Atur poin dan level" />
        ))}
      {tab === "staf" && <StaffManager />}
      {tab === "akun" && <AccountForm username={username} />}
    </div>
  );
}

function RulesForm({
  brandId,
  brandName,
  initial,
}: {
  brandId: string;
  brandName: string;
  initial: RuleValues;
}) {
  const router = useRouter();
  const [values, setValues] = useState(initial);
  const [preview, setPreview] = useState<{
    changes: SettingChange[];
    up: number;
    down: number;
  } | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const dirty = RULE_FIELDS.some((f) => values[f.key] !== initial[f.key]);

  async function askSave(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await previewRulesAction(brandId, values);
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      if (res.changes.length === 0) {
        toast.info("Tidak ada aturan yang berubah.");
        return;
      }
      setPreview(res);
      setConfirmOpen(true);
    } catch {
      toast.error("Gagal memeriksa perubahan aturan");
    } finally {
      setBusy(false);
    }
  }

  async function handleSave() {
    setBusy(true);
    try {
      const res = await updateRulesAction(brandId, values);
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      toast.success(`Aturan poin ${brandName} disimpan.`);
      setConfirmOpen(false);
      router.refresh();
    } catch {
      toast.error("Gagal menyimpan aturan poin");
    } finally {
      setBusy(false);
    }
  }

  const moved = preview ? preview.up + preview.down : 0;
  return (
    <form onSubmit={askSave} className={cardClass}>
      <LeaveGuard dirty={dirty} />
      <div className="grid gap-x-8 gap-y-6 lg:grid-cols-3">
        {(["Poin", "Penukaran", "Level Member"] as const).map((group) => (
          <fieldset key={group} className="min-w-0 space-y-3.5">
            <legend className="mb-3 text-[16px] font-bold tracking-[-0.02em]">{group}</legend>
            {RULE_FIELDS.filter((f) => f.group === group).map((f) => (
              <FormField key={f.key} label={f.label} hint={f.hint}>
                <input
                  type="number"
                  inputMode="numeric"
                  required
                  min={f.min}
                  step={1}
                  value={values[f.key]}
                  onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
                  className={`${inputClass} tabular-nums ${
                    values[f.key] !== initial[f.key] ? "border-[var(--brand)]!" : ""
                  }`}
                />
              </FormField>
            ))}
          </fieldset>
        ))}
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-[var(--line)] pt-4">
        {dirty && (
          <button
            type="button"
            className={btnSecondary}
            disabled={busy}
            onClick={() => setValues(initial)}
          >
            Kembalikan
          </button>
        )}
        <button
          type="submit"
          className={`${btnPrimary} max-sm:flex-1`}
          disabled={busy || !dirty}
        >
          {busy && <Loader2 size={16} className="animate-spin" />}
          Simpan aturan
        </button>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={handleSave}
        busy={busy}
        title={`Ubah aturan ${brandName}?`}
        description="Berlaku mulai transaksi berikutnya. Saldo poin member tidak berubah."
        confirmLabel="Ya, simpan"
      >
        {preview && (
          <>
            <dl className="divide-y divide-[var(--line)] rounded-[14px] bg-[var(--bg)] px-4">
              {preview.changes.map((c) => (
                <DetailRow key={c.key} label={settingLabel(c.key)}>
                  <SettingMove change={c} />
                </DetailRow>
              ))}
            </dl>
            {preview.changes.some((c) => c.key === "level_gold_min" || c.key === "level_platinum_min") && (
              <p
                className={`mt-3 rounded-[14px] px-4 py-3 text-[13px] ${
                  moved > 0 ? "bg-[var(--warnbg)] text-[var(--warn)]" : "bg-[var(--bg)]"
                }`}
              >
                {moved > 0 ? (
                  <>
                    <b>{moved.toLocaleString("id-ID")} member</b> langsung berganti level:{" "}
                    {preview.up.toLocaleString("id-ID")} naik,{" "}
                    {preview.down.toLocaleString("id-ID")} turun.
                  </>
                ) : (
                  "Tidak ada member yang berganti level."
                )}
              </p>
            )}
          </>
        )}
      </ConfirmDialog>
    </form>
  );
}

function AccountForm({ username }: { username: string }) {
  const [data, setData] = useState<FormData | null>(null);
  const [dirty, setDirty] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  function askSave(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const next = new FormData(e.currentTarget);
    const newUsername = String(next.get("newUsername")).trim().toLowerCase();
    // Kosong berarti tidak diganti
    if (newUsername === username) next.set("newUsername", "");
    if (newUsername === username && !next.get("newPassword")) {
      toast.info("Belum ada yang diubah.");
      return;
    }
    if (next.get("newPassword") !== next.get("confirmPassword")) {
      toast.error("Ulangi password baru dengan isi yang sama.");
      return;
    }
    setData(next);
    setConfirmOpen(true);
  }

  async function handleSave() {
    if (!data) return;
    setBusy(true);
    try {
      const res = await updateMyGmCredentials(data);
      if (!res.success) {
        toast.error(res.error || "Gagal menyimpan akun");
        setConfirmOpen(false);
        setBusy(false);
        return;
      }
      setDirty(false);
      await signOut({ callbackUrl: "/login?keluar=1" });
    } catch {
      toast.error("Gagal menyimpan akun");
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={askSave}
      onReset={() => setDirty(false)}
      onInput={(e) => {
        const next = new FormData(e.currentTarget);
        setDirty(
          next.get("newUsername") !== username ||
            ["currentPassword", "newPassword", "confirmPassword"].some((name) => next.get(name))
        );
      }}
      className={`${cardClass} mx-auto max-w-[640px]`}
    >
      <LeaveGuard dirty={dirty} />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Username" className="sm:col-span-2">
          <input
            name="newUsername"
            required
            defaultValue={username}
            autoComplete="username"
            autoCapitalize="none"
            className={inputClass}
          />
        </FormField>
        <FormField label="Password baru" hint="Kosongkan jika tidak diganti.">
          <input
            name="newPassword"
            type="password"
            minLength={8}
            placeholder="Minimal 8 karakter"
            autoComplete="new-password"
            className={inputClass}
          />
        </FormField>
        <FormField label="Ulangi password baru" hint="Harus sama persis.">
          <input
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            className={inputClass}
          />
        </FormField>
        <FormField
          label="Password sekarang"
          hint="Wajib diisi untuk menyimpan perubahan."
          className="sm:col-span-2"
        >
          <input
            name="currentPassword"
            type="password"
            required
            autoComplete="current-password"
            className={inputClass}
          />
        </FormField>
      </div>
      <div className="mt-5 flex justify-end gap-2 border-t border-[var(--line)] pt-4">
        {dirty && (
          <button type="reset" className={btnSecondary} disabled={busy}>
            Kembalikan
          </button>
        )}
        <button
          type="submit"
          className={`${btnPrimary} max-sm:flex-1`}
          disabled={busy || !dirty}
        >
          Simpan akun
        </button>
      </div>
      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={handleSave}
        busy={busy}
        title="Simpan perubahan akun?"
        description="Kamu akan keluar dari semua perangkat dan perlu masuk lagi dengan data baru."
        confirmLabel="Ya, simpan"
      />
    </form>
  );
}
