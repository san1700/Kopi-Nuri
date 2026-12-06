"use client";

import { useState, useTransition, useEffect } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { loginMember, getActivePortalBrands } from "@/app/actions/member-portal";
import { Eye, EyeOff, Loader2 } from "lucide-react";

interface PortalBrand {
  id: string;
  slug: string;
  name: string;
  logoUrl: string | null;
  primaryColor: string;
  branches: Array<{ id: string; slug: string; name: string }>;
}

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

  const activeBrand = brands.find((b) => b.id === selectedBrandId) ?? brands[0];
  const displayBrandName = activeBrand?.name || "Kopi Nuri";
  const displayLogo = activeBrand ? activeBrand.logoUrl : "/logo.png";

  function handleSubmit() {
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
    <div
      data-portal-login="true"
      className="flex flex-col min-h-screen px-5 py-8 justify-center"
    >
      {/* Logo Header */}
      <div className="flex flex-col items-center mb-7">
        <div className="w-24 h-24 rounded-[20px] bg-white p-1 border border-[var(--line)] shadow-md flex items-center justify-center overflow-hidden">
          {displayLogo ? (
            <Image
              src={displayLogo}
              alt={`Logo ${displayBrandName}`}
              width={88}
              height={88}
              className="w-full h-full object-contain scale-105"
              priority
            />
          ) : (
            <div
              className="w-full h-full rounded-[16px] flex items-center justify-center text-white font-black text-2xl"
              style={{ backgroundColor: activeBrand?.primaryColor || "#334155" }}
            >
              {displayBrandName.slice(0, 2).toUpperCase()}
            </div>
          )}
        </div>
        <p className="text-[13px] font-semibold text-[var(--mut)] mt-3">
          Sistem Poin Member {activeBrand ? `— ${activeBrand.name}` : ""}
        </p>
      </div>

      {/* Kartu Form Login */}
      <div className="bg-[var(--card)] border border-[var(--line)] rounded-[22px] p-6 shadow-sm">
        <h2 className="text-[17px] font-extrabold text-[var(--ink)] mb-1">
          Masuk Portal Member
        </h2>
        <p className="text-[12.5px] text-[var(--mut)] mb-5">
          Gunakan nomor WhatsApp dan kata sandi Anda
        </p>

        {error && (
          <div className="bg-[var(--badbg)] border border-[var(--bad)]/20 rounded-[12px] p-3 mb-4 text-[12.5px] font-semibold text-[var(--bad)]">
            {error}
          </div>
        )}

        <div className="space-y-4">
          {brands.length > 1 && (
            <div>
              <label className="block text-[12px] font-bold text-[var(--ink)] mb-1.5">
                Brand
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
            <label className="block text-[12px] font-bold text-[var(--ink)] mb-1.5">
              Nomor WhatsApp
            </label>
            <input
              type="tel"
              inputMode="numeric"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="08xx atau 62xx"
              onKeyDown={(e) => e.key === "Enter" && handleSubmit()}
              className="w-full border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px] focus:outline-none focus:border-[var(--brand)]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-[12px] font-bold text-[var(--ink)]">
                Kata Sandi
              </label>
              <Link
                href="/member/lupa-sandi"
                className="text-[11.5px] font-bold text-[var(--brand)] hover:underline"
              >
                Lupa kata sandi?
              </Link>
            </div>
            <div className="relative">
              <input
                type={showPin ? "text" : "password"}
                autoComplete="current-password"
                maxLength={64}
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\s/g, ""))}
                placeholder="Masukkan kata sandi"
                onKeyDown={(e) => e.key === "Enter" && handleSubmit()}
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

          <button
            type="button"
            onClick={handleSubmit}
            disabled={isPending}
            className="w-full bg-[var(--btn)] text-white rounded-[12px] py-3 text-[14px] font-bold shadow-xs hover:opacity-95 active:scale-[0.99] transition-all disabled:opacity-50 flex items-center justify-center gap-2 mt-2 cursor-pointer"
          >
            {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
            Masuk ke Portal
          </button>
        </div>
      </div>

      <p className="text-center text-[13px] text-[var(--mut)] mt-6">
        Belum terdaftar sebagai member?{" "}
        <Link
          href="/member/daftar"
          className="text-[var(--brand)] font-bold hover:underline"
        >
          Daftar sekarang
        </Link>
      </p>

      <p className="text-center text-[11px] text-[var(--mut)] mt-8">
        {activeBrand?.name || "Kopi Nuri Indonesia"}
      </p>
    </div>
  );
}
