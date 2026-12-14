"use client";

import { useState, useTransition, useEffect } from "react";
import Link from "next/link";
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
import { AuthSplitShell } from "@/components/auth/auth-split-shell";

interface PortalBrand {
  id: string;
  slug: string;
  name: string;
  logoUrl: string | null;
}

type Step = "request" | "verify" | "done";

const INPUT_CLASS =
  "w-full border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] placeholder:text-[var(--mut)]/80 rounded-[12px] px-4 py-3 text-[14px] transition-colors focus:outline-none focus:bg-[var(--card)] focus:border-[var(--brand)] focus-visible:ring-2 focus-visible:ring-[var(--brand)]/25";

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
  const displayBrandName = activeBrand?.name || "Kopi Nuri";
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
      <AuthSplitShell
        variant="member"
        heroTitle="Akun Anda kembali aman"
        heroSubtitle="Gunakan kata sandi baru Anda untuk masuk kembali ke Portal Member dan cek saldo poin."
        brandName={displayBrandName}
        logoUrl={displayLogo}
        formTitle="Kata Sandi Berhasil Diubah"
        formSubtitle="Silakan masuk menggunakan nomor WhatsApp dan kata sandi baru Anda"
      >
        <div className="flex flex-col items-center text-center py-2">
          <div className="w-16 h-16 rounded-full bg-[var(--mint)] flex items-center justify-center mb-5">
            <CheckCircle2 className="w-8 h-8 text-[var(--brand)]" />
          </div>
          <Link
            href="/member/login"
            className="w-full bg-[var(--btn)] text-white rounded-[12px] py-3.5 text-[14px] font-semibold shadow-sm hover:opacity-95 transition-opacity text-center"
          >
            Masuk ke Portal Member
          </Link>
        </div>
      </AuthSplitShell>
    );
  }

  return (
    <AuthSplitShell
      variant="member"
      heroTitle="Pulihkan akses akun member Anda"
      heroSubtitle="Kami mengirimkan kode verifikasi ke email terdaftar agar akun dan saldo poin Anda tetap terlindungi."
      brandName={displayBrandName}
      logoUrl={displayLogo}
      formTitle="Lupa Kata Sandi"
      formSubtitle={
        step === "request"
          ? "Masukkan nomor WhatsApp & email terdaftar untuk verifikasi"
          : `Masukkan kode 6 digit yang dikirim ke ${maskedEmail}`
      }
      footer={
        <div className="text-center">
          <Link
            href="/member/login"
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--brand)] hover:underline"
          >
            <ArrowLeft className="w-4 h-4" />
            Kembali ke Login Member
          </Link>
        </div>
      }
    >
      <div className="space-y-4">
        {error && (
          <div
            role="alert"
            className="p-3 bg-[var(--badbg)] border border-[var(--bad)]/20 text-[var(--bad)] rounded-[12px] text-[12.5px] font-medium"
          >
            {error}
          </div>
        )}

        {step === "request" ? (
          <>
            {brands.length > 1 && (
              <div>
                <label
                  htmlFor="reset-brand"
                  className="block text-[12.5px] font-medium text-[var(--ink)] mb-1.5"
                >
                  Brand Member
                </label>
                <select
                  id="reset-brand"
                  value={selectedBrandId}
                  onChange={(e) => setSelectedBrandId(e.target.value)}
                  className={INPUT_CLASS}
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
              <label
                htmlFor="reset-phone"
                className="block text-[12.5px] font-medium text-[var(--ink)] mb-1.5"
              >
                Nomor WhatsApp Terdaftar *
              </label>
              <input
                id="reset-phone"
                type="tel"
                inputMode="numeric"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="08xx atau 62xx"
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label
                htmlFor="reset-email"
                className="block text-[12.5px] font-medium text-[var(--ink)] mb-1.5"
              >
                Alamat Email Terdaftar *
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[var(--mut)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="reset-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="email@contoh.com"
                  className={`${INPUT_CLASS} pl-10`}
                />
              </div>
            </div>

            <button
              type="button"
              onClick={handleRequestCode}
              disabled={isPending}
              className="w-full bg-[var(--btn)] text-white rounded-[12px] py-3.5 text-[14px] font-semibold shadow-sm hover:opacity-95 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
            >
              {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
              Kirim Kode Verifikasi ke Email
            </button>
          </>
        ) : (
          <>
            {simulatedOtp && (
              <div className="p-3 bg-[var(--warnbg)] text-[var(--warn)] rounded-[12px] text-[12px] font-medium text-center">
                Mode Simulasi Email: Kode Verifikasi Anda adalah{" "}
                <strong className="font-mono text-[15px] tracking-widest">
                  {simulatedOtp}
                </strong>
              </div>
            )}

            <div>
              <label
                htmlFor="reset-otp"
                className="block text-[12.5px] font-medium text-[var(--ink)] mb-1.5"
              >
                Kode Verifikasi Email (6 digit) *
              </label>
              <input
                id="reset-otp"
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={otp}
                onChange={(e) =>
                  setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))
                }
                placeholder="••••••"
                className="w-full border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-4 py-3 text-center text-[20px] font-mono font-bold tracking-[0.4em] focus:outline-none focus:bg-[var(--card)] focus:border-[var(--brand)] focus-visible:ring-2 focus-visible:ring-[var(--brand)]/25"
              />
            </div>

            <div>
              <label
                htmlFor="reset-new-pin"
                className="block text-[12.5px] font-medium text-[var(--ink)] mb-1.5"
              >
                Kata Sandi Baru (min. 6 karakter) *
              </label>
              <div className="relative">
                <input
                  id="reset-new-pin"
                  type={showPin ? "text" : "password"}
                  autoComplete="new-password"
                  maxLength={64}
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value.replace(/\s/g, ""))}
                  placeholder="Minimal 6 karakter"
                  className={`${INPUT_CLASS} pr-12`}
                />
                <button
                  type="button"
                  onClick={() => setShowPin(!showPin)}
                  aria-label={showPin ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-[9px] flex items-center justify-center text-[var(--mut)] hover:text-[var(--ink)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]/30"
                >
                  {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="reset-confirm-pin"
                className="block text-[12.5px] font-medium text-[var(--ink)] mb-1.5"
              >
                Konfirmasi Kata Sandi Baru *
              </label>
              <input
                id="reset-confirm-pin"
                type={showPin ? "text" : "password"}
                autoComplete="new-password"
                maxLength={64}
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value.replace(/\s/g, ""))}
                placeholder="Ulangi kata sandi baru"
                className={INPUT_CLASS}
              />
            </div>

            <button
              type="button"
              onClick={handleResetPassword}
              disabled={isPending}
              className="w-full bg-[var(--btn)] text-white rounded-[12px] py-3.5 text-[14px] font-semibold shadow-sm hover:opacity-95 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
            >
              {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
              Simpan Kata Sandi Baru
            </button>

            <div className="flex items-center justify-between pt-1 text-[12px]">
              <button
                type="button"
                onClick={() => setStep("request")}
                className="text-[var(--mut)] hover:text-[var(--ink)] cursor-pointer"
              >
                Ubah nomor / email
              </button>
              <button
                type="button"
                onClick={handleRequestCode}
                disabled={isPending}
                className="font-semibold text-[var(--brand)] hover:underline cursor-pointer"
              >
                Kirim ulang kode
              </button>
            </div>
          </>
        )}
      </div>
    </AuthSplitShell>
  );
}
