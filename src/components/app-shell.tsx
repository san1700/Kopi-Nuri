"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import type { StaffRole } from "@/types/next-auth";
import { PageHeaderProvider, usePageHeader } from "@/components/page-header-context";
import {
  LayoutDashboard,
  Users,
  History,
  ScanLine,
  Gift,
  FileText,
  MessageCircle,
  Settings,
  Menu,
  X,
  Moon,
  Sun,
  LogOut,
  PackageCheck,
  UserCog,
  ShieldCheck,
} from "lucide-react";

interface NavItem {
  label: string;
  href: string;
  icon: React.ReactNode;
}

interface NavGroup {
  group: string;
  items: NavItem[];
}

function getNavGroups(role: StaffRole): NavGroup[] {
  if (role === "GM") {
    return [
      {
        group: "Utama",
        items: [
          { label: "Dashboard", href: "/admin", icon: <LayoutDashboard size={19} /> },
          { label: "Member", href: "/admin/member", icon: <Users size={19} /> },
          { label: "Riwayat poin", href: "/admin/riwayat", icon: <History size={19} /> },
        ],
      },
      {
        group: "Kelola Brand & Outlet",
        items: [
          { label: "Katalog reward", href: "/admin/reward", icon: <Gift size={19} /> },
          { label: "Stok merch", href: "/admin/stok-merch", icon: <PackageCheck size={19} /> },
          { label: "Laporan", href: "/admin/laporan", icon: <FileText size={19} /> },
          { label: "WhatsApp", href: "/admin/whatsapp", icon: <MessageCircle size={19} /> },
          { label: "Pengaturan", href: "/admin/pengaturan", icon: <Settings size={19} /> },
          { label: "Log audit", href: "/admin/audit", icon: <ShieldCheck size={19} /> },
        ],
      },
    ];
  }

  if (role === "SM") {
    return [
      {
        group: "Utama",
        items: [
          { label: "Dashboard", href: "/admin", icon: <LayoutDashboard size={19} /> },
          { label: "Member outlet", href: "/admin/member", icon: <Users size={19} /> },
          { label: "Riwayat poin", href: "/admin/riwayat", icon: <History size={19} /> },
        ],
      },
      {
        group: "Transaksi",
        items: [
          { label: "Kasir transaksi", href: "/kasir", icon: <ScanLine size={19} /> },
          { label: "Tukar reward", href: "/kasir/tukar", icon: <Gift size={19} /> },
        ],
      },
      {
        group: "Kelola Outlet",
        items: [
          { label: "Stok merch", href: "/admin/stok-merch", icon: <PackageCheck size={19} /> },
          { label: "Akun kasir", href: "/admin/staf", icon: <UserCog size={19} /> },
          { label: "Laporan", href: "/admin/laporan", icon: <FileText size={19} /> },
        ],
      },
    ];
  }

  return [
    {
      group: "Utama",
      items: [
        { label: "Riwayat poin", href: "/kasir/riwayat", icon: <History size={19} /> },
      ],
    },
    {
      group: "Transaksi",
      items: [
        { label: "Kasir transaksi", href: "/kasir", icon: <ScanLine size={19} /> },
        { label: "Tukar reward", href: "/kasir/tukar", icon: <Gift size={19} /> },
      ],
    },
  ];
}

export function AppShell({
  role,
  children,
}: {
  role: StaffRole;
  children: React.ReactNode;
}) {
  return (
    <PageHeaderProvider>
      <AppShellInner role={role}>{children}</AppShellInner>
    </PageHeaderProvider>
  );
}

function AppShellInner({
  role,
  children,
}: {
  role: StaffRole;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const { data: session } = useSession();
  const pageHeader = usePageHeader();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [dark, setDark] = useState(false);

  useEffect(() => {
    const sync = () => setDark(document.documentElement.classList.contains("dark"));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => observer.disconnect();
  }, []);

  function toggleTheme() {
    const next = !dark;
    setDark(next);
    localStorage.setItem("theme", next ? "dark" : "light");
    document.documentElement.classList.toggle("dark", next);
  }

  const navGroups = getNavGroups(role);
  const navRef = useRef<HTMLElement | null>(null);
  const itemRefs = useRef<Record<string, HTMLAnchorElement | null>>({});
  const [indicator, setIndicator] = useState<{ top: number; height: number } | null>(null);
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  const matchedHref =
    navGroups
      .flatMap((g) => g.items)
      .find(
        (item) =>
          pathname === item.href ||
          (item.href !== "/admin" &&
            item.href !== "/kasir" &&
            pathname.startsWith(item.href))
      )?.href ?? null;

  const activeHref = pendingHref ?? matchedHref;

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      setPendingHref(null);
    });
    return () => cancelAnimationFrame(raf);
  }, [pathname]);

  useEffect(() => {
    const syncIndicator = () => {
      const navEl = navRef.current;
      const activeEl = activeHref ? itemRefs.current[activeHref] : null;
      if (!navEl || !activeEl) {
        setIndicator(null);
        return;
      }
      const navRect = navEl.getBoundingClientRect();
      const itemRect = activeEl.getBoundingClientRect();
      setIndicator({
        top: itemRect.top - navRect.top + navEl.scrollTop,
        height: itemRect.height,
      });
    };

    const raf = requestAnimationFrame(syncIndicator);
    window.addEventListener("resize", syncIndicator);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", syncIndicator);
    };
  }, [activeHref]);
  const userName =
    session?.user?.name ||
    (role === "GM" ? "General Manager" : role === "SM" ? "Store Manager" : "Kasir");
  const roleLabel =
    role === "GM" ? "General Manager" : role === "SM" ? "Store Manager" : "Kasir";
  const brandTitle =
    role === "GM"
      ? "Bento Group Indonesia"
      : session?.user?.brandName || "Kopi Nuri Indonesia";
  const outletSubtitle =
    role === "GM" ? "Semua Outlet" : session?.user?.branchName || null;
  const logoUrl =
    role === "GM"
      ? "/logo-bgi.jpg"
      : session?.user?.logoUrl === null
      ? null
      : session?.user?.logoUrl || "/logo.png";
  const initial = userName.charAt(0).toUpperCase();

  return (
    <div className="min-h-screen grid grid-cols-1 md:grid-cols-[260px_1fr] bg-[var(--bg)] md:bg-[var(--side)] text-[var(--ink)]">
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-30 md:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 w-[270px] md:w-[260px] md:sticky md:top-0 md:h-screen z-40
          bg-[var(--side)] text-[#CFE3D5] border-r border-white/[0.08] md:border-r-0 px-3.5 md:pl-3.5 md:pr-0 py-5 flex flex-col gap-1 overflow-y-auto overflow-x-hidden
          transition-transform duration-200 md:translate-x-0 ${
            sidebarOpen ? "translate-x-0" : "-translate-x-full"
          }`}
      >
        <div className="flex items-center gap-3 px-2 pt-1 pb-4 md:mr-3.5">
          <div
            className={`w-14 h-14 rounded-[14px] shrink-0 flex items-center justify-center overflow-hidden shadow-xs ${
              role === "GM"
                ? "bg-[#1C593A] border border-white/15"
                : "bg-white p-0.5"
            }`}
          >
            {logoUrl ? (
              <Image
                src={logoUrl}
                alt={brandTitle}
                width={56}
                height={56}
                className={
                  role === "GM"
                    ? "w-full h-full object-cover"
                    : "w-full h-full object-contain scale-105"
                }
                priority
              />
            ) : (
              <span className="font-bold text-[#334155] text-[18px]">
                {brandTitle.slice(0, 2).toUpperCase()}
              </span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[#EEF6F0] text-[14px] font-semibold tracking-[-0.015em] leading-snug truncate">
              {brandTitle}
            </div>
            {outletSubtitle && (
              <span className="block text-[12px] font-normal leading-4 text-[#8FB09A] truncate mt-0.5">
                {outletSubtitle}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="md:hidden p-2.5 rounded-lg text-[#CFE3D5] hover:bg-white/10"
            aria-label="Tutup menu"
          >
            <X size={18} />
          </button>
        </div>

        <nav ref={navRef} className="relative flex-1 space-y-1 pb-5">
          {indicator && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-0 right-0 z-0 rounded-full md:rounded-r-none md:rounded-l-full bg-[var(--bg)]"
              style={{
                transform: `translateY(${indicator.top}px)`,
                height: `${indicator.height}px`,
                transition:
                  "transform 280ms cubic-bezier(0.22, 1, 0.36, 1), height 220ms cubic-bezier(0.22, 1, 0.36, 1)",
              }}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="pointer-events-none hidden md:block absolute right-0 -top-6 w-6 h-6 text-[var(--bg)]"
                fill="currentColor"
              >
                <path d="M 24 0 L 24 24 L 0 24 A 24 24 0 0 0 24 0 Z" />
              </svg>
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="pointer-events-none hidden md:block absolute right-0 -bottom-6 w-6 h-6 text-[var(--bg)]"
                fill="currentColor"
              >
                <path d="M 0 0 L 24 0 L 24 24 A 24 24 0 0 0 0 0 Z" />
              </svg>
            </div>
          )}

          {navGroups.map((group) => (
            <div key={group.group} className="relative z-10 space-y-1">
              <div className="text-[12px] font-semibold text-[#8FB09A] px-3 pt-3 pb-1 md:pr-3.5">
                {group.group}
              </div>
              {group.items.map((item) => {
                const active = activeHref === item.href;

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    ref={(el) => {
                      itemRefs.current[item.href] = el;
                    }}
                    onClick={() => {
                      setPendingHref(item.href);
                      setSidebarOpen(false);
                    }}
                    className={`relative flex items-center gap-3 px-3.5 py-2.5 text-[13.5px] leading-5 transition-colors duration-200 ${
                      active
                        ? `${
                            indicator ? "" : "bg-[var(--bg)] "
                          }rounded-full md:rounded-r-none md:rounded-l-full text-[var(--ink)] font-semibold md:pr-4`
                        : "md:mr-3.5 rounded-full text-[#CFE3D5] font-medium hover:bg-white/[0.08] hover:text-white"
                    }`}
                  >
                    <span
                      className={`shrink-0 transition-colors duration-200 ${
                        active ? "text-[var(--brand)]" : ""
                      }`}
                    >
                      {item.icon}
                    </span>
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="mt-auto pt-4 md:mr-3.5">
          <div className="flex items-center gap-2.5 p-2.5 rounded-[14px] bg-white/[0.06]">
            <div className="w-[34px] h-[34px] rounded-[10px] bg-[var(--olive)] text-[#10331F] grid place-items-center font-bold text-[14px] shrink-0">
              {initial}
            </div>
            <div className="min-w-0 flex-1 leading-tight">
              <div className="text-[13px] font-semibold text-white truncate">
                {userName}
              </div>
              <small className="text-[11.5px] font-normal text-[#8FB09A] block truncate">
                {roleLabel}
              </small>
            </div>
            <button
              type="button"
              onClick={() => signOut({ callbackUrl: "/login" })}
              className="p-2 rounded-[10px] text-[#CFE3D5] hover:bg-white/10 hover:text-white transition-colors shrink-0 cursor-pointer"
              title="Keluar"
              aria-label="Keluar"
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>

      <div className="min-w-0 flex flex-col bg-[var(--bg)] md:my-3 md:mr-3 md:rounded-[26px] md:border-y md:border-r md:border-white/10 md:shadow-[0_18px_48px_rgba(0,0,0,0.28)] md:overflow-clip">
        <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 px-5 md:px-7 py-3 bg-[var(--bg)]/85 backdrop-blur-md border-b border-[var(--line)] min-h-[64px] md:rounded-t-[26px]">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="md:hidden p-2 rounded-[10px] border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] shrink-0"
              aria-label="Buka menu"
            >
              <Menu size={18} />
            </button>
            {pageHeader?.header && (
              <div className="min-w-0">
                <h1 className="text-[22px] md:text-[24px] font-semibold tracking-[-0.02em] text-[var(--ink)] leading-[1.25] truncate">
                  {pageHeader.header.title}
                </h1>
                {pageHeader.header.subtitle && (
                  <p className="text-[12.5px] md:text-[13px] font-normal leading-[1.35] text-[var(--mut)] truncate mt-0.5">
                    {pageHeader.header.subtitle}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div
              ref={pageHeader?.setActionsEl}
              className="flex flex-wrap items-center gap-2 empty:hidden"
            />
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex items-center gap-2 border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] rounded-full px-3.5 py-2 text-[13px] font-semibold cursor-pointer hover:border-[var(--brand)]/40 transition-colors"
              style={{ boxShadow: "var(--sh)" }}
              aria-label="Ubah tema terang atau gelap"
            >
              {dark ? <Sun size={15} /> : <Moon size={15} />}
              <span>Tema</span>
            </button>
          </div>
        </header>

        <main className="flex-1 px-5 md:px-7 pb-10 pt-5 max-w-[1280px] w-full">
          {children}
        </main>
      </div>
    </div>
  );
}
