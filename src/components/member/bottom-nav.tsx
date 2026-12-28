"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Ticket, Gift, History, User } from "lucide-react";

const NAV_ITEMS = [
  { href: "/member/beranda", label: "Beranda", icon: Home },
  { href: "/member/reward", label: "Reward", icon: Gift },
  { href: "/member/voucher", label: "Voucher", icon: Ticket },
  { href: "/member/riwayat", label: "Riwayat", icon: History },
  { href: "/member/profil", label: "Profil", icon: User },
];

/** Lebar menu aktif dibanding menu lain. Jumlahnya tetap, jadi kapsul cukup digeser. */
const ACTIVE_GROW = 2.1;
const TOTAL_GROW = NAV_ITEMS.length - 1 + ACTIVE_GROW;
const MOTION =
  "duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none";

/** Dipasang di layout supaya diam saat halaman berganti; Chat memakai kolom pesan di tempat ini. */
export function BottomNav() {
  const pathname = usePathname();
  // Kapsul langsung bergerak saat diketuk, tanpa menunggu halaman tujuan siap
  const [tapped, setTapped] = useState<string | null>(null);
  const [shownPath, setShownPath] = useState(pathname);
  if (shownPath !== pathname) {
    setShownPath(pathname);
    setTapped(null);
  }
  const current = tapped ?? pathname;
  const activeIndex = NAV_ITEMS.findIndex(({ href }) => href === current);
  if (activeIndex < 0 || !NAV_ITEMS.some(({ href }) => href === pathname)) return null;

  return (
    <nav
      aria-label="Navigasi Member"
      className="content-enter fixed bottom-0 left-1/2 -translate-x-1/2 w-full sm:max-w-md z-40 px-2 min-[360px]:px-3 sm:px-4 pointer-events-none"
      style={{
        paddingBottom: "max(0.875rem, env(safe-area-inset-bottom, 0.875rem))",
      }}
    >
      <div className="pointer-events-auto p-1 min-[360px]:p-1.5 rounded-full bg-white/68 dark:bg-[var(--card)]/75 backdrop-blur-2xl backdrop-saturate-150 border border-white/85 dark:border-white/10 ring-1 ring-[#1F5C2E]/8 shadow-[0_12px_32px_rgba(16,51,31,0.12),inset_0_1px_1px_rgba(255,255,255,0.95)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.45)]">
        <div className="relative flex">
          <span
            aria-hidden="true"
            className={`absolute inset-y-0 left-0 rounded-full bg-[var(--btn)] shadow-[0_6px_16px_rgba(31,92,46,0.32),inset_0_1px_0_rgba(255,255,255,0.22)] transition-transform will-change-transform ${MOTION}`}
            style={{
              width: `${(ACTIVE_GROW / TOTAL_GROW) * 100}%`,
              transform: `translateX(${(activeIndex / ACTIVE_GROW) * 100}%)`,
            }}
          />
          {NAV_ITEMS.map(({ href, label, icon: Icon }, index) => {
            const active = index === activeIndex;
            return (
              <Link
                key={href}
                href={href}
                aria-label={label}
                title={label}
                aria-current={active ? "page" : undefined}
                onClick={(e) => {
                  if (!e.ctrlKey && !e.metaKey && !e.shiftKey) setTapped(href);
                }}
                style={{ flexGrow: active ? ACTIVE_GROW : 1 }}
                className={`relative flex min-h-[44px] min-w-0 basis-0 items-center justify-center rounded-full transition-[flex-grow,color] ${MOTION} ${
                  active ? "text-white" : "text-[var(--ink)]/70 hover:text-[var(--brand)]"
                }`}
              >
                <Icon size={19} strokeWidth={1.9} className="shrink-0" aria-hidden="true" />
                <span
                  aria-hidden="true"
                  className={`overflow-hidden text-[12px] sm:text-[13px] font-semibold leading-5 tracking-tight whitespace-nowrap transition-[max-width,margin,opacity] ${MOTION} ${
                    active ? "ml-1.5 max-w-[64px] opacity-100" : "ml-0 max-w-0 opacity-0"
                  }`}
                >
                  {label}
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
