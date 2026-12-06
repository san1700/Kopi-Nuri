"use client";

import { useState, useTransition, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  getActivePortalBrands,
  requestPasswordResetOtp,
  verifyEmailOtpAndResetPassword,
} from "@/app/actions/member-portal";
import { toast } from "sonner";
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Mail,
} from "lucide-react";

interface PortalBrand {
  id: string;
  slug: string;
  name: string;
  logoUrl: string | null;
}

type Step = "request" | "verify" | "done";

export default function LupaSandiPage() {
  const [step, setStep] = useState<Step>("request");
  const [isPending, startTransition] = useTransition();
  const [brands, setBrands] = useState<PortalBrand[]>([]);
  const [selectedBrandId, setSelectedBrandId] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [maskedEmail, setMaskedEmail] = useState("");
  const [simulatedOtp, setSimulatedOtp] = useState<string | undefined>();
  const [otp, setOtp] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    getActivePortalBrands()
      .then((list) => {
        if (!mounted || list.length === 0) return;
        setBrands(list);
        const preferred =
          list.find((b) => b.slug === "kopi-nuri-indonesia") ?? list[0];
        setSelectedBrandId(preferred.id);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const activeBrand = brands.find((b) => b.id === selectedBrandId) ?? brands[0];
  const displayLogo = activeBrand ? activeBrand.logoUrl : "/logo.png";

  function handleRequestCode() {
    setError(null);
    if (!phone.trim() || !email.trim()) {
      setError("Nomor WhatsApp dan alamat email terdaftar wajib diisi");
      return;
    }

    startTransition(async () => {
      const fd = new FormData();
      fd.set("phone", phone.trim());
      fd.set("email", email.trim());
      if (selectedBrandId) fd.set("brandId", selectedBrandId);

      const res = await requestPasswordResetOtp(fd);
      if (!res.success) {
        setError(res.error || "Gagal mengirim kode verifikasi");
        return;
      }

      setMaskedEmail(res.maskedEmail || email.trim());
      setSimulatedOtp(res.simulatedOtp);
      setOtp("");
      setStep("verify");
      toast.success(res.message || "Kode verifikasi dikirim ke email Anda");
    });
  }

  function handleResetPassword() {
    setError(null);
    if (otp.trim().length !== 6) {
      setError("Masukkan 6 digit kode verifikasi dari email");
      return;
    }
    if (newPin.length < 6 || /\s/.test(newPin)) {
      setError("Kata sandi baru minimal 6 karakter (huruf/angka, tanpa spasi)");
      return;
    }
    if (newPin !== confirmPin) {
      setError("Konfirmasi kata sandi baru tidak cocok");
      return;
    }

    startTransition(async () => {
      const fd = new FormData();
      fd.set("phone", phone.trim());
      fd.set("email", email.trim());
      fd.set("otp", otp.trim());
      fd.set("newPin", newPin);
      if (selectedBrandId) fd.set("brandId", selectedBrandId);

      const res = await verifyEmailOtpAndResetPassword(fd);
      if (!res.success) {
        setError(res.error || "Gagal mengatur ulang kata sandi");
        return;
      }

      setStep("done");
      toast.success("Kata sandi berhasil diperbarui");
    });
  }

  if (step === "done") {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-6 py-10 text-center">
        <div className="w-16 h-16 rounded-full bg-[var(--mint)] flex items-center justify-center mb-4">
          <CheckCircle2 className="w-8 h-8 text-[var(--brand)]" />
        </div>
        <h1 className="text-[20px] font-extrabold text-[var(--ink)]">
          Kata Sandi Berhasil Diubah
        </h1>
        <p className="text-[13px] text-[var(--mut)] mt-2 max-w-xs leading-relaxed">
          Silakan masuk ke portal member menggunakan Nomor WhatsApp dan kata sandi
          baru Anda.
        </p>
        <Link
          href="/member/login"
          className="mt-6 w-full max-w-xs bg-[var(--btn)] text-white rounded-[12px] py-3 text-[14px] font-bold shadow-xs hover:opacity-95 transition-opacity text-center"
        >
          Masuk ke Portal Member
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col justify-center px-5 py-8">
      <div className="mb-4">
        <Link
          href="/member/login"
          className="inline-flex items-center gap-1.5 text-[13px] font-bold text-[var(--brand)] hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          Kembali ke Login
        </Link>
      </div>

      <div className="flex flex-col items-center text-center mb-6">
        <div className="w-16 h-16 rounded-[18px] bg-white border border-[var(--line)] shadow-xs flex items-center justify-center overflow-hidden p-1 mb-3">
          {displayLogo ? (
            <Image
              src={displayLogo}
              alt={activeBrand?.name || "Kopi Nuri"}
              width={56}
              height={56}
              className="w-full h-full object-contain"
            />
          ) : (
            <span className="text-[18px] font-extrabold text-[var(--brand)]">
              {(activeBrand?.name || "KN").slice(0, 2).toUpperCase()}
            </span>
          )}
        </div>
        <h1 className="text-[20px] font-extrabold text-[var(--ink)]">
          Lupa Kata Sandi
        </h1>
        <p className="text-[12.5px] text-[var(--mut)] mt-1 max-w-xs">
          {step === "request"
            ? "Masukkan nomor WhatsApp & email terdaftar untuk menerima kode verifikasi"
            : `Masukkan kode 6 digit yang dikirim ke ${maskedEmail}`}
        </p>
      </div>

      <div className="bg-[var(--card)] border border-[var(--line)] rounded-[22px] p-5 shadow-xs space-y-4">
        {error && (
          <div className="p-3 bg-[var(--badbg)] text-[var(--bad)] rounded-[12px] text-[12px] font-semibold">
            {error}
          </div>
        )}

        {step === "request" ? (
          <>
            {brands.length > 1 && (
              <div>
                <label className="block text-[12px] font-bold text-[var(--ink)] mb-1">
                  Brand Member
                </label>
                <select
                  value={selectedBrandId}
                  onChange={(e) => setSelectedBrandId(e.target.value)}
                  className="w-full border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px] focus:outline-none focus:border-[var(--brand)]"
                >
                  {brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-[12px] font-bold text-[var(--ink)] mb-1">
                Nomor WhatsApp Terdaftar *
              </label>
              <input
                type="tel"
                inputMode="numeric"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="08xx atau 62xx"
                className="w-full border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px] focus:outline-none focus:border-[var(--brand)]"
              />
            </div>

            <div>
              <label className="block text-[12px] font-bold text-[var(--ink)] mb-1">
                Alamat Email Terdaftar *
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[var(--mut)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="email@contoh.com"
                  className="w-full border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] pl-10 pr-3.5 py-2.5 text-[14px] focus:outline-none focus:border-[var(--brand)]"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={handleRequestCode}
              disabled={isPending}
              className="w-full bg-[var(--btn)] text-white rounded-[12px] py-3 text-[14px] font-bold shadow-xs hover:opacity-95 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
            >
              {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
              Kirim Kode Verifikasi ke Email
            </button>
          </>
        ) : (
          <>
            {simulatedOtp && (
              <div className="p-3 bg-[var(--warnbg)] text-[var(--warn)] rounded-[12px] text-[12px] font-semibold text-center">
                Mode Simulasi Email: Kode Verifikasi Anda adalah{" "}
                <strong className="font-mono text-[15px] tracking-widest">
                  {simulatedOtp}
                </strong>
              </div>
            )}

            <div>
              <label className="block text-[12px] font-bold text-[var(--ink)] mb-1">
                Kode Verifikasi Email (6 digit) *
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={otp}
                onChange={(e) =>
                  setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))
                }
                placeholder="••••••"
                className="w-full border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-4 py-3 text-center text-[20px] font-mono font-bold tracking-[0.4em] focus:outline-none focus:border-[var(--brand)]"
              />
            </div>

            <div>
              <label className="block text-[12px] font-bold text-[var(--ink)] mb-1">
                Kata Sandi Baru (min. 6 karakter, huruf/angka) *
              </label>
              <div className="relative">
                <input
                  type={showPin ? "text" : "password"}
                  autoComplete="new-password"
                  maxLength={64}
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value.replace(/\s/g, ""))}
                  placeholder="Minimal 6 karakter"
                  className="w-full border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 pr-12 text-[14px] focus:outline-none focus:border-[var(--brand)]"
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
            </div>

            <div>
              <label className="block text-[12px] font-bold text-[var(--ink)] mb-1">
                Konfirmasi Kata Sandi Baru *
              </label>
              <input
                type={showPin ? "text" : "password"}
                autoComplete="new-password"
                maxLength={64}
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value.replace(/\s/g, ""))}
                placeholder="Ulangi kata sandi baru"
                className="w-full border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px] focus:outline-none focus:border-[var(--brand)]"
              />
            </div>

            <button
              type="button"
              onClick={handleResetPassword}
              disabled={isPending}
              className="w-full bg-[var(--btn)] text-white rounded-[12px] py-3 text-[14px] font-bold shadow-xs hover:opacity-95 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
            >
              {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
              Simpan Kata Sandi Baru
            </button>

            <div className="flex items-center justify-between pt-1 text-[12px]">
              <button
                type="button"
                onClick={() => setStep("request")}
                className="text-[var(--mut)] hover:text-[var(--ink)]"
              >
                Ubah nomor / email
              </button>
              <button
                type="button"
                onClick={handleRequestCode}
                disabled={isPending}
                className="font-bold text-[var(--brand)] hover:underline"
              >
                Kirim ulang kode
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
