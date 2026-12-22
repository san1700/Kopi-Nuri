"use client";

import React from "react";
import { usePathname } from "next/navigation";

const AUTH_ROUTES = new Set([
  "/member/login",
  "/member/daftar",
  "/member/lengkapi-profil",
]);

/**
 * Mengatur bingkai layout Portal Member:
 * - Halaman autentikasi (/member/login, /member/lengkapi-profil) memakai lebar penuh untuk split-card.
 * - Halaman aplikasi member tetap memakai frame mobile-first (sm:max-w-md).
 */
export function MemberShellFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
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
    <div className="w-full min-w-0 sm:max-w-md min-h-screen bg-[var(--bg)] sm:border-x sm:border-[var(--line)] relative flex flex-col pt-[env(safe-area-inset-top,0px)]">
      {children}
    </div>
  );
}
