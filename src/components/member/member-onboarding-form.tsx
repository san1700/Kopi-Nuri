"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { toast } from "sonner";
import { completeGoogleMemberOnboarding } from "@/app/actions/member-portal";
import { AuthSplitShell } from "@/components/auth/auth-split-shell";
import {
  Field,
  FieldError,
  FormAlert,
  SEGMENTS,
  type Segment,
  Switch,
  inputClass,
} from "@/components/member/form-parts";
import { signOutMember } from "@/components/member/sign-out";
import { DetailRow } from "@/components/ui/data-tools";
import { ConfirmDialog, btnPrimary } from "@/components/ui/overlay";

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
  signupBonus: number;
  branches: Array<{
    id: string;
    slug: string;
    name: string;
  }>;
}

type FieldName = "name" | "phone" | "segment" | "branchId" | "terms";

export function MemberOnboardingForm({
  initialEmail,
  initialName,
  brand,
  signupBonus,
  branches,
}: MemberOnboardingFormProps) {
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState("");
  const [segment, setSegment] = useState<Segment | "">("");
  const [branchId, setBranchId] = useState(branches.length === 1 ? branches[0].id : "");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [waOptIn, setWaOptIn] = useState(false);
  const [problem, setProblem] = useState<{ field: FieldName; text: string } | null>(null);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [busy, setBusy] = useState(false);

  const logo = brand.logoUrl ?? (brand.slug === "kopi-nuri-indonesia" ? "/logo.png" : null);
  const outletName = branches.find((b) => b.id === branchId)?.name ?? "";
  const errorOf = (field: FieldName) => (problem?.field === field ? problem.text : undefined);

  function findProblem(): { field: FieldName; text: string } | null {
    if (name.trim().length < 2) return { field: "name", text: "Nama minimal 2 karakter." };
    if (phone.replace(/\D/g, "").length < 8)
      return { field: "phone", text: "Nomor WhatsApp minimal 8 digit." };
    if (!segment) return { field: "segment", text: "Pilih status kamu." };
    if (!branchId) return { field: "branchId", text: "Pilih outlet asalmu." };
    if (!acceptedTerms)
      return { field: "terms", text: "Setujui syarat dan privasi untuk melanjutkan." };
    return null;
  }

  function review(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const found = findProblem();
    setProblem(found);
    if (!found) return setConfirming(true);
    e.currentTarget.querySelector<HTMLElement>(`[name="${found.field}"]`)?.focus();
  }

  async function submit() {
    setBusy(true);
    const fd = new FormData();
    fd.set("name", name.trim());
    fd.set("phone", phone.trim());
    fd.set("segment", segment);
    fd.set("branchId", branchId);
    fd.set("acceptedTerms", String(acceptedTerms));
    fd.set("waOptIn", String(waOptIn));
    const result = await completeGoogleMemberOnboarding(fd).catch(() => ({
      success: false as const,
      error: "Pendaftaran belum terkirim. Periksa koneksi, lalu coba lagi.",
    }));
    if (result.success) {
      toast.success("Kartu member kamu sudah aktif");
      router.replace("/member/beranda");
      return;
    }
    setError(result.error);
    setConfirming(false);
    setBusy(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function leave() {
    setBusy(true);
    try {
      await signOutMember();
    } catch {
      toast.error("Belum bisa keluar. Periksa koneksi, lalu coba lagi.");
      setBusy(false);
    }
  }

  return (
    <AuthSplitShell
      variant="member"
      heroTitle="Satu langkah lagi menuju kartu QR kamu"
      heroSubtitle="Lengkapi data singkat, lalu kumpulkan poin setiap belanja di kasir."
      brandName={brand.name}
      logoUrl={logo}
      brandColor={brand.primaryColor}
      formTitle="Lengkapi profil"
      formSubtitle={
        signupBonus > 0
          ? `Aktifkan kartumu dan dapatkan ${signupBonus.toLocaleString("id-ID")} poin.`
          : "Sedikit lagi kartu member kamu aktif."
      }
      footer={
        <div className="border-t border-[var(--line)] pt-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => setLeaving(true)}
            className="mx-auto flex min-h-[44px] items-center gap-2 px-3 text-[14px] font-semibold text-[var(--mut)] cursor-pointer hover:text-[var(--ink)]"
          >
            <LogOut size={16} aria-hidden="true" />
            Ganti akun Google
          </button>
        </div>
      }
    >
      <form onSubmit={review} noValidate>
        <FormAlert>{error}</FormAlert>

        <Field label="Nama lengkap" error={errorOf("name")}>
          <input
            name="name"
            className={inputClass}
            value={name}
            autoComplete="name"
            placeholder="Nama di kartu member"
            aria-invalid={!!errorOf("name")}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field
          label="Nomor WhatsApp"
          hint="Dipakai kasir untuk mencari kartumu."
          error={errorOf("phone")}
        >
          <input
            name="phone"
            type="tel"
            className={inputClass}
            value={phone}
            autoComplete="tel"
            placeholder="081234567890"
            aria-invalid={!!errorOf("phone")}
            onChange={(e) => setPhone(e.target.value)}
          />
        </Field>
        <fieldset className="mb-4">
          <legend className="mb-1.5 text-[14px] font-semibold">Status</legend>
          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(SEGMENTS) as Segment[]).map((value) => (
              <label
                key={value}
                className="grid min-h-[44px] cursor-pointer place-items-center rounded-[12px] border border-[var(--line)] bg-[var(--bg)] px-2 text-[15px] font-semibold transition-colors has-checked:border-[var(--brand)] has-checked:bg-[var(--mint)] has-checked:text-[var(--brand)] has-focus-visible:ring-2 has-focus-visible:ring-[var(--brand)]"
              >
                <input
                  type="radio"
                  name="segment"
                  value={value}
                  checked={segment === value}
                  onChange={() => setSegment(value)}
                  className="sr-only"
                />
                {SEGMENTS[value]}
              </label>
            ))}
          </div>
          <FieldError>{errorOf("segment")}</FieldError>
        </fieldset>
        {branches.length > 1 && (
          <Field label="Outlet asal" error={errorOf("branchId")}>
            <select
              name="branchId"
              className={inputClass}
              value={branchId}
              aria-invalid={!!errorOf("branchId")}
              onChange={(e) => setBranchId(e.target.value)}
            >
              <option value="" disabled>
                Pilih outlet
              </option>
              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <dl className="divide-y divide-[var(--line)] border-t border-[var(--line)] text-[15px]">
          <DetailRow label="Akun Google">{initialEmail}</DetailRow>
          {branches.length === 1 && <DetailRow label="Outlet">{outletName}</DetailRow>}
        </dl>

        <div className="divide-y divide-[var(--line)] border-t border-[var(--line)] text-[14px]">
          <div className="py-3">
            <label className="flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                name="terms"
                checked={acceptedTerms}
                onChange={(e) => setAcceptedTerms(e.target.checked)}
                className="mt-0.5 size-5 shrink-0 accent-[var(--brand)]"
              />
              <span className="leading-relaxed">
                Saya menyetujui{" "}
                <Link
                  href="/member/kebijakan"
                  target="_blank"
                  className="font-semibold text-[var(--brand)] underline underline-offset-2"
                >
                  syarat dan privasi
                </Link>{" "}
                program member {brand.name}.
              </span>
            </label>
            <FieldError>{errorOf("terms")}</FieldError>
          </div>
          <div className="flex min-h-[56px] items-center justify-between gap-4 py-1">
            <span id="wa-label">Info poin dan promo lewat WhatsApp (opsional)</span>
            <Switch labelledBy="wa-label" checked={waOptIn} onChange={setWaOptIn} />
          </div>
        </div>

        <button type="submit" disabled={busy} className={`${btnPrimary} mt-4 min-h-[48px] w-full`}>
          Aktifkan kartu member
        </button>
      </form>

      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={submit}
        busy={busy}
        title="Data kamu sudah benar?"
        confirmLabel="Ya, aktifkan"
        cancelLabel="Periksa lagi"
      >
        <dl className="divide-y divide-[var(--line)] text-[15px]">
          <DetailRow label="Nama">{name.trim()}</DetailRow>
          <DetailRow label="Nomor WhatsApp">{phone.trim()}</DetailRow>
          <DetailRow label="Status">{segment && SEGMENTS[segment]}</DetailRow>
          <DetailRow label="Outlet">{outletName}</DetailRow>
        </dl>
      </ConfirmDialog>

      <ConfirmDialog
        open={leaving}
        onClose={() => setLeaving(false)}
        onConfirm={leave}
        busy={busy}
        title="Ganti akun Google?"
        description="Isian di halaman ini akan hilang dan kamu kembali ke halaman masuk."
        confirmLabel="Ya, ganti akun"
      />
    </AuthSplitShell>
  );
}
