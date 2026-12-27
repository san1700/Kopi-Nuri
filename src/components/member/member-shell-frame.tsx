"use client";

import React, { useEffect } from "react";
import { usePathname } from "next/navigation";
import { BottomNav } from "@/components/member/bottom-nav";
import { useTheme } from "@/components/ui/appearance";

const AUTH_ROUTES = new Set([
  "/member/login",
  "/member/daftar",
  "/member/lengkapi-profil",
]);

/**
 * Mengatur bingkai layout Portal Member:
 * - Halaman autentikasi (/member/login, /member/lengkapi-profil) memakai lebar penuh untuk split-card.
 * - Halaman aplikasi member tetap memakai frame mobile-first (sm:max-w-md); isinya beranimasi
 *   saat berpindah, menu bawah tetap diam.
 */
export function MemberShellFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const theme = useTheme();

  // Bilah status HP ikut warna latar tema
  useEffect(() => {
    const color = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
    document
      .querySelectorAll('meta[name="theme-color"]')
      .forEach((meta) => meta.setAttribute("content", color));
  }, [theme, pathname]);

  const isAuthPage = AUTH_ROUTES.has(pathname);
  const isMemberLogin = pathname === "/member/login";

  if (isAuthPage) {
    return (
      <div
        className={`w-full min-w-0 min-h-screen bg-[var(--bg)] relative flex flex-col ${
          isMemberLogin ? "" : "pt-[env(safe-area-inset-top,0px)]"
        }`}
      >
        {children}
      </div>
    );
  }

  return (
    <div className="w-full min-w-0 sm:max-w-md min-h-screen bg-[var(--bg)] sm:border-x sm:border-[var(--line)] relative isolate flex flex-col pt-[env(safe-area-inset-top,0px)]">
      <div aria-hidden="true" className="scenery scenery-member" />
      <div key={pathname} className="member-enter flex flex-1 flex-col">
        {children}
      </div>
      <BottomNav />
    </div>
  );
}
