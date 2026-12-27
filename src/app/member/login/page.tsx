"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { getActivePortalBrands } from "@/app/actions/member-portal";
import { ShieldCheck } from "lucide-react";
import { AuthSplitShell } from "@/components/auth/auth-split-shell";

interface PortalBrand {
  id: string;
  slug: string;
  name: string;
  logoUrl: string | null;
  primaryColor: string;
  branches: Array<{ id: string; slug: string; name: string }>;
}

const SELECT_CLASS =
  "w-full border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-4 py-3 text-[14px] transition-colors focus:outline-none focus:bg-[var(--card)] focus:border-[var(--brand)] focus-visible:ring-2 focus-visible:ring-[var(--brand)]/25";

export default function MemberLoginPage() {
  const [brands, setBrands] = useState<PortalBrand[]>([]);
  const [selectedBrandId, setSelectedBrandId] = useState("");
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
        "Member Anda sedang dinonaktifkan. Hubungi kasir atau Store Manager.",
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

  return (
    <AuthSplitShell
      variant="member"
      mobileHero="top"
      portalLoginAttr
      heroTitle="Kumpulkan poin di setiap tegukan"
      heroSubtitle="Scan QR di kasir untuk kumpulkan poin otomatis, pantau level member, dan tukar voucher favorit Anda."
      brandName={displayBrandName}
      logoUrl={displayLogo}
      brandColor={activeBrand?.primaryColor}
      formTitle="Masuk atau Daftar Member"
      formSubtitle="Member baru maupun member lama cukup klik tombol Google di bawah — tanpa PIN atau kata sandi."
      footer={
        <div>
          <div className="relative flex items-center justify-center my-4">
            <span className="w-full border-t border-[var(--line)]" />
            <span className="px-3 text-[12px] text-[var(--mut)] bg-[var(--card)] whitespace-nowrap">
              Akses Internal
            </span>
            <span className="w-full border-t border-[var(--line)]" />
          </div>
          <Link
            href="/login"
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 border border-[var(--line)] bg-[var(--card)] hover:bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3 py-3 text-[13.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]/25"
          >
            <ShieldCheck size={16} className="text-[var(--brand)] shrink-0" />
            <span>Login Staf / Kasir</span>
          </Link>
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

      <div className="space-y-4">
        {brands.length > 1 && (
          <div>
            <label
              htmlFor="member-brand"
              className="block text-[12.5px] font-medium text-[var(--ink)] mb-1.5"
            >
              Pilih Brand
            </label>
            <select
              id="member-brand"
              value={selectedBrandId}
              onChange={(e) => setSelectedBrandId(e.target.value)}
              className={SELECT_CLASS}
            >
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <a
          href={googleLoginHref}
          className="w-full min-h-[48px] inline-flex items-center justify-center gap-2.5 bg-[var(--btn)] hover:opacity-95 active:scale-[0.99] text-white rounded-[12px] py-3.5 px-4 text-[14px] font-semibold shadow-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]/35"
        >
          <span className="w-5 h-5 rounded-full bg-white flex items-center justify-center shrink-0">
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" aria-hidden="true">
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
          </span>
          <span>Lanjutkan dengan Google</span>
        </a>

        <p className="text-[12px] leading-[1.45] text-[var(--mut)] text-center px-1">
          Pelanggan baru akan diminta melengkapi profil singkat setelah masuk
          untuk langsung mendapatkan kartu QR dan bonus poin.
        </p>

        {/* SEMENTARA: tidak ikut dibangun untuk produksi */}
        {process.env.NODE_ENV === "development" && (
          <div className="rounded-[12px] border border-dashed border-[var(--warn)] bg-[var(--warnbg)] p-3">
            <p className="mb-2 text-[12.5px] font-semibold text-[var(--warn)]">
              Mode pengembangan: masuk tanpa Google
            </p>
            <div className="grid grid-cols-2 gap-2">
              {[
                { label: "Member terdaftar", query: "" },
                { label: "Pelanggan baru", query: "baru=1&" },
              ].map(({ label, query }) => (
                <a
                  key={label}
                  href={`/api/member/auth/dev?${query}brandId=${encodeURIComponent(selectedBrandId)}`}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-[10px] border border-[var(--line)] bg-[var(--card)] px-2 text-[13px] font-semibold hover:bg-[var(--in)]"
                >
                  {label}
                </a>
              ))}
            </div>
          </div>
        )}
      </div>
    </AuthSplitShell>
  );
}
