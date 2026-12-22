"use client";

import { useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import {
  updateSettings,
  updateOutletSmPhoneAction,
  createCashier,
  toggleCashierStatus,
  resetCashierPassword,
  updateMyGmCredentials,
  deleteUnusedStaffAction,
} from "@/app/actions/pengaturan";
import { toast } from "sonner";
import {
  Save,
  UserPlus,
  KeyRound,
  Info,
  Loader2,
  X,
  MessageCircle,
  Phone,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import {
  PageHeader,
  DataTable,
  StatusPill,
  FormField,
} from "@/components/ui/kopi-ui";

interface UserRow {
  id: string;
  name: string;
  username: string;
  role: "GM" | "SM" | "CASHIER";
  isActive: boolean;
  branchId: string | null;
  brandId: string | null;
  createdAt: string | Date;
  branch: { id: string; name: string; isActive: boolean } | null;
  brand: { id: string; name: string } | null;
  hasActivity: boolean;
}

interface BrandOption {
  id: string;
  slug: string;
  name: string;
  isActive: boolean;
}

interface OutletOption {
  id: string;
  name: string;
  brandId: string;
  isActive: boolean;
  smPhone: string | null;
}

interface SettingsState {
  earn_rupiah_unit: string;
  earn_points_per_unit: string;
  signup_bonus: string;
  redeem_min_points: string;
  redeem_daily_limit: string;
  level_silver_min: string;
  level_gold_min: string;
  level_platinum_min: string;
  wa_inactive_days: string;
  wa_cooldown_days: string;
  wa_enable_comeback: string;
  wa_enable_welcome: string;
  wa_enable_transaction: string;
  wa_enable_redemption: string;
}

export function PengaturanClient({
  brands,
  outlets,
  selectedBrandId,
  initialSettings,
  initialUsers,
  currentUsername,
  waManagerEmbedUrl,
}: {
  brands: BrandOption[];
  outlets: OutletOption[];
  selectedBrandId: string;
  initialSettings: SettingsState;
  initialUsers: UserRow[];
  currentUsername: string;
  waManagerEmbedUrl: string | null;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [settings, setSettings] = useState<SettingsState>(initialSettings);

  const [newName, setNewName] = useState("");
  const [newUsername, setNewUsername] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState<"CASHIER" | "SM">("CASHIER");
  const [newBranchId, setNewBranchId] = useState(
    outlets.find((o) => o.brandId === selectedBrandId && o.isActive)?.id ||
      outlets.find((o) => o.brandId === selectedBrandId)?.id ||
      outlets[0]?.id ||
      ""
  );

  const [resetTarget, setResetTarget] = useState<UserRow | null>(null);
  const [resetPass, setResetPass] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<UserRow | null>(null);
  const isDeletingStaffRef = useRef(false);

  const [gmCurrentPassword, setGmCurrentPassword] = useState("");
  const [gmNewUsername, setGmNewUsername] = useState("");
  const [gmNewPassword, setGmNewPassword] = useState("");
  const [gmConfirmPassword, setGmConfirmPassword] = useState("");

  const [smPhoneDrafts, setSmPhoneDrafts] = useState<Record<string, string>>(() =>
    Object.fromEntries(outlets.map((o) => [o.id, o.smPhone ?? ""]))
  );
  const [savingBranchId, setSavingBranchId] = useState<string | null>(null);
  const [showAllBrandOutlets, setShowAllBrandOutlets] = useState(false);

  const visibleSmPhoneOutlets = showAllBrandOutlets
    ? outlets
    : outlets.filter((o) => o.brandId === selectedBrandId);
  const brandNameById = Object.fromEntries(brands.map((b) => [b.id, b.name]));

  function renderStaffActions(u: UserRow) {
    if (u.role === "GM") {
      return <span className="text-[12.5px] text-[var(--mut)]">Dikelola via CLI</span>;
    }
    return (
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setResetTarget(u);
            setResetPass("");
          }}
          className="inline-flex items-center justify-center gap-1.5 min-h-[40px] border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] rounded-[10px] px-3 py-1.5 text-[12.5px] font-semibold cursor-pointer"
        >
          <KeyRound size={13} /> Reset sandi
        </button>
        <button
          type="button"
          onClick={() => handleToggleStatus(u)}
          disabled={isPending}
          className={`inline-flex items-center justify-center gap-1 min-h-[40px] border border-[var(--line)] bg-[var(--card)] rounded-[10px] px-3 py-1.5 text-[12.5px] font-semibold cursor-pointer ${
            u.isActive ? "text-[var(--bad)]" : "text-[var(--brand)]"
          }`}
        >
          {u.isActive ? "Nonaktifkan" : "Aktifkan"}
        </button>
        {!u.isActive && !u.hasActivity && (
          <button
            type="button"
            onClick={() => setDeleteTarget(u)}
            disabled={isPending}
            className="inline-flex items-center justify-center gap-1 min-h-[40px] border border-[var(--bad)]/30 bg-[var(--badbg)] text-[var(--bad)] rounded-[10px] px-3 py-1.5 text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
          >
            <Trash2 size={13} /> Hapus
          </button>
        )}
        {!u.isActive && u.hasActivity && (
          <span
            title="Akun nonaktif ini memiliki riwayat transaksi atau audit sehingga dipertahankan demi keutuhan data"
            className="text-[11.5px] text-[var(--mut)]"
          >
            Ada riwayat, tidak dapat dihapus
          </span>
        )}
      </div>
    );
  }

  function updateField(key: keyof SettingsState, value: string) {
    setSettings((prev) => ({ ...prev, [key]: value }));
  }

  function handleSaveSmPhone(outlet: OutletOption) {
    const rawValue = smPhoneDrafts[outlet.id] ?? "";
    setSavingBranchId(outlet.id);
    startTransition(async () => {
      try {
        const res = await updateOutletSmPhoneAction({
          branchId: outlet.id,
          smPhone: rawValue,
        });
        if (!res.success) {
          toast.error(res.error || "Gagal menyimpan nomor WhatsApp SM");
          return;
        }
        setSmPhoneDrafts((prev) => ({
          ...prev,
          [outlet.id]: res.smPhone ?? "",
        }));
        toast.success(
          res.smPhone
            ? `Nomor WhatsApp SM untuk ${outlet.name} disimpan (${res.smPhone})`
            : `Nomor WhatsApp SM untuk ${outlet.name} dikosongkan`
        );
        router.refresh();
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : "Terjadi kesalahan server");
      } finally {
        setSavingBranchId(null);
      }
    });
  }

  function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      try {
        const res = await updateSettings({
          brandId: selectedBrandId,
          ...settings,
        });
        if (!res.success) {
          toast.error(res.error || "Gagal menyimpan pengaturan");
          return;
        }
        toast.success("Pengaturan brand berhasil disimpan");
        router.refresh();
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : "Terjadi kesalahan server");
      }
    });
  }

  function handleCreateCashier(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      try {
        const fd = new FormData();
        fd.set("name", newName);
        fd.set("username", newUsername);
        fd.set("password", newPassword);
        fd.set("role", newRole);
        fd.set("branchId", newBranchId);
        const res = await createCashier(fd);
        if (!res.success) {
          toast.error(res.error || "Gagal menambah staf");
          return;
        }
        toast.success(`${newRole} "${newName}" berhasil ditambahkan`);
        setNewName("");
        setNewUsername("");
        setNewPassword("");
        router.refresh();
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : "Terjadi kesalahan server");
      }
    });
  }

  function handleToggleStatus(user: UserRow) {
    startTransition(async () => {
      try {
        const res = await toggleCashierStatus(user.id);
        if (!res.success) {
          toast.error(res.error || "Gagal mengubah status staf");
          return;
        }
        toast.success(
          res.isActive
            ? `${user.name} diaktifkan`
            : `${user.name} dinonaktifkan`
        );
        router.refresh();
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : "Terjadi kesalahan server");
      }
    });
  }

  function handleResetPassword(e: React.FormEvent) {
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
        toast.success(`Password ${resetTarget.name} berhasil direset`);
        setResetTarget(null);
        setResetPass("");
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : "Terjadi kesalahan server");
      }
    });
  }

  function handleDeleteStaff() {
    if (!deleteTarget || isDeletingStaffRef.current) return;
    isDeletingStaffRef.current = true;
    const target = deleteTarget;
    startTransition(async () => {
      try {
        const res = await deleteUnusedStaffAction(target.id);
        if (!res.success) {
          toast.error(res.error || "Gagal menghapus akun staf");
          return;
        }
        toast.success(`Akun ${target.name} (${target.username}) berhasil dihapus permanen`);
        setDeleteTarget(null);
        router.refresh();
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : "Terjadi kesalahan server");
      } finally {
        isDeletingStaffRef.current = false;
      }
    });
  }

  function handleUpdateGmCredentials(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      try {
        const fd = new FormData();
        fd.set("currentPassword", gmCurrentPassword);
        if (gmNewUsername.trim()) {
          fd.set("newUsername", gmNewUsername.trim());
        }
        if (gmNewPassword) {
          fd.set("newPassword", gmNewPassword);
          fd.set("confirmPassword", gmConfirmPassword);
        }

        const res = await updateMyGmCredentials(fd);
        if (!res.success) {
          toast.error(res.error || "Gagal memperbarui kredensial GM");
          return;
        }

        toast.success("Kredensial GM berhasil diperbarui. Silakan login kembali.");
        await signOut({ callbackUrl: "/login" });
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : "Terjadi kesalahan server");
      }
    });
  }

  return (
    <div>
      <PageHeader
        title="Pengaturan brand & staf"
        subtitle="Aturan poin, level, parameter WA & akun staf"
        actions={
          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
            <select
              aria-label="Pilih Brand"
              value={selectedBrandId}
              onChange={(e) => router.push(`/admin/pengaturan?brandId=${e.target.value}`)}
              className="w-full sm:w-auto max-w-full min-h-[40px] border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] rounded-[12px] px-3.5 py-2 text-[13.5px] font-semibold"
            >
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} {b.isActive ? "" : "(Belum Rilis)"}
                </option>
              ))}
            </select>
            <span className="inline-flex items-center gap-2 min-h-[38px] font-semibold text-[13px] px-3.5 py-2 rounded-[12px] bg-[var(--warnbg)] text-[var(--warn)]">
              <Info size={16} />
              Berlaku per brand
            </span>
          </div>
        }
      />

      {/* Form 3 Kolom Pengaturan */}
      <form
        onSubmit={handleSaveSettings}
        className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 sm:px-5 sm:py-[18px] min-w-0"
        style={{ boxShadow: "var(--sh)" }}
      >
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Kolom 1: Aturan Poin */}
          <div className="space-y-3.5 min-w-0">
            <h2 className="text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ink)] pb-2 border-b border-[var(--line)]">
              Aturan poin &amp; penukaran
            </h2>
            <FormField label="Unit belanja (Rp)" hint="earn_rupiah_unit">
              <input
                type="number"
                min={1000}
                value={settings.earn_rupiah_unit}
                onChange={(e) => updateField("earn_rupiah_unit", e.target.value)}
                className="w-full min-w-0 min-h-[42px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
              />
            </FormField>
            <FormField label="Poin per unit" hint="earn_points_per_unit">
              <input
                type="number"
                min={1}
                value={settings.earn_points_per_unit}
                onChange={(e) => updateField("earn_points_per_unit", e.target.value)}
                className="w-full min-w-0 min-h-[42px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
              />
            </FormField>
            <FormField label="Bonus daftar" hint="signup_bonus">
              <input
                type="number"
                min={0}
                value={settings.signup_bonus}
                onChange={(e) => updateField("signup_bonus", e.target.value)}
                className="w-full min-w-0 min-h-[42px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
              />
            </FormField>
            <FormField label="Minimal tukar poin" hint="redeem_min_points">
              <input
                type="number"
                min={1}
                value={settings.redeem_min_points}
                onChange={(e) => updateField("redeem_min_points", e.target.value)}
                className="w-full min-w-0 min-h-[42px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
              />
            </FormField>
            <FormField label="Batas tukar harian" hint="redeem_daily_limit (0 = tanpa batas)">
              <input
                type="number"
                min={0}
                step={1}
                value={settings.redeem_daily_limit}
                onChange={(e) => updateField("redeem_daily_limit", e.target.value)}
                className="w-full min-w-0 min-h-[42px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
              />
            </FormField>
          </div>

          {/* Kolom 2: Level Member */}
          <div className="space-y-3.5 min-w-0">
            <h2 className="text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ink)] pb-2 border-b border-[var(--line)]">
              Ambang level member
            </h2>
            <FormField label="Minimum silver" hint="level_silver_min">
              <input
                type="number"
                min={0}
                value={settings.level_silver_min}
                onChange={(e) => updateField("level_silver_min", e.target.value)}
                className="w-full min-w-0 min-h-[42px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
              />
            </FormField>
            <FormField label="Minimum gold" hint="level_gold_min">
              <input
                type="number"
                min={1}
                value={settings.level_gold_min}
                onChange={(e) => updateField("level_gold_min", e.target.value)}
                className="w-full min-w-0 min-h-[42px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
              />
            </FormField>
            <FormField label="Minimum platinum" hint="level_platinum_min">
              <input
                type="number"
                min={2}
                value={settings.level_platinum_min}
                onChange={(e) => updateField("level_platinum_min", e.target.value)}
                className="w-full min-w-0 min-h-[42px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
              />
            </FormField>
          </div>

          {/* Kolom 3: Parameter Hari WhatsApp Comeback */}
          <div className="space-y-3.5 min-w-0">
            <h2 className="text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ink)] pb-2 border-b border-[var(--line)]">
              Parameter WhatsApp ajakan kembali
            </h2>
            <FormField label="Batas hari tidak aktif" hint="wa_inactive_days (minimal 1 hari, default 3)">
              <input
                type="number"
                min={1}
                step={1}
                required
                value={settings.wa_inactive_days}
                onChange={(e) => updateField("wa_inactive_days", e.target.value)}
                className="w-full min-w-0 min-h-[42px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
              />
            </FormField>
            <FormField label="Cooldown kirim WA (hari)" hint="wa_cooldown_days (minimal 1 hari, default 7)">
              <input
                type="number"
                min={1}
                step={1}
                required
                value={settings.wa_cooldown_days}
                onChange={(e) => updateField("wa_cooldown_days", e.target.value)}
                className="w-full min-w-0 min-h-[42px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
              />
            </FormField>
          </div>
        </div>

        {/* Seksi Saklar Pesan WhatsApp */}
        <div className="mt-6 pt-5 border-t border-[var(--line)] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ink)] flex items-center gap-2">
                <MessageCircle size={18} className="text-[var(--brand)] shrink-0" />
                Saklar pengiriman pesan WhatsApp otomatis
              </h2>
              <p className="text-[13px] text-[var(--mut)]">
                Kendalikan jenis pesan WhatsApp apa saja yang diizinkan dikirim otomatis oleh sistem.
              </p>
            </div>
          </div>

          {/* Grid 4 Saklar */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {(
              [
                {
                  key: "wa_enable_comeback",
                  title: "Ajakan kembali (comeback)",
                  badge: "Default Aktif",
                  badgeActive: true,
                  ariaLabel: "Aktifkan pesan ajakan kembali",
                  description: `Kirim otomatis ke member yang ${settings.wa_inactive_days || 3} hari tidak berkunjung (jadwal Vercel Cron pukul 10.00 WIB).`,
                },
                {
                  key: "wa_enable_welcome",
                  title: "Selamat datang (welcome)",
                  badge: "Default Mati",
                  badgeActive: false,
                  ariaLabel: "Aktifkan pesan selamat datang",
                  description:
                    "Kirim WhatsApp ucapan selamat datang dan info bonus daftar saat pendaftaran member baru.",
                },
                {
                  key: "wa_enable_transaction",
                  title: "Poin transaksi kasir",
                  badge: "Default Mati",
                  badgeActive: false,
                  ariaLabel: "Aktifkan pesan poin transaksi kasir",
                  description:
                    "Kirim notifikasi setiap kali kasir memasukkan transaksi belanja dan menerbitkan poin member.",
                },
                {
                  key: "wa_enable_redemption",
                  title: "Klaim voucher reward",
                  badge: "Default Mati",
                  badgeActive: false,
                  ariaLabel: "Aktifkan pesan klaim voucher reward",
                  description:
                    "Kirim rincian kode voucher digital saat member berhasil menukarkan poin reward.",
                },
              ] as const
            ).map((item) => {
              const checked = settings[item.key] === "true";
              return (
                <div
                  key={item.key}
                  className="flex items-start justify-between gap-3 p-3.5 rounded-[16px] border border-[var(--line)] bg-[var(--in)] min-w-0"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[14px] font-bold text-[var(--ink)]">
                        {item.title}
                      </span>
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap ${
                          item.badgeActive
                            ? "bg-[var(--mint)] text-[var(--brand)]"
                            : "bg-[var(--bg)] text-[var(--mut)] border border-[var(--line)]"
                        }`}
                      >
                        {item.badge}
                      </span>
                    </div>
                    <p className="text-[12px] text-[var(--mut)] leading-relaxed">
                      {item.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-label={item.ariaLabel}
                    aria-checked={checked}
                    onClick={() => updateField(item.key, checked ? "false" : "true")}
                    className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <span
                      aria-hidden="true"
                      className={`relative inline-flex h-6 w-11 items-center rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                        checked ? "bg-[var(--brand)]" : "bg-[#B8C4BC]"
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                          checked ? "translate-x-5" : "translate-x-0"
                        }`}
                      />
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex justify-end pt-4 mt-4 border-t border-[var(--line)]">
          <button
            type="submit"
            disabled={isPending}
            className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 bg-[var(--btn)] text-white rounded-[12px] px-5 py-2.5 text-[14px] font-semibold cursor-pointer disabled:opacity-50"
          >
            {isPending ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
            Simpan pengaturan
          </button>
        </div>
      </form>

      {/* Nomor WhatsApp SM per Outlet (Eskalasi Chat Member) */}
      <section
        className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 sm:px-5 sm:py-[18px] mt-4 space-y-4 min-w-0"
        style={{ boxShadow: "var(--sh)" }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <Phone size={18} className="text-[var(--brand)] mt-0.5 flex-shrink-0" />
            <div className="min-w-0">
              <h2 className="text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ink)]">
                Nomor WhatsApp Store Manager (SM) per Outlet
              </h2>
              <p className="text-[13px] text-[var(--mut)]">
                Tujuan notifikasi WhatsApp otomatis ketika chat saran/masukan Member dieskalasi ke SM outlet.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowAllBrandOutlets((prev) => !prev)}
            className="self-start sm:self-auto min-h-[40px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[10px] px-3.5 py-2 text-[12.5px] font-semibold cursor-pointer shrink-0"
          >
            {showAllBrandOutlets ? "Hanya brand terpilih" : "Tampilkan semua brand"}
          </button>
        </div>

        {/* Kartu Mobile SM Phone (< 640px) */}
        <div className="sm:hidden space-y-2.5">
          {visibleSmPhoneOutlets.length === 0 ? (
            <p className="text-center text-[var(--mut)] py-6 text-[13px]">
              Tidak ada outlet pada brand ini.
            </p>
          ) : (
            visibleSmPhoneOutlets.map((outlet) => {
              const isSavingThis = savingBranchId === outlet.id && isPending;
              const draft = smPhoneDrafts[outlet.id] ?? "";
              return (
                <div
                  key={outlet.id}
                  className="rounded-[16px] border border-[var(--line)] bg-[var(--in)] p-3.5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-[14px] text-[var(--ink)] truncate">
                        {outlet.name}
                      </div>
                      {showAllBrandOutlets && (
                        <div className="text-[11.5px] text-[var(--mut)] truncate">
                          {brandNameById[outlet.brandId] ?? "-"}
                        </div>
                      )}
                    </div>
                    <StatusPill variant={outlet.isActive ? "success" : "neutral"}>
                      {outlet.isActive ? "Aktif" : "Nonaktif"}
                    </StatusPill>
                  </div>
                  <SmWhatsappPhoneControl
                    outlet={outlet}
                    value={draft}
                    isSaving={isSavingThis}
                    disabled={isPending}
                    variant="mobile"
                    onChange={(nextValue) =>
                      setSmPhoneDrafts((prev) => ({
                        ...prev,
                        [outlet.id]: nextValue,
                      }))
                    }
                    onSave={() => handleSaveSmPhone(outlet)}
                  />
                </div>
              );
            })
          )}
        </div>

        <div className="hidden sm:block min-w-0">
          <DataTable
            columns={["Outlet", "Status", "Nomor WhatsApp SM", "Aksi"]}
            isEmpty={visibleSmPhoneOutlets.length === 0}
            empty={<p className="text-center text-[var(--mut)] py-6">Tidak ada outlet pada brand ini.</p>}
          >
            {visibleSmPhoneOutlets.map((outlet) => {
              const isSavingThis = savingBranchId === outlet.id && isPending;
              const draft = smPhoneDrafts[outlet.id] ?? "";
              return (
                <tr key={outlet.id}>
                  <td className="px-3.5 py-3">
                    <div className="font-semibold text-[var(--ink)]">{outlet.name}</div>
                    {showAllBrandOutlets && (
                      <div className="text-[11.5px] text-[var(--mut)]">
                        {brandNameById[outlet.brandId] ?? "-"}
                      </div>
                    )}
                  </td>
                  <td className="px-3.5 py-3">
                    <StatusPill variant={outlet.isActive ? "success" : "neutral"}>
                      {outlet.isActive ? "Aktif" : "Nonaktif"}
                    </StatusPill>
                  </td>
                  <SmWhatsappPhoneControl
                    outlet={outlet}
                    value={draft}
                    isSaving={isSavingThis}
                    disabled={isPending}
                    variant="desktop"
                    onChange={(nextValue) =>
                      setSmPhoneDrafts((prev) => ({
                        ...prev,
                        [outlet.id]: nextValue,
                      }))
                    }
                    onSave={() => handleSaveSmPhone(outlet)}
                  />
                </tr>
              );
            })}
          </DataTable>
        </div>
      </section>

      {/* WhatsApp Manager (Embed WAGateway khusus GM) */}
      <section
        className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 sm:px-5 sm:py-[18px] mt-4 space-y-3.5 min-w-0"
        style={{ boxShadow: "var(--sh)" }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-start gap-2.5 min-w-0">
            <MessageCircle size={18} className="text-[var(--brand)] mt-0.5 flex-shrink-0" />
            <div className="min-w-0">
              <h2 className="text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ink)]">
                WhatsApp Manager (WAGateway)
              </h2>
              <p className="text-[13px] text-[var(--mut)]">
                Kelola koneksi perangkat &amp; scan QR WhatsApp langsung dari halaman pengaturan GM.
              </p>
            </div>
          </div>
          {waManagerEmbedUrl && (
            <a
              href={waManagerEmbedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="self-start sm:self-auto inline-flex items-center min-h-[40px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[10px] px-3.5 py-2 text-[12.5px] font-semibold hover:opacity-85 shrink-0"
            >
              Buka di tab baru
            </a>
          )}
        </div>

        {waManagerEmbedUrl ? (
          <div className="rounded-[14px] overflow-hidden border border-[var(--line)] bg-white">
            <iframe
              src={waManagerEmbedUrl}
              allow="clipboard-read; clipboard-write"
              title="WhatsApp Manager"
              className="w-full h-[400px] sm:h-[600px] border-0 block"
            />
          </div>
        ) : (
          <div className="rounded-[14px] border border-dashed border-[var(--line)] bg-[var(--in)] px-4 py-5 text-[13px] text-[var(--mut)] leading-relaxed break-words">
            Embed WhatsApp Manager belum aktif. Tambahkan environment variable{" "}
            <code className="font-mono text-[var(--ink)]">WA_MANAGER_EMBED_URL</code>{" "}
            berisi URL embed lengkap (termasuk token JWT utuh tanpa{" "}
            <code className="font-mono text-[var(--ink)]">...</code>) di{" "}
            <code className="font-mono text-[var(--ink)]">.env</code> / Vercel Environment Variables, lalu redeploy.
          </div>
        )}
      </section>

      {/* Kelola User Kasir */}
      <section className="grid grid-cols-1 lg:grid-cols-[1fr_1.6fr] gap-4 mt-4 min-w-0">
        <form
          onSubmit={handleCreateCashier}
          className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 sm:px-5 sm:py-[18px] space-y-3.5 min-w-0"
          style={{ boxShadow: "var(--sh)" }}
        >
          <h2 className="text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ink)]">
            Tambah akun staf (SM / Kasir)
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
            <FormField label="Role">
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as "CASHIER" | "SM")}
                className="w-full min-w-0 min-h-[42px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
              >
                <option value="CASHIER">Kasir</option>
                <option value="SM">Store Manager (SM)</option>
              </select>
            </FormField>

            <FormField label="Outlet">
              <select
                value={newBranchId}
                onChange={(e) => setNewBranchId(e.target.value)}
                className="w-full min-w-0 min-h-[42px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
              >
                {outlets.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} {o.isActive ? "" : "(Nonaktif)"}
                  </option>
                ))}
              </select>
            </FormField>
          </div>

          <FormField label="Nama lengkap">
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Kasir Shift Siang"
              className="w-full min-w-0 min-h-[42px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
            />
          </FormField>

          <FormField label="Username">
            <input
              type="text"
              required
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value)}
              placeholder="kasir2"
              className="w-full min-w-0 min-h-[42px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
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
              className="w-full min-w-0 min-h-[42px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
            />
          </FormField>

          <button
            type="submit"
            disabled={isPending}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 bg-[var(--btn)] text-white rounded-[12px] py-3 px-4 text-[14px] font-semibold cursor-pointer disabled:opacity-50"
          >
            {isPending ? <Loader2 size={16} className="animate-spin" /> : <UserPlus size={16} />}
            Buat akun staf
          </button>
        </form>

        <div
          className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 sm:px-5 sm:py-[18px] min-w-0"
          style={{ boxShadow: "var(--sh)" }}
        >
          <h2 className="text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ink)] mb-3.5">
            Daftar akun staf ({initialUsers.length})
          </h2>

          {/* Kartu Mobile Staf (< 640px) */}
          <div className="sm:hidden space-y-2.5">
            {initialUsers.length === 0 ? (
              <p className="text-center text-[var(--mut)] py-6 text-[13px]">Belum ada akun staf.</p>
            ) : (
              initialUsers.map((u) => (
                <div
                  key={u.id}
                  className="rounded-[16px] border border-[var(--line)] bg-[var(--in)] p-3.5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-[14px] text-[var(--ink)] truncate">
                        {u.name}
                      </div>
                      <div className="text-[12px] font-mono text-[var(--mut)] truncate">
                        @{u.username} · {u.branch?.name ?? "Semua Outlet"}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                      <StatusPill variant={u.role === "GM" ? "success" : u.role === "SM" ? "warn" : "neutral"}>
                        {u.role === "GM" ? "GM" : u.role === "SM" ? "SM" : "Kasir"}
                      </StatusPill>
                      <StatusPill variant={u.isActive ? "success" : "danger"}>
                        {u.isActive ? "Aktif" : "Nonaktif"}
                      </StatusPill>
                    </div>
                  </div>

                  <div className={u.role !== "GM" ? "pt-2 border-t border-[var(--line)]" : "pt-1 border-t border-[var(--line)]"}>
                    {renderStaffActions(u)}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="hidden sm:block min-w-0">
            <DataTable
              columns={["Nama", "Username", "Role", "Outlet", "Status", "Aksi"]}
              isEmpty={initialUsers.length === 0}
              empty={<p className="text-center text-[var(--mut)] py-6">Belum ada akun staf.</p>}
            >
              {initialUsers.map((u) => (
                <tr key={u.id}>
                  <td className="px-3.5 py-3 font-medium text-[var(--ink)]">{u.name}</td>
                  <td className="px-3.5 py-3 font-mono text-[13px] text-[var(--mut)]">
                    {u.username}
                  </td>
                  <td className="px-3.5 py-3">
                    <StatusPill variant={u.role === "GM" ? "success" : u.role === "SM" ? "warn" : "neutral"}>
                      {u.role === "GM" ? "GM" : u.role === "SM" ? "SM" : "Kasir"}
                    </StatusPill>
                  </td>
                  <td className="px-3.5 py-3 text-[12.5px] text-[var(--mut)]">
                    {u.branch?.name ?? "Semua Outlet"}
                  </td>
                  <td className="px-3.5 py-3">
                    <StatusPill variant={u.isActive ? "success" : "danger"}>
                      {u.isActive ? "Aktif" : "Nonaktif"}
                    </StatusPill>
                  </td>
                  <td className="px-3.5 py-3 whitespace-nowrap">
                    {renderStaffActions(u)}
                  </td>
                </tr>
              ))}
            </DataTable>
          </div>
        </div>
      </section>

      {/* Keamanan Akun GM */}
      <section className="mt-4">
        <form
          onSubmit={handleUpdateGmCredentials}
          className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 sm:px-5 sm:py-[18px] space-y-4 min-w-0"
          style={{ boxShadow: "var(--sh)" }}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-start gap-2 min-w-0">
              <ShieldCheck size={18} className="text-[var(--brand)] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <h2 className="text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ink)]">
                  Keamanan Akun GM
                </h2>
                <p className="text-[12.5px] text-[var(--mut)]">
                  Ubah username atau sandi akun GM Anda sendiri. Setelah berhasil, sesi akan logout otomatis.
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 font-mono text-[12.5px] font-semibold px-3 py-1.5 rounded-[10px] bg-[var(--in)] border border-[var(--line)] text-[var(--ink)] max-w-full break-all self-start sm:self-auto">
              Username saat ini: {currentUsername}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 min-w-0">
            <FormField label="Sandi Saat Ini" hint="Wajib diisi untuk verifikasi keamanan">
              <input
                type="password"
                required
                value={gmCurrentPassword}
                onChange={(e) => setGmCurrentPassword(e.target.value)}
                placeholder="Masukkan sandi saat ini"
                autoComplete="current-password"
                className="w-full min-w-0 min-h-[42px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
              />
            </FormField>

            <FormField
              label="Username Baru (Opsional)"
              hint="Kosongkan jika tidak ingin mengubah username. Min. 3 karakter (a-z, 0-9, ., _, -)"
            >
              <input
                type="text"
                value={gmNewUsername}
                onChange={(e) => setGmNewUsername(e.target.value)}
                placeholder={currentUsername}
                autoComplete="username"
                className="w-full min-w-0 min-h-[42px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
              />
            </FormField>

            <FormField
              label="Sandi Baru (Opsional, min. 8 karakter)"
              hint="Kosongkan jika tidak ingin mengubah sandi. Tidak boleh memakai sandi default"
            >
              <input
                type="password"
                value={gmNewPassword}
                onChange={(e) => setGmNewPassword(e.target.value)}
                placeholder="Minimal 8 karakter"
                autoComplete="new-password"
                className="w-full min-w-0 min-h-[42px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
              />
            </FormField>

            <FormField label="Konfirmasi Sandi Baru" hint="Harus sama dengan sandi baru">
              <input
                type="password"
                value={gmConfirmPassword}
                onChange={(e) => setGmConfirmPassword(e.target.value)}
                placeholder="Ulangi sandi baru"
                autoComplete="new-password"
                className="w-full min-w-0 min-h-[42px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
              />
            </FormField>
          </div>

          <div className="flex justify-end pt-3 border-t border-[var(--line)]">
            <button
              type="submit"
              disabled={isPending}
              className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 bg-[var(--btn)] text-white rounded-[12px] px-5 py-2.5 text-[14px] font-semibold cursor-pointer disabled:opacity-50"
            >
              {isPending ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
              Simpan Kredensial GM
            </button>
          </div>
        </form>
      </section>

      {/* Modal Reset Password */}
      {resetTarget && (
        <ModalDialog
          title="Reset password kasir"
          titleId="reset-password-title"
          onClose={() => setResetTarget(null)}
          closeDisabled={isPending}
        >
          <p className="text-[13px] text-[var(--mut)]">
            Reset password untuk <b className="text-[var(--ink)]">{resetTarget.name}</b> (
            {resetTarget.username}).
          </p>
          <form onSubmit={handleResetPassword} className="space-y-3">
            <input
              type="password"
              required
              minLength={6}
              value={resetPass}
              onChange={(e) => setResetPass(e.target.value)}
              placeholder="Password baru (min 6 karakter)"
              className="w-full min-w-0 min-h-[42px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
            />
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                disabled={isPending}
                className="min-h-[40px] px-4 py-2 text-[13.5px] font-semibold text-[var(--mut)] cursor-pointer disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="min-h-[40px] bg-[var(--btn)] text-white rounded-[12px] px-4 py-2 text-[13.5px] font-semibold cursor-pointer disabled:opacity-50"
              >
                Simpan password
              </button>
            </div>
          </form>
        </ModalDialog>
      )}

      {/* Modal Konfirmasi Hapus Akun Staf Permanen */}
      {deleteTarget && (
        <ModalDialog
          title="Hapus akun staf permanen"
          titleId="delete-staff-title"
          onClose={() => setDeleteTarget(null)}
          closeDisabled={isPending}
        >
          <p className="text-[13px] text-[var(--mut)] leading-relaxed">
            Anda yakin ingin menghapus permanen akun{" "}
            <b className="text-[var(--ink)]">
              {deleteTarget.role === "SM" ? "Store Manager (SM)" : "Kasir"}
            </b>{" "}
            atas nama <b className="text-[var(--ink)]">{deleteTarget.name}</b> (
            <span className="font-mono text-[var(--ink)]">{deleteTarget.username}</span>
            )? Tindakan ini tidak dapat dibatalkan.
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              disabled={isPending}
              className="min-h-[40px] px-4 py-2 text-[13.5px] font-semibold text-[var(--mut)] cursor-pointer disabled:opacity-50"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleDeleteStaff}
              disabled={isPending}
              className="min-h-[40px] inline-flex items-center gap-1.5 bg-[var(--bad)] text-white rounded-[12px] px-4 py-2 text-[13.5px] font-semibold cursor-pointer disabled:opacity-50"
            >
              {isPending ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
              Hapus permanen
            </button>
          </div>
        </ModalDialog>
      )}
    </div>
  );
}

function SmWhatsappPhoneControl({
  outlet,
  value,
  isSaving,
  disabled,
  variant,
  onChange,
  onSave,
}: {
  outlet: OutletOption;
  value: string;
  isSaving: boolean;
  disabled: boolean;
  variant: "mobile" | "desktop";
  onChange: (nextValue: string) => void;
  onSave: () => void;
}) {
  const isMobile = variant === "mobile";

  const inputEl = (
    <input
      type="tel"
      aria-label={
        isMobile
          ? `Nomor WhatsApp SM ${outlet.name} (mobile)`
          : `Nomor WhatsApp SM ${outlet.name}`
      }
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder="Contoh: 081234567890"
      className={`w-full min-w-0 border border-[var(--line)] text-[var(--ink)] rounded-[10px] px-3 py-2 text-[13.5px] font-mono ${
        isMobile
          ? "min-h-[42px] bg-[var(--card)]"
          : "min-h-[40px] bg-[var(--in)]"
      }`}
    />
  );

  const saveButtonEl = (
    <button
      type="button"
      onClick={onSave}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] bg-[var(--btn)] text-white rounded-[10px] px-3.5 py-2 font-semibold cursor-pointer disabled:opacity-50 ${
        isMobile ? "w-full text-[13px]" : "text-[12.5px]"
      }`}
    >
      {isSaving ? (
        <Loader2 size={14} className="animate-spin" />
      ) : (
        <Save size={14} />
      )}
      Simpan
    </button>
  );

  if (isMobile) {
    return (
      <>
        {inputEl}
        {saveButtonEl}
      </>
    );
  }

  return (
    <>
      <td className="px-3.5 py-3 min-w-[220px]">{inputEl}</td>
      <td className="px-3.5 py-3 whitespace-nowrap">{saveButtonEl}</td>
    </>
  );
}

function ModalDialog({
  title,
  titleId,
  onClose,
  closeDisabled,
  children,
}: {
  title: string;
  titleId: string;
  onClose: () => void;
  closeDisabled?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-3 min-[380px]:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] max-w-sm w-full p-4 min-[380px]:p-6 space-y-4 max-h-[90dvh] overflow-y-auto"
        style={{ boxShadow: "var(--sh)" }}
      >
        <div className="flex items-center justify-between gap-2">
          <h3
            id={titleId}
            className="text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ink)]"
          >
            {title}
          </h3>
          <button
            type="button"
            aria-label="Tutup dialog"
            onClick={onClose}
            disabled={closeDisabled}
            className="w-10 h-10 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-[var(--mut)] hover:text-[var(--ink)] hover:bg-[var(--in)] cursor-pointer disabled:opacity-50 shrink-0"
          >
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
