"use client";

import { useState, useTransition, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { loginMember, getActivePortalBrands } from "@/app/actions/member-portal";
import { Eye, EyeOff, Loader2, ShieldCheck, UserPlus } from "lucide-react";
import { AuthSplitShell } from "@/components/auth/auth-split-shell";

interface PortalBrand {
  id: string;
  slug: string;
  name: string;
  logoUrl: string | null;
  primaryColor: string;
  branches: Array<{ id: string; slug: string; name: string }>;
}

const INPUT_CLASS =
  "w-full border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] placeholder:text-[var(--mut)]/80 rounded-[12px] px-4 py-3 text-[14px] transition-colors focus:outline-none focus:bg-[var(--card)] focus:border-[var(--brand)] focus-visible:ring-2 focus-visible:ring-[var(--brand)]/25";

export default function MemberLoginPage() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [showPin, setShowPin] = useState(false);
  const [brands, setBrands] = useState<PortalBrand[]>([]);
  const [selectedBrandId, setSelectedBrandId] = useState("");
  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");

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

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const errCode = params.get("error");
    if (!errCode) return;
    const errorMessages: Record<string, string> = {
      oauth_not_configured:
        "Login Google belum dikonfigurasi. Hubungi administrator.",
      brand_unavailable: "Brand belum tersedia untuk pendaftaran member.",
      google_cancelled: "Login dengan Google dibatalkan.",
      invalid_state: "Sesi login Google kedaluwarsa. Silakan coba lagi.",
      google_auth_failed:
        "Gagal memverifikasi akun Google. Silakan coba lagi.",
      member_inactive:
        "Akun member Anda sedang dinonaktifkan. Hubungi kasir atau Store Manager.",
    };
    const timer = window.setTimeout(() => {
      setError(
        errorMessages[errCode] ?? "Terjadi kesalahan saat masuk dengan Google."
      );
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const activeBrand = brands.find((b) => b.id === selectedBrandId) ?? brands[0];
  const displayBrandName = activeBrand?.name || "Kopi Nuri";
  const displayLogo = activeBrand ? activeBrand.logoUrl : "/logo.png";
  const googleLoginHref = selectedBrandId
    ? `/api/member/auth/google?brandId=${encodeURIComponent(selectedBrandId)}`
    : "/api/member/auth/google";

  function handleSubmit(e?: React.FormEvent) {
    e?.preventDefault();
    if (!phone.trim() || !pin.trim()) {
      setError("Nomor HP dan kata sandi wajib diisi");
      return;
    }
    setError("");
    startTransition(async () => {
      const fd = new FormData();
      fd.set("phone", phone.trim());
      fd.set("pin", pin.trim());
      if (selectedBrandId) {
        fd.set("brandId", selectedBrandId);
      }
      const result = await loginMember(fd);
      if (!result.success) {
        setError(result.error || "Login gagal");
        return;
      }
      router.push("/member/beranda");
    });
  }

  return (
    <AuthSplitShell
      variant="member"
      portalLoginAttr
      heroTitle="Kumpulkan poin di setiap tegukan"
      heroSubtitle="Scan QR di kasir untuk kumpulkan poin otomatis, pantau level member, dan tukar voucher favorit Anda."
      brandName={displayBrandName}
      logoUrl={displayLogo}
      brandColor={activeBrand?.primaryColor}
      formTitle="Selamat datang kembali"
      formSubtitle="Masuk dengan nomor WhatsApp dan kata sandi Anda"
      footer={
        <div>
          <div className="relative flex items-center justify-center my-4">
            <span className="w-full border-t border-[var(--line)]" />
            <span className="px-3 text-[12px] text-[var(--mut)] bg-[var(--card)] whitespace-nowrap">
              Atau
            </span>
            <span className="w-full border-t border-[var(--line)]" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <Link
              href="/member/daftar"
              className="inline-flex items-center justify-center gap-2 border border-[var(--line)] bg-[var(--card)] hover:bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3 py-2.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]/25"
            >
              <UserPlus size={15} className="text-[var(--brand)] shrink-0" />
              <span>Daftar Member Baru</span>
            </Link>
            <Link
              href="/login"
              className="inline-flex items-center justify-center gap-2 border border-[var(--line)] bg-[var(--card)] hover:bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3 py-2.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]/25"
            >
              <ShieldCheck size={15} className="text-[var(--brand)] shrink-0" />
              <span>Login Staf / Kasir</span>
            </Link>
          </div>
        </div>
      }
    >
      {error && (
        <div
          role="alert"
          className="bg-[var(--badbg)] border border-[var(--bad)]/20 rounded-[12px] p-3 mb-4 text-[12.5px] font-medium text-[var(--bad)]"
        >
          {error}
        </div>
      )}

      <a
        href={googleLoginHref}
        className="w-full inline-flex items-center justify-center gap-2.5 border border-[var(--line)] bg-[var(--card)] hover:bg-[var(--in)] text-[var(--ink)] rounded-[12px] py-3 px-4 text-[14px] font-semibold shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]/30"
      >
        <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="#4285F4"
            d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
          />
          <path
            fill="#FBBC05"
            d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
          />
          <path
            fill="#EA4335"
            d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
          />
        </svg>
        <span>Lanjutkan dengan Google</span>
      </a>

      <div className="relative flex items-center justify-center my-4">
        <span className="w-full border-t border-[var(--line)]" />
        <span className="px-3 text-[12px] text-[var(--mut)] bg-[var(--card)] whitespace-nowrap">
          Atau masuk dengan nomor HP
        </span>
        <span className="w-full border-t border-[var(--line)]" />
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {brands.length > 1 && (
          <div>
            <label
              htmlFor="member-brand"
              className="block text-[12.5px] font-medium text-[var(--ink)] mb-1.5"
            >
              Brand
            </label>
            <select
              id="member-brand"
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
            htmlFor="member-phone"
            className="block text-[12.5px] font-medium text-[var(--ink)] mb-1.5"
          >
            Nomor WhatsApp
          </label>
          <input
            id="member-phone"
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
            htmlFor="member-pin"
            className="block text-[12.5px] font-medium text-[var(--ink)] mb-1.5"
          >
            Kata Sandi
          </label>
          <div className="relative">
            <input
              id="member-pin"
              type={showPin ? "text" : "password"}
              autoComplete="current-password"
              maxLength={64}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\s/g, ""))}
              placeholder="Masukkan kata sandi"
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
          <div className="flex justify-end mt-1.5">
            <Link
              href="/member/lupa-sandi"
              className="text-[12px] font-medium text-[var(--mut)] hover:text-[var(--brand)] transition-colors"
            >
              Lupa kata sandi?
            </Link>
          </div>
        </div>

        <button
          type="submit"
          disabled={isPending}
          className="w-full bg-[var(--btn)] text-white rounded-[12px] py-3.5 text-[14px] font-semibold shadow-sm hover:opacity-95 active:scale-[0.99] transition-all disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]/35"
        >
          {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
          Masuk ke Portal
        </button>
      </form>
    </AuthSplitShell>
  );
}
