"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Ticket, Gift, History, MessageCircle, User } from "lucide-react";

const NAV_ITEMS = [
  { href: "/member/beranda", label: "Beranda", icon: Home },
  { href: "/member/voucher", label: "Voucher", icon: Ticket },
  { href: "/member/reward", label: "Reward", icon: Gift },
  { href: "/member/riwayat", label: "Riwayat", icon: History },
  { href: "/member/chat", label: "Chat", icon: MessageCircle },
  { href: "/member/profil", label: "Profil", icon: User },
];

export function BottomNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Navigasi Member"
      className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full sm:max-w-md z-40 px-3 sm:px-4 pointer-events-none"
      style={{
        paddingBottom: "max(0.875rem, env(safe-area-inset-bottom, 0.875rem))",
      }}
    >
      <div className="pointer-events-auto mx-auto flex items-center justify-between gap-0.5 sm:gap-1 p-1.5 rounded-full bg-white/68 backdrop-blur-2xl backdrop-saturate-150 border border-white/85 ring-1 ring-[#1F5C2E]/8 shadow-[0_12px_32px_rgba(16,51,31,0.12),inset_0_1px_1px_rgba(255,255,255,0.95)]">
        {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const active = pathname === href || pathname.startsWith(href + "/");
          return (
            <Link
              key={href}
              href={href}
              aria-label={label}
              title={label}
              aria-current={active ? "page" : undefined}
              className={`flex items-center justify-center rounded-full transition-all duration-300 ease-out active:scale-95 ${
                active
                  ? "flex-1 max-w-[116px] sm:max-w-[126px] gap-1 sm:gap-1.5 px-2.5 sm:px-3.5 py-2 sm:py-2.5 bg-[var(--brand)] text-white shadow-[0_6px_16px_rgba(31,92,46,0.32),inset_0_1px_0_rgba(255,255,255,0.22)]"
                  : "w-9 h-9 sm:w-10 sm:h-10 shrink-0 text-[#2D4735]/70 hover:text-[var(--brand)] hover:bg-white/65"
              }`}
            >
              <Icon
                strokeWidth={active ? 2.1 : 1.75}
                className={`shrink-0 transition-transform duration-300 ${
                  active ? "w-[17px] h-[17px] sm:w-[18px] sm:h-[18px]" : "w-[18px] h-[18px] sm:w-5 sm:h-5"
                }`}
              />
              {active && (
                <span className="text-[12px] sm:text-[13px] font-semibold leading-none tracking-tight whitespace-nowrap">
                  {label}
                </span>
              )}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
