"use client";

import { useState, useTransition, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import {
  requestMemberOtp,
  verifyOtpAndRegister,
  getActivePortalBrands,
} from "@/app/actions/member-portal";
import { toast } from "sonner";
import { Eye, EyeOff, Loader2, PartyPopper } from "lucide-react";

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
      <div className="flex flex-col items-center justify-center min-h-screen px-6 py-8 text-center">
        <div className="bg-[var(--card)] border border-[var(--line)] rounded-[24px] p-7 shadow-sm max-w-xs w-full flex flex-col items-center">
          <div className="w-16 h-16 rounded-full bg-[var(--mint)] text-[var(--brand)] flex items-center justify-center mb-4">
            <PartyPopper className="w-8 h-8" />
          </div>
          <h1 className="text-[20px] font-extrabold text-[var(--ink)] mb-2">
            Selamat Bergabung!
          </h1>
          <p className="text-[13px] text-[var(--mut)] mb-4 leading-relaxed">
            Pendaftaran berhasil! Anda mendapatkan bonus sambutan:
          </p>
          <div className="bg-[var(--mint)] border border-[var(--brand)]/20 rounded-[14px] px-4 py-2.5 mb-6">
            <span className="text-[22px] font-black text-[var(--brand)]">
              +{bonusPoints} Poin
            </span>
          </div>
          <button
            type="button"
            onClick={() => router.push("/member/beranda")}
            className="w-full bg-[var(--btn)] text-white rounded-[12px] py-3 text-[14px] font-bold shadow-xs hover:opacity-95 active:scale-[0.99] transition-all cursor-pointer"
          >
            Buka Kartu Member →
          </button>
        </div>
      </div>
    );
  }

  if (step === "otp") {
    return (
      <div className="flex flex-col min-h-screen px-5 py-8 justify-center">
        <div className="flex flex-col items-center mb-6">
          <div className="w-20 h-20 rounded-[18px] bg-white p-1 border border-[var(--line)] shadow-sm flex items-center justify-center overflow-hidden">
            <Image
              src="/logo.png"
              alt="Logo Kopi Nuri"
              width={74}
              height={74}
              className="w-full h-full object-contain scale-105"
            />
          </div>
        </div>

        <div className="bg-[var(--card)] border border-[var(--line)] rounded-[22px] p-6 shadow-sm">
          <h2 className="text-[17px] font-extrabold text-[var(--ink)] mb-1">
            Verifikasi OTP
          </h2>
          <p className="text-[12.5px] text-[var(--mut)] mb-4">
            Masukkan kode yang dikirim ke <b>{otpState?.phone}</b>
          </p>

          {/* Banner Mode Simulasi */}
          {otpState?.simulatedOtp && (
            <div className="bg-[var(--warnbg)] border border-[var(--warn)]/30 rounded-[14px] p-3.5 mb-4">
              <p className="text-[11px] font-bold text-[var(--warn)] mb-0.5">
                🔧 Mode Uji (Simulasi OTP)
              </p>
              <p className="text-[13px] text-[var(--ink)]">
                Kode OTP Anda:{" "}
                <span className="font-mono font-black text-[16px] tracking-widest text-[var(--brand)]">
                  {otpState.simulatedOtp}
                </span>
              </p>
            </div>
          )}

          <div className="space-y-4">
            <div>
              <label className="block text-[12px] font-bold text-[var(--ink)] mb-1.5 text-center">
                Kode OTP (6 Digit)
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={otpInput}
                onChange={(e) =>
                  setOtpInput(e.target.value.replace(/\D/g, "").slice(0, 6))
                }
                placeholder="••••••"
                className="w-full border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[14px] px-4 py-3 text-center text-[22px] tracking-[0.4em] font-mono font-extrabold focus:outline-none focus:border-[var(--brand)]"
              />
            </div>

            <button
              type="button"
              onClick={handleVerifyAndRegister}
              disabled={isPending || otpInput.length !== 6}
              className="w-full bg-[var(--btn)] text-white rounded-[12px] py-3 text-[14px] font-bold shadow-xs hover:opacity-95 active:scale-[0.99] transition-all disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
            >
              {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
              Verifikasi & Selesai
            </button>

            <button
              type="button"
              onClick={handleResend}
              disabled={resendCooldown > 0 || isPending}
              className="w-full text-[var(--brand)] text-[12.5px] font-bold py-2 disabled:text-[var(--mut)] cursor-pointer"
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
        </div>
      </div>
    );
  }

  // Step: form
  return (
    <div className="flex flex-col min-h-screen px-5 py-8 justify-center">
      <div className="flex flex-col items-center mb-6">
        <div className="w-20 h-20 rounded-[18px] bg-white p-1 border border-[var(--line)] shadow-sm flex items-center justify-center overflow-hidden">
          {displayLogo ? (
            <Image
              src={displayLogo}
              alt={`Logo ${displayBrandName}`}
              width={74}
              height={74}
              className="w-full h-full object-contain scale-105"
            />
          ) : (
            <div
              className="w-full h-full rounded-[14px] flex items-center justify-center text-white font-black text-xl"
              style={{ backgroundColor: activeBrand?.primaryColor || "#334155" }}
            >
              {displayBrandName.slice(0, 2).toUpperCase()}
            </div>
          )}
        </div>
        <h1 className="text-[19px] font-extrabold text-[var(--ink)] mt-3 tracking-tight">
          Daftar Member Baru
        </h1>
        <p className="text-[12px] text-[var(--mut)] text-center">
          {displayBrandName}
          {activeBranch ? ` — Outlet ${activeBranch.name}` : ""}
        </p>
      </div>

      <div className="bg-[var(--card)] border border-[var(--line)] rounded-[22px] p-6 shadow-sm">
        {errors.general && (
          <div className="bg-[var(--badbg)] border border-[var(--bad)]/20 rounded-[12px] p-3 mb-4 text-[12.5px] font-semibold text-[var(--bad)]">
            {errors.general}
          </div>
        )}

        <div className="space-y-3.5">
          {brands.length > 1 && (
            <div>
              <label className="block text-[12px] font-bold text-[var(--ink)] mb-1">
                Brand
              </label>
              <select
                value={selectedBrandId}
                onChange={(e) => {
                  const nextBrandId = e.target.value;
                  setSelectedBrandId(nextBrandId);
                  const nextBrand = brands.find((b) => b.id === nextBrandId);
                  setSelectedBranchId(nextBrand?.branches[0]?.id ?? "");
                }}
                className="w-full border border-[var(--line)] rounded-[12px] px-3.5 py-2.5 text-[13.5px] bg-[var(--in)] text-[var(--ink)] focus:outline-none focus:border-[var(--brand)]"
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
              <label className="block text-[12px] font-bold text-[var(--ink)] mb-1">
                Outlet
              </label>
              <select
                value={selectedBranchId}
                onChange={(e) => setSelectedBranchId(e.target.value)}
                className="w-full border border-[var(--line)] rounded-[12px] px-3.5 py-2.5 text-[13.5px] bg-[var(--in)] text-[var(--ink)] focus:outline-none focus:border-[var(--brand)]"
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
            <label className="block text-[12px] font-bold text-[var(--ink)] mb-1">
              Nama Lengkap *
            </label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => handleFormChange("name", e.target.value)}
              placeholder="Masukkan nama Anda"
              className={`w-full border rounded-[12px] px-3.5 py-2.5 text-[13.5px] bg-[var(--in)] text-[var(--ink)] focus:outline-none ${
                errors.name
                  ? "border-[var(--bad)]"
                  : "border-[var(--line)] focus:border-[var(--brand)]"
              }`}
            />
            {errors.name && (
              <p className="text-[11px] text-[var(--bad)] mt-1 font-semibold">
                {errors.name}
              </p>
            )}
          </div>

          {/* HP */}
          <div>
            <label className="block text-[12px] font-bold text-[var(--ink)] mb-1">
              Nomor WhatsApp *
            </label>
            <input
              type="tel"
              inputMode="numeric"
              value={form.phone}
              onChange={(e) => handleFormChange("phone", e.target.value)}
              placeholder="08xx atau 62xx"
              className={`w-full border rounded-[12px] px-3.5 py-2.5 text-[13.5px] bg-[var(--in)] text-[var(--ink)] focus:outline-none ${
                errors.phone
                  ? "border-[var(--bad)]"
                  : "border-[var(--line)] focus:border-[var(--brand)]"
              }`}
            />
            {errors.phone && (
              <p className="text-[11px] text-[var(--bad)] mt-1 font-semibold">
                {errors.phone}
              </p>
            )}
          </div>

          {/* Kategori Status */}
          <div>
            <span
              id="segment-label"
              className="block text-[12px] font-bold text-[var(--ink)] mb-1.5"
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
                    className={`rounded-[12px] px-3.5 py-2.5 text-[13px] font-bold border text-left transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] ${
                      selected
                        ? "border-[var(--brand)] bg-[var(--mint)] text-[var(--brand)]"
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
              <p className="text-[11px] text-[var(--bad)] mt-1 font-semibold">
                {errors.segment}
              </p>
            )}
          </div>

          {/* Email */}
          <div>
            <label className="block text-[12px] font-bold text-[var(--ink)] mb-1">
              Alamat Email *
            </label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => handleFormChange("email", e.target.value)}
              placeholder="email@contoh.com"
              className={`w-full border rounded-[12px] px-3.5 py-2.5 text-[13.5px] bg-[var(--in)] text-[var(--ink)] focus:outline-none ${
                errors.email
                  ? "border-[var(--bad)]"
                  : "border-[var(--line)] focus:border-[var(--brand)]"
              }`}
            />
            <p className="text-[11px] text-[var(--mut)] mt-1">
              Wajib diisi dengan email aktif untuk verifikasi jika lupa kata sandi.
            </p>
            {errors.email && (
              <p className="text-[11px] text-[var(--bad)] mt-1 font-semibold">
                {errors.email}
              </p>
            )}
          </div>

          {/* Kata Sandi */}
          <div>
            <label className="block text-[12px] font-bold text-[var(--ink)] mb-1">
              Kata Sandi (min. 6 karakter, huruf/angka) *
            </label>
            <div className="relative">
              <input
                type={showPin ? "text" : "password"}
                autoComplete="new-password"
                maxLength={64}
                value={form.pin}
                onChange={(e) =>
                  handleFormChange("pin", e.target.value.replace(/\s/g, ""))
                }
                placeholder="Minimal 6 karakter (huruf atau angka)"
                className={`w-full border rounded-[12px] px-3.5 py-2.5 pr-12 text-[13.5px] bg-[var(--in)] text-[var(--ink)] focus:outline-none ${
                  errors.pin
                    ? "border-[var(--bad)]"
                    : "border-[var(--line)] focus:border-[var(--brand)]"
                }`}
              />
              <button
                type="button"
                onClick={() => setShowPin(!showPin)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--mut)] hover:text-[var(--ink)]"
              >
                {showPin ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
            {errors.pin && (
              <p className="text-[11px] text-[var(--bad)] mt-1 font-semibold">
                {errors.pin}
              </p>
            )}
          </div>

          {/* Konfirmasi Kata Sandi */}
          <div>
            <label className="block text-[12px] font-bold text-[var(--ink)] mb-1">
              Konfirmasi Kata Sandi *
            </label>
            <input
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
              placeholder="Ulangi kata sandi"
              className={`w-full border rounded-[12px] px-3.5 py-2.5 text-[13.5px] bg-[var(--in)] text-[var(--ink)] focus:outline-none ${
                errors.pinConfirm
                  ? "border-[var(--bad)]"
                  : "border-[var(--line)] focus:border-[var(--brand)]"
              }`}
            />
            {errors.pinConfirm && (
              <p className="text-[11px] text-[var(--bad)] mt-1 font-semibold">
                {errors.pinConfirm}
              </p>
            )}
          </div>

          {/* WhatsApp opt-in */}
          <label className="flex items-start gap-2.5 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={form.waOptIn}
              onChange={(e) => handleFormChange("waOptIn", e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded-[4px] accent-[var(--brand)]"
            />
            <span className="text-[12px] text-[var(--mut)] leading-snug">
              Kirim info poin & penawaran spesial lewat WhatsApp
            </span>
          </label>

          {/* Persetujuan Syarat & Privasi (FR24 - Wajib) */}
          <div className="pt-0.5">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={form.acceptedTerms}
                onChange={(e) =>
                  handleFormChange("acceptedTerms", e.target.checked)
                }
                className="mt-0.5 w-4 h-4 rounded-[4px] accent-[var(--brand)]"
              />
              <span className="text-[12px] text-[var(--ink)] leading-snug">
                Saya menyetujui{" "}
                <Link
                  href="/member/kebijakan"
                  target="_blank"
                  className="text-[var(--brand)] font-bold underline"
                >
                  Syarat &amp; Ketentuan Program Poin dan Kebijakan Privasi
                </Link>{" "}
                *
              </span>
            </label>
            {errors.acceptedTerms && (
              <p className="text-[11px] text-[var(--bad)] mt-1 font-semibold">
                {errors.acceptedTerms}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={handleRequestOtp}
            disabled={isPending}
            className="w-full bg-[var(--btn)] text-white rounded-[12px] py-3 text-[14px] font-bold shadow-xs hover:opacity-95 active:scale-[0.99] transition-all disabled:opacity-50 flex items-center justify-center gap-2 mt-2 cursor-pointer"
          >
            {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
            Lanjutkan ke Verifikasi
          </button>
        </div>
      </div>

      <p className="text-center text-[13px] text-[var(--mut)] mt-6">
        Sudah punya akun member?{" "}
        <Link
          href="/member/login"
          className="text-[var(--brand)] font-bold hover:underline"
        >
          Masuk di sini
        </Link>
      </p>
    </div>
  );
}
