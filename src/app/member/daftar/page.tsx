"use client";

import { useState, useTransition, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  requestMemberOtp,
  verifyOtpAndRegister,
  getActivePortalBrands,
} from "@/app/actions/member-portal";
import { toast } from "sonner";
import { Eye, EyeOff, Loader2, LogIn, PartyPopper } from "lucide-react";
import { AuthSplitShell } from "@/components/auth/auth-split-shell";

type Step = "form" | "otp" | "success";

interface PortalBrand {
  id: string;
  slug: string;
  name: string;
  logoUrl: string | null;
  primaryColor: string;
  branches: Array<{ id: string; slug: string; name: string }>;
}

type MemberSegmentValue = "MAHASISWA" | "PELAJAR" | "PEKERJA" | "UMUM";

const SEGMENT_OPTIONS: Array<{ value: MemberSegmentValue; label: string }> = [
  { value: "MAHASISWA", label: "Mahasiswa" },
  { value: "PELAJAR", label: "Pelajar" },
  { value: "PEKERJA", label: "Pekerja" },
  { value: "UMUM", label: "Umum" },
];

interface FormValues {
  name: string;
  phone: string;
  email: string;
  segment: "" | MemberSegmentValue;
  pin: string;
  pinConfirm: string;
  waOptIn: boolean;
  acceptedTerms: boolean;
}

interface OtpState {
  phone: string;
  simulatedOtp?: string;
  formValues: FormValues;
}

const INPUT_BASE =
  "w-full border rounded-[12px] px-3.5 py-2.5 text-[13.5px] bg-[var(--in)] text-[var(--ink)] placeholder:text-[var(--mut)]/80 transition-colors focus:outline-none focus:bg-[var(--card)] focus-visible:ring-2 focus-visible:ring-[var(--brand)]/25";

export default function DaftarPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("form");
  const [isPending, startTransition] = useTransition();
  const [showPin, setShowPin] = useState(false);
  const [otpState, setOtpState] = useState<OtpState | null>(null);
  const [otpInput, setOtpInput] = useState("");
  const [bonusPoints, setBonusPoints] = useState(10);
  const [resendCooldown, setResendCooldown] = useState(0);
  const cooldownRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [brands, setBrands] = useState<PortalBrand[]>([]);
  const [selectedBrandId, setSelectedBrandId] = useState("");
  const [selectedBranchId, setSelectedBranchId] = useState("");

  useEffect(() => {
    let mounted = true;
    getActivePortalBrands()
      .then((list) => {
        if (!mounted || list.length === 0) return;
        setBrands(list);
        const preferredBrand =
          list.find((b) => b.slug === "kopi-nuri-indonesia") ?? list[0];
        setSelectedBrandId(preferredBrand.id);
        if (preferredBrand.branches[0]) {
          setSelectedBranchId(preferredBrand.branches[0].id);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const activeBrand = brands.find((b) => b.id === selectedBrandId) ?? brands[0];
  const activeBranches = activeBrand?.branches ?? [];
  const activeBranch =
    activeBranches.find((br) => br.id === selectedBranchId) ?? activeBranches[0];
  const displayBrandName = activeBrand?.name || "Kopi Nuri Indonesia";
  const displayLogo = activeBrand ? activeBrand.logoUrl : "/logo.png";

  const [form, setForm] = useState<FormValues>({
    name: "",
    phone: "",
    email: "",
    segment: "",
    pin: "",
    pinConfirm: "",
    waOptIn: false,
    acceptedTerms: false,
  });
  const [errors, setErrors] = useState<
    Partial<Record<keyof FormValues | "general", string>>
  >({});

  function validate(): boolean {
    const e: Partial<Record<keyof FormValues | "general", string>> = {};
    if (!form.name.trim() || form.name.trim().length < 2)
      e.name = "Nama minimal 2 karakter";
    if (!form.phone.trim() || form.phone.trim().length < 8)
      e.phone = "Nomor HP minimal 8 digit";
    if (!form.email.trim()) {
      e.email = "Email wajib diisi untuk verifikasi saat lupa kata sandi";
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      e.email = "Format email tidak valid";
    }
    if (!form.segment)
      e.segment = "Kategori status wajib dipilih";
    if (!form.pin || form.pin.length < 6 || /\s/.test(form.pin))
      e.pin = "Kata sandi minimal 6 karakter (huruf/angka, tanpa spasi)";
    if (form.pin !== form.pinConfirm)
      e.pinConfirm = "Konfirmasi kata sandi tidak cocok";
    if (!form.acceptedTerms)
      e.acceptedTerms =
        "Anda wajib menyetujui Syarat & Ketentuan serta Kebijakan Privasi";
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function startCooldown() {
    setResendCooldown(60);
    if (cooldownRef.current) clearInterval(cooldownRef.current);
    cooldownRef.current = setInterval(() => {
      setResendCooldown((prev) => {
        if (prev <= 1) {
          clearInterval(cooldownRef.current!);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  }

  function handleFormChange(field: keyof FormValues, value: string | boolean) {
    setForm((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, [field]: undefined }));
  }

  async function handleRequestOtp() {
    if (!validate()) return;
    startTransition(async () => {
      const fd = new FormData();
      fd.set("name", form.name.trim());
      fd.set("phone", form.phone.trim());
      fd.set("email", form.email.trim());
      fd.set("segment", form.segment);
      fd.set("pin", form.pin);
      fd.set("waOptIn", String(form.waOptIn));
      fd.set("acceptedTerms", String(form.acceptedTerms));
      if (selectedBrandId) fd.set("brandId", selectedBrandId);
      if (selectedBranchId) fd.set("branchId", selectedBranchId);

      const result = await requestMemberOtp(fd);
      if (!result.success) {
        setErrors({ general: result.error });
        return;
      }

      setOtpState({
        phone: result.phone!,
        simulatedOtp: result.simulatedOtp,
        formValues: { ...form },
      });
      setOtpInput("");
      setStep("otp");
      startCooldown();
      toast.success(`OTP dikirim ke ${result.phone}`);
    });
  }

  async function handleVerifyAndRegister() {
    if (!otpState) return;
    if (otpInput.trim().length !== 6) {
      toast.error("Masukkan 6 digit kode OTP");
      return;
    }
    startTransition(async () => {
      const v = otpState.formValues;
      const fd = new FormData();
      fd.set("name", v.name.trim());
      fd.set("phone", otpState.phone);
      fd.set("email", v.email.trim());
      fd.set("segment", v.segment);
      fd.set("pin", v.pin);
      fd.set("waOptIn", String(v.waOptIn));
      fd.set("acceptedTerms", String(v.acceptedTerms));
      fd.set("otp", otpInput.trim());
      if (selectedBrandId) fd.set("brandId", selectedBrandId);
      if (selectedBranchId) fd.set("branchId", selectedBranchId);

      const result = await verifyOtpAndRegister(fd);
      if (!result.success) {
        toast.error(result.error || "Verifikasi gagal");
        return;
      }

      setBonusPoints(result.bonusPoints ?? 10);
      setStep("success");
    });
  }

  async function handleResend() {
    if (!otpState || resendCooldown > 0) return;
    startTransition(async () => {
      const v = otpState.formValues;
      const fd = new FormData();
      fd.set("name", v.name.trim());
      fd.set("phone", otpState.phone);
      fd.set("email", v.email.trim());
      fd.set("segment", v.segment);
      fd.set("pin", v.pin);
      fd.set("waOptIn", String(v.waOptIn));
      fd.set("acceptedTerms", String(v.acceptedTerms));
      if (selectedBrandId) fd.set("brandId", selectedBrandId);
      if (selectedBranchId) fd.set("branchId", selectedBranchId);
      const result = await requestMemberOtp(fd);
      if (result.success) {
        setOtpState((prev) =>
          prev ? { ...prev, simulatedOtp: result.simulatedOtp } : prev
        );
        startCooldown();
        toast.success("Kode OTP baru telah dikirim");
      } else {
        toast.error(result.error || "Gagal kirim ulang OTP");
      }
    });
  }

  if (step === "success") {
    return (
      <AuthSplitShell
        variant="member"
        heroTitle="Selamat datang di program poin kami"
        heroSubtitle="Kartu member digital Anda sudah aktif dan siap digunakan saat bertransaksi di kasir."
        brandName={displayBrandName}
        logoUrl={displayLogo}
        brandColor={activeBrand?.primaryColor}
        formTitle="Selamat Bergabung!"
        formSubtitle="Pendaftaran member Anda berhasil diselesaikan"
      >
        <div className="flex flex-col items-center text-center py-2">
          <div className="w-16 h-16 rounded-full bg-[var(--mint)] text-[var(--brand)] flex items-center justify-center mb-4">
            <PartyPopper className="w-8 h-8" />
          </div>
          <p className="text-[13px] text-[var(--mut)] mb-4 leading-relaxed">
            Anda mendapatkan bonus sambutan:
          </p>
          <div className="bg-[var(--mint)] border border-[var(--brand)]/20 rounded-[14px] px-5 py-3 mb-6">
            <span className="text-[24px] font-bold tabular-nums text-[var(--brand)]">
              +{bonusPoints} Poin
            </span>
          </div>
          <button
            type="button"
            onClick={() => router.push("/member/beranda")}
            className="w-full bg-[var(--btn)] text-white rounded-[12px] py-3.5 text-[14px] font-semibold shadow-sm hover:opacity-95 active:scale-[0.99] transition-all cursor-pointer"
          >
            Buka Kartu Member →
          </button>
        </div>
      </AuthSplitShell>
    );
  }

  if (step === "otp") {
    return (
      <AuthSplitShell
        variant="member"
        heroTitle="Satu langkah lagi menuju poin pertama"
        heroSubtitle="Kami memastikan nomor WhatsApp Anda terhubung aman untuk pengiriman poin dan info promo."
        brandName={displayBrandName}
        logoUrl={displayLogo}
        brandColor={activeBrand?.primaryColor}
        formTitle="Verifikasi OTP"
        formSubtitle={`Masukkan kode yang dikirim ke ${otpState?.phone ?? ""}`}
      >
        {/* Banner Mode Simulasi */}
        {otpState?.simulatedOtp && (
          <div className="bg-[var(--warnbg)] border border-[var(--warn)]/30 rounded-[14px] p-3.5 mb-4">
            <p className="text-[11px] font-semibold text-[var(--warn)] mb-0.5">
              Mode Uji (Simulasi OTP)
            </p>
            <p className="text-[13px] text-[var(--ink)]">
              Kode OTP Anda:{" "}
              <span className="font-mono font-bold text-[16px] tracking-widest text-[var(--brand)]">
                {otpState.simulatedOtp}
              </span>
            </p>
          </div>
        )}

        <div className="space-y-4">
          <div>
            <label
              htmlFor="otp-input"
              className="block text-[12.5px] font-medium text-[var(--ink)] mb-1.5 text-center"
            >
              Kode OTP (6 Digit)
            </label>
            <input
              id="otp-input"
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={otpInput}
              onChange={(e) =>
                setOtpInput(e.target.value.replace(/\D/g, "").slice(0, 6))
              }
              placeholder="••••••"
              className="w-full border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[14px] px-4 py-3 text-center text-[22px] tracking-[0.4em] font-mono font-bold focus:outline-none focus:bg-[var(--card)] focus:border-[var(--brand)] focus-visible:ring-2 focus-visible:ring-[var(--brand)]/25"
            />
          </div>

          <button
            type="button"
            onClick={handleVerifyAndRegister}
            disabled={isPending || otpInput.length !== 6}
            className="w-full bg-[var(--btn)] text-white rounded-[12px] py-3.5 text-[14px] font-semibold shadow-sm hover:opacity-95 active:scale-[0.99] transition-all disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
          >
            {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
            Verifikasi &amp; Selesai
          </button>

          <button
            type="button"
            onClick={handleResend}
            disabled={resendCooldown > 0 || isPending}
            className="w-full text-[var(--brand)] text-[12.5px] font-semibold py-2 disabled:text-[var(--mut)] cursor-pointer"
          >
            {resendCooldown > 0
              ? `Kirim ulang dalam ${resendCooldown}s`
              : "Kirim ulang kode OTP"}
          </button>

          <button
            type="button"
            onClick={() => setStep("form")}
            className="w-full text-[var(--mut)] hover:text-[var(--ink)] text-[12.5px] font-medium py-1 cursor-pointer"
          >
            ← Ubah nomor atau data
          </button>
        </div>
      </AuthSplitShell>
    );
  }

  // Step: form
  return (
    <AuthSplitShell
      variant="member"
      heroTitle="Gabung dan nikmati reward spesial"
      heroSubtitle="Daftar sekali untuk mengumpulkan poin di setiap transaksi, naik level, dan tukar voucher eksklusif."
      brandName={displayBrandName}
      logoUrl={displayLogo}
      brandColor={activeBrand?.primaryColor}
      formTitle="Daftar Member Baru"
      formSubtitle={
        activeBranch ? `Outlet ${activeBranch.name}` : "Lengkapi data diri Anda"
      }
      footer={
        <div>
          <div className="relative flex items-center justify-center my-4">
            <span className="w-full border-t border-[var(--line)]" />
            <span className="px-3 text-[12px] text-[var(--mut)] bg-[var(--card)] whitespace-nowrap">
              Sudah punya akun?
            </span>
            <span className="w-full border-t border-[var(--line)]" />
          </div>
          <Link
            href="/member/login"
            className="w-full inline-flex items-center justify-center gap-2 border border-[var(--line)] bg-[var(--card)] hover:bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3 py-2.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]/25"
          >
            <LogIn size={15} className="text-[var(--brand)] shrink-0" />
            <span>Masuk ke Portal Member</span>
          </Link>
        </div>
      }
    >
      {errors.general && (
        <div
          role="alert"
          className="bg-[var(--badbg)] border border-[var(--bad)]/20 rounded-[12px] p-3 mb-4 text-[12.5px] font-medium text-[var(--bad)]"
        >
          {errors.general}
        </div>
      )}

      <div className="space-y-3.5">
        {brands.length > 1 && (
          <div>
            <label
              htmlFor="reg-brand"
              className="block text-[12px] font-medium text-[var(--ink)] mb-1"
            >
              Brand
            </label>
            <select
              id="reg-brand"
              value={selectedBrandId}
              onChange={(e) => {
                const nextBrandId = e.target.value;
                setSelectedBrandId(nextBrandId);
                const nextBrand = brands.find((b) => b.id === nextBrandId);
                setSelectedBranchId(nextBrand?.branches[0]?.id ?? "");
              }}
              className={`${INPUT_BASE} border-[var(--line)] focus:border-[var(--brand)]`}
            >
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {activeBranches.length > 1 && (
          <div>
            <label
              htmlFor="reg-branch"
              className="block text-[12px] font-medium text-[var(--ink)] mb-1"
            >
              Outlet
            </label>
            <select
              id="reg-branch"
              value={selectedBranchId}
              onChange={(e) => setSelectedBranchId(e.target.value)}
              className={`${INPUT_BASE} border-[var(--line)] focus:border-[var(--brand)]`}
            >
              {activeBranches.map((br) => (
                <option key={br.id} value={br.id}>
                  {br.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Nama */}
        <div>
          <label
            htmlFor="member-reg-name"
            className="block text-[12px] font-medium text-[var(--ink)] mb-1"
          >
            Nama Lengkap *
          </label>
          <input
            id="member-reg-name"
            type="text"
            value={form.name}
            onChange={(e) => handleFormChange("name", e.target.value)}
            placeholder="Masukkan nama Anda"
            className={`${INPUT_BASE} ${
              errors.name
                ? "border-[var(--bad)]"
                : "border-[var(--line)] focus:border-[var(--brand)]"
            }`}
          />
          {errors.name && (
            <p className="text-[11px] text-[var(--bad)] mt-1 font-medium">
              {errors.name}
            </p>
          )}
        </div>

        {/* HP */}
        <div>
          <label
            htmlFor="member-reg-phone"
            className="block text-[12px] font-medium text-[var(--ink)] mb-1"
          >
            Nomor WhatsApp *
          </label>
          <input
            id="member-reg-phone"
            type="tel"
            inputMode="numeric"
            value={form.phone}
            onChange={(e) => handleFormChange("phone", e.target.value)}
            placeholder="08xx atau 62xx"
            className={`${INPUT_BASE} ${
              errors.phone
                ? "border-[var(--bad)]"
                : "border-[var(--line)] focus:border-[var(--brand)]"
            }`}
          />
          {errors.phone && (
            <p className="text-[11px] text-[var(--bad)] mt-1 font-medium">
              {errors.phone}
            </p>
          )}
        </div>

        {/* Kategori Status */}
        <div>
          <span
            id="segment-label"
            className="block text-[12px] font-medium text-[var(--ink)] mb-1.5"
          >
            Status / Kategori *
          </span>
          <div
            role="radiogroup"
            aria-labelledby="segment-label"
            className="grid grid-cols-2 gap-2"
          >
            {SEGMENT_OPTIONS.map((opt) => {
              const selected = form.segment === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => handleFormChange("segment", opt.value)}
                  className={`rounded-[12px] px-3.5 py-2.5 text-[13px] font-medium border text-left transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]/30 ${
                    selected
                      ? "border-[var(--brand)] bg-[var(--mint)] text-[var(--brand)] font-semibold"
                      : errors.segment
                      ? "border-[var(--bad)] bg-[var(--in)] text-[var(--ink)]"
                      : "border-[var(--line)] bg-[var(--in)] text-[var(--ink)] hover:border-[var(--brand)]/50"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          {errors.segment && (
            <p className="text-[11px] text-[var(--bad)] mt-1 font-medium">
              {errors.segment}
            </p>
          )}
        </div>

        {/* Email */}
        <div>
          <label
            htmlFor="member-reg-email"
            className="block text-[12px] font-medium text-[var(--ink)] mb-1"
          >
            Alamat Email *
          </label>
          <input
            id="member-reg-email"
            type="email"
            value={form.email}
            onChange={(e) => handleFormChange("email", e.target.value)}
            placeholder="email@contoh.com"
            className={`${INPUT_BASE} ${
              errors.email
                ? "border-[var(--bad)]"
                : "border-[var(--line)] focus:border-[var(--brand)]"
            }`}
          />
          <p className="text-[11px] text-[var(--mut)] mt-1 leading-snug">
            Wajib diisi dengan email aktif untuk verifikasi jika lupa kata sandi.
          </p>
          {errors.email && (
            <p className="text-[11px] text-[var(--bad)] mt-1 font-medium">
              {errors.email}
            </p>
          )}
        </div>

        {/* Kata Sandi & Konfirmasi */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="member-reg-pin"
              className="block text-[12px] font-medium text-[var(--ink)] mb-1"
            >
              Kata Sandi *
            </label>
            <div className="relative">
              <input
                id="member-reg-pin"
                type={showPin ? "text" : "password"}
                autoComplete="new-password"
                maxLength={64}
                value={form.pin}
                onChange={(e) =>
                  handleFormChange("pin", e.target.value.replace(/\s/g, ""))
                }
                placeholder="Min. 6 karakter"
                className={`${INPUT_BASE} pr-10 ${
                  errors.pin
                    ? "border-[var(--bad)]"
                    : "border-[var(--line)] focus:border-[var(--brand)]"
                }`}
              />
              <button
                type="button"
                onClick={() => setShowPin(!showPin)}
                aria-label={showPin ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                className="absolute right-1 top-1/2 -translate-y-1/2 w-9 h-9 rounded-[9px] flex items-center justify-center text-[var(--mut)] hover:text-[var(--ink)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]/30"
              >
                {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {errors.pin && (
              <p className="text-[11px] text-[var(--bad)] mt-1 font-medium">
                {errors.pin}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="member-reg-pin-confirm"
              className="block text-[12px] font-medium text-[var(--ink)] mb-1"
            >
              Konfirmasi Sandi *
            </label>
            <input
              id="member-reg-pin-confirm"
              type={showPin ? "text" : "password"}
              autoComplete="new-password"
              maxLength={64}
              value={form.pinConfirm}
              onChange={(e) =>
                handleFormChange(
                  "pinConfirm",
                  e.target.value.replace(/\s/g, "")
                )
              }
              placeholder="Ulangi sandi"
              className={`${INPUT_BASE} ${
                errors.pinConfirm
                  ? "border-[var(--bad)]"
                  : "border-[var(--line)] focus:border-[var(--brand)]"
              }`}
            />
            {errors.pinConfirm && (
              <p className="text-[11px] text-[var(--bad)] mt-1 font-medium">
                {errors.pinConfirm}
              </p>
            )}
          </div>
        </div>

        {/* WhatsApp opt-in */}
        <label className="flex items-start gap-2.5 cursor-pointer py-0.5">
          <input
            type="checkbox"
            checked={form.waOptIn}
            onChange={(e) => handleFormChange("waOptIn", e.target.checked)}
            className="mt-0.5 w-4 h-4 rounded-[4px] accent-[var(--brand)] shrink-0"
          />
          <span className="text-[12px] text-[var(--mut)] leading-snug">
            Kirim info poin &amp; penawaran spesial lewat WhatsApp
          </span>
        </label>

        {/* Persetujuan Syarat & Privasi (FR24 - Wajib) */}
        <div>
          <label className="flex items-start gap-2.5 cursor-pointer py-0.5">
            <input
              type="checkbox"
              checked={form.acceptedTerms}
              onChange={(e) =>
                handleFormChange("acceptedTerms", e.target.checked)
              }
              className="mt-0.5 w-4 h-4 rounded-[4px] accent-[var(--brand)] shrink-0"
            />
            <span className="text-[12px] text-[var(--ink)] leading-snug">
              Saya menyetujui{" "}
              <Link
                href="/member/kebijakan"
                target="_blank"
                className="text-[var(--brand)] font-semibold underline"
              >
                Syarat &amp; Ketentuan Program Poin dan Kebijakan Privasi
              </Link>{" "}
              *
            </span>
          </label>
          {errors.acceptedTerms && (
            <p className="text-[11px] text-[var(--bad)] mt-1 font-medium">
              {errors.acceptedTerms}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={handleRequestOtp}
          disabled={isPending}
          className="w-full bg-[var(--btn)] text-white rounded-[12px] py-3.5 text-[14px] font-semibold shadow-sm hover:opacity-95 active:scale-[0.99] transition-all disabled:opacity-50 flex items-center justify-center gap-2 mt-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]/35"
        >
          {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
          Lanjutkan ke Verifikasi
        </button>
      </div>
    </AuthSplitShell>
  );
}
