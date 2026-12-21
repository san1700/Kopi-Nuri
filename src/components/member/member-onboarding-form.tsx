"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Loader2, LogOut, Mail, MapPin } from "lucide-react";
import {
  completeGoogleMemberOnboarding,
  logoutMember,
} from "@/app/actions/member-portal";
import { AuthSplitShell } from "@/components/auth/auth-split-shell";

type MemberSegmentValue = "MAHASISWA" | "PELAJAR" | "PEKERJA" | "UMUM";

const SEGMENT_OPTIONS: Array<{ value: MemberSegmentValue; label: string }> = [
  { value: "MAHASISWA", label: "Mahasiswa" },
  { value: "PELAJAR", label: "Pelajar" },
  { value: "PEKERJA", label: "Pekerja" },
  { value: "UMUM", label: "Umum" },
];

const INPUT_CLASS =
  "w-full border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] placeholder:text-[var(--mut)]/80 rounded-[12px] px-3.5 py-2.5 text-[13.5px] transition-colors focus:outline-none focus:bg-[var(--card)] focus:border-[var(--brand)] focus-visible:ring-2 focus-visible:ring-[var(--brand)]/25";

interface MemberOnboardingFormProps {
  initialEmail: string;
  initialName: string;
  brand: {
    id: string;
    slug: string;
    name: string;
    logoUrl: string | null;
    primaryColor: string;
  };
  branches: Array<{
    id: string;
    slug: string;
    name: string;
  }>;
}

export function MemberOnboardingForm({
  initialEmail,
  initialName,
  brand,
  branches,
}: MemberOnboardingFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [isSwitchingAccount, startSwitchTransition] = useTransition();

  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState("");
  const [segment, setSegment] = useState<"" | MemberSegmentValue>("");
  const [branchId, setBranchId] = useState(
    branches.length === 1 ? branches[0].id : ""
  );
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [waOptIn, setWaOptIn] = useState(false);
  const [error, setError] = useState("");

  const hasSingleBranch = branches.length === 1;
  const displayLogo = brand.logoUrl ?? (brand.slug === "kopi-nuri-indonesia" ? "/logo.png" : null);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (name.trim().length < 2) {
      setError("Nama lengkap minimal 2 karakter");
      return;
    }
    if (phone.replace(/\D/g, "").length < 8) {
      setError("Nomor WhatsApp minimal 8 digit");
      return;
    }
    if (!segment) {
      setError("Kategori status wajib dipilih");
      return;
    }
    if (!hasSingleBranch && !branchId) {
      setError("Pilih outlet asal pendaftaran");
      return;
    }
    if (!acceptedTerms) {
      setError(
        "Anda wajib menyetujui Syarat & Ketentuan Program Poin serta Kebijakan Privasi"
      );
      return;
    }

    startTransition(async () => {
      const fd = new FormData();
      fd.set("name", name.trim());
      fd.set("phone", phone.trim());
      fd.set("segment", segment);
      if (branchId) {
        fd.set("branchId", branchId);
      }
      fd.set("acceptedTerms", String(acceptedTerms));
      fd.set("waOptIn", String(waOptIn));

      const result = await completeGoogleMemberOnboarding(fd);
      if (!result.success) {
        setError(result.error);
        return;
      }

      router.push("/member/beranda");
      router.refresh();
    });
  }

  function handleSwitchGoogleAccount() {
    startSwitchTransition(async () => {
      await logoutMember();
      if (typeof navigator !== "undefined" && navigator.serviceWorker?.controller) {
        navigator.serviceWorker.controller.postMessage({ type: "CLEAR_MEMBER_CACHE" });
      }
      if (typeof caches !== "undefined") {
        const keys = await caches.keys().catch(() => []);
        await Promise.all(keys.map((k) => caches.delete(k))).catch(() => {});
      }
      router.push("/member/login");
      router.refresh();
    });
  }

  return (
    <AuthSplitShell
      variant="member"
      heroTitle="Satu langkah lagi menuju kartu QR Anda"
      heroSubtitle="Lengkapi data singkat untuk mengaktifkan kartu member, mendapatkan bonus 10 poin pertama, dan mengumpulkan poin di kasir."
      brandName={brand.name}
      logoUrl={displayLogo}
      brandColor={brand.primaryColor}
      formTitle="Lengkapi Profil Member"
      formSubtitle="Akun Google Anda siap dihubungkan. Isi data berikut tanpa perlu membuat kata sandi."
      footer={
        <div className="pt-2 border-t border-[var(--line)] text-center">
          <button
            type="button"
            onClick={handleSwitchGoogleAccount}
            disabled={isPending || isSwitchingAccount}
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] text-[12.5px] font-medium text-[var(--mut)] hover:text-[var(--ink)] transition-colors py-1.5 px-3 rounded-[10px] hover:bg-[var(--in)] disabled:opacity-50 cursor-pointer"
          >
            {isSwitchingAccount ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <LogOut className="w-3.5 h-3.5" />
            )}
            <span>Ganti akun Google / Keluar</span>
          </button>
        </div>
      }
    >
      {error && (
        <div
          role="alert"
          className="bg-[var(--badbg)] border border-[var(--bad)]/20 rounded-[12px] p-3 mb-4 text-[12.5px] font-medium text-[var(--bad)] leading-relaxed"
        >
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div>
          <label
            htmlFor="onboarding-email"
            className="block text-[12.5px] font-medium text-[var(--ink)] mb-1"
          >
            Email Google Terhubung
          </label>
          <div className="relative">
            <Mail className="w-4 h-4 text-[var(--mut)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="onboarding-email"
              type="email"
              value={initialEmail}
              readOnly
              disabled
              className="w-full border border-[var(--line)] bg-[var(--in)]/70 text-[var(--mut)] rounded-[12px] pl-10 pr-3.5 py-2.5 text-[13.5px] cursor-not-allowed"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="onboarding-name"
            className="block text-[12.5px] font-medium text-[var(--ink)] mb-1"
          >
            Nama Lengkap <span className="text-[var(--bad)]">*</span>
          </label>
          <input
            id="onboarding-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nama yang tampil di kartu member"
            className={INPUT_CLASS}
            disabled={isPending}
            required
          />
        </div>

        <div>
          <label
            htmlFor="onboarding-phone"
            className="block text-[12.5px] font-medium text-[var(--ink)] mb-1"
          >
            Nomor WhatsApp <span className="text-[var(--bad)]">*</span>
          </label>
          <input
            id="onboarding-phone"
            type="tel"
            inputMode="numeric"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="08xx atau 62xx"
            className={INPUT_CLASS}
            disabled={isPending}
            required
          />
        </div>

        <div>
          <span className="block text-[12.5px] font-medium text-[var(--ink)] mb-1.5">
            Status <span className="text-[var(--bad)]">*</span>
          </span>
          <div
            role="radiogroup"
            aria-label="Status Member"
            className="grid grid-cols-2 gap-2"
          >
            {SEGMENT_OPTIONS.map((opt) => {
              const selected = segment === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={isPending}
                  onClick={() => setSegment(opt.value)}
                  className={`min-h-[42px] min-w-0 rounded-[11px] border px-2.5 min-[360px]:px-3 py-2 text-[12.5px] min-[360px]:text-[13px] font-medium transition-colors cursor-pointer truncate ${
                    selected
                      ? "border-[var(--brand)] bg-[var(--brand)]/10 text-[var(--brand)]"
                      : "border-[var(--line)] bg-[var(--in)] text-[var(--ink)] hover:bg-[var(--card)]"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {hasSingleBranch ? (
          <div className="flex items-center gap-2 min-w-0 rounded-[12px] border border-[var(--line)] bg-[var(--in)]/70 px-3.5 py-2.5 text-[12.5px] text-[var(--mut)]">
            <MapPin className="w-4 h-4 text-[var(--brand)] shrink-0" />
            <span className="min-w-0 break-words">
              Outlet terdaftar:{" "}
              <strong className="font-medium text-[var(--ink)]">
                {branches[0].name}
              </strong>
            </span>
          </div>
        ) : (
          <div>
            <label
              htmlFor="onboarding-branch"
              className="block text-[12.5px] font-medium text-[var(--ink)] mb-1"
            >
              Outlet Pendaftaran <span className="text-[var(--bad)]">*</span>
            </label>
            <select
              id="onboarding-branch"
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className={INPUT_CLASS}
              disabled={isPending}
              required
            >
              <option value="">Pilih outlet asal</option>
              {branches.map((br) => (
                <option key={br.id} value={br.id}>
                  {br.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="space-y-1.5 pt-1">
          <label className="flex items-start gap-2.5 min-h-[40px] py-1 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={acceptedTerms}
              onChange={(e) => setAcceptedTerms(e.target.checked)}
              disabled={isPending}
              className="mt-0.5 h-4 w-4 rounded border-[var(--line)] accent-[var(--brand)] shrink-0"
            />
            <span className="text-[12px] text-[var(--mut)] leading-snug">
              Saya menyetujui{" "}
              <Link
                href="/member/kebijakan"
                target="_blank"
                className="font-medium text-[var(--brand)] underline underline-offset-2"
              >
                Syarat & Ketentuan serta Kebijakan Privasi
              </Link>{" "}
              program loyalty {brand.name}.{" "}
              <span className="text-[var(--bad)]">*</span>
            </span>
          </label>

          <label className="flex items-start gap-2.5 min-h-[40px] py-1 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={waOptIn}
              onChange={(e) => setWaOptIn(e.target.checked)}
              disabled={isPending}
              className="mt-0.5 h-4 w-4 rounded border-[var(--line)] accent-[var(--brand)] shrink-0"
            />
            <span className="text-[12px] text-[var(--mut)] leading-snug">
              Saya bersedia menerima pesan WhatsApp berisi promo dan pengingat
              dari {brand.name} (opsional).
            </span>
          </label>
        </div>

        <button
          type="submit"
          disabled={isPending}
          className="w-full min-h-[46px] bg-[var(--btn)] text-white rounded-[12px] py-3.5 text-[14px] font-semibold shadow-sm hover:opacity-95 active:scale-[0.99] transition-all disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]/35 mt-2"
        >
          {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
          Simpan & Aktifkan Kartu Member
        </button>
      </form>
    </AuthSplitShell>
  );
}
