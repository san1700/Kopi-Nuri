"use client";

import { useState } from "react";
import { getSession, signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Eye, EyeOff, Loader2, Store, UserPlus } from "lucide-react";
import { AuthSplitShell } from "@/components/auth/auth-split-shell";

const INPUT_CLASS =
  "w-full border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] placeholder:text-[var(--mut)]/80 rounded-[12px] px-4 py-3 text-[14px] transition-colors focus:outline-none focus:bg-[var(--card)] focus:border-[var(--brand)] focus-visible:ring-2 focus-visible:ring-[var(--brand)]/25";

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const result = await signIn("credentials", {
        username: username.trim(),
        password,
        redirect: false,
      });

      if (result?.error) {
        setError("Username atau password salah");
      } else {
        const session = await getSession();
        const role = session?.user?.role;
        const target =
          role === "GM" || role === "SM"
            ? "/admin"
            : role === "CASHIER"
            ? "/kasir"
            : "/";
        router.push(target);
        router.refresh();
      }
    } catch {
      setError("Terjadi kesalahan. Coba lagi.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthSplitShell
      variant="staff"
      heroTitle="Kelola loyalty & poin dalam satu sistem"
      heroSubtitle="Pantau transaksi, penukaran reward, dan performa outlet Bento Group secara real-time."
      brandName="Kopi Nuri"
      logoUrl="/logo.png"
      formTitle="Selamat datang kembali"
      formSubtitle="Masuk dengan akun GM, Store Manager, atau Kasir"
      footer={
        <div>
          <div className="relative flex items-center justify-center my-4">
            <span className="w-full border-t border-[var(--line)]" />
            <span className="px-3 text-[12px] text-[var(--mut)] bg-[var(--card)] whitespace-nowrap">
              Portal Pelanggan
            </span>
            <span className="w-full border-t border-[var(--line)]" />
          </div>
          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2.5">
            <Link
              href="/member/login"
              className="inline-flex items-center justify-center gap-2 min-h-[44px] border border-[var(--line)] bg-[var(--card)] hover:bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3 py-2.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]/25"
            >
              <Store size={15} className="text-[var(--brand)] shrink-0" />
              <span>Portal Member</span>
            </Link>
            <Link
              href="/member/daftar"
              className="inline-flex items-center justify-center gap-2 min-h-[44px] border border-[var(--line)] bg-[var(--card)] hover:bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3 py-2.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]/25"
            >
              <UserPlus size={15} className="text-[var(--brand)] shrink-0" />
              <span>Daftar Member</span>
            </Link>
          </div>
        </div>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <label className="grid gap-1.5 text-[12.5px] font-medium text-[var(--ink)]">
          <span>Username</span>
          <input
            id="username"
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className={INPUT_CLASS}
            placeholder="Masukkan username"
            autoComplete="username"
            required
            autoFocus
          />
        </label>

        <div className="grid gap-1.5">
          <label
            htmlFor="password"
            className="text-[12.5px] font-medium text-[var(--ink)]"
          >
            Password
          </label>
          <div className="relative">
            <input
              id="password"
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={`${INPUT_CLASS} pr-12`}
              placeholder="Masukkan password"
              autoComplete="current-password"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-[9px] flex items-center justify-center text-[var(--mut)] hover:text-[var(--ink)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]/30"
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-[12px] bg-[var(--badbg)] border border-[var(--bad)]/20 text-[var(--bad)] px-3.5 py-2.5 text-[13px] font-medium"
          >
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full bg-[var(--btn)] text-white rounded-[12px] py-3.5 text-[14px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer hover:opacity-95 active:scale-[0.99] transition-all disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]/35"
        >
          {loading && <Loader2 size={16} className="animate-spin" />}
          Masuk
        </button>
      </form>
    </AuthSplitShell>
  );
}
