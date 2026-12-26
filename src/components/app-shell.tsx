"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { toast } from "sonner";
import type { StaffRole } from "@/types/next-auth";
import {
  GmScopeBar,
  GmScopeProvider,
  useGmScope,
  type GmScopeData,
} from "@/components/admin/gm-scope";
import { GuideDialog } from "@/components/kasir/guide-dialog";
import { TargetAlert } from "@/components/target-alert";
import { ConfirmDialog } from "@/components/ui/overlay";
import { PageHeaderProvider, usePageHeader } from "@/components/page-header-context";
import {
  LayoutDashboard,
  Users,
  History,
  ScanQrCode,
  TicketCheck,
  Gift,
  Award,
  BarChart3,
  MessageCircle,
  Settings,
  Menu,
  X,
  LogOut,
  CircleHelp,
  PackageCheck,
  UserCog,
  ShieldCheck,
  Store,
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
          { label: "Brand & outlet", href: "/admin/outlet", icon: <Store size={19} /> },
          { label: "Katalog reward", href: "/admin/reward", icon: <Award size={19} /> },
          { label: "Stok merch", href: "/admin/stok-merch", icon: <PackageCheck size={19} /> },
          { label: "Laporan", href: "/admin/laporan", icon: <BarChart3 size={19} /> },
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
        group: "Kelola Outlet",
        items: [
          { label: "Stok merch", href: "/admin/stok-merch", icon: <PackageCheck size={19} /> },
          { label: "Akun kasir", href: "/admin/staf", icon: <UserCog size={19} /> },
          { label: "Laporan", href: "/admin/laporan", icon: <BarChart3 size={19} /> },
        ],
      },
    ];
  }

  return [
    {
      group: "Transaksi",
      items: [
        { label: "Kasir transaksi", href: "/kasir", icon: <ScanQrCode size={19} /> },
        { label: "Scan Voucher", href: "/kasir/voucher", icon: <TicketCheck size={19} /> },
        { label: "Tukar reward", href: "/kasir/tukar", icon: <Gift size={19} /> },
      ],
    },
    {
      group: "Data",
      items: [
        { label: "Riwayat poin", href: "/kasir/riwayat", icon: <History size={19} /> },
      ],
    },
  ];
}

export function AppShell({
  role,
  gmScope = null,
  children,
}: {
  role: StaffRole;
  gmScope?: GmScopeData | null;
  children: React.ReactNode;
}) {
  return (
    <GmScopeProvider data={gmScope}>
      <PageHeaderProvider>
        <AppShellInner role={role}>{children}</AppShellInner>
      </PageHeaderProvider>
    </GmScopeProvider>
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
  const scope = useGmScope();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      // Muat ulang penuh ke halaman login; toast sukses ditampilkan di sana
      await signOut({ callbackUrl: "/login?keluar=1" });
    } catch {
      toast.error("Gagal keluar. Periksa koneksi, lalu coba lagi.");
      setLoggingOut(false);
    }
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

    /** Menu aktif selalu terlihat, dengan jarak supaya tidak kena tepi yang memudar. */
    const revealActive = () => {
      const navEl = navRef.current;
      const activeEl = activeHref ? itemRefs.current[activeHref] : null;
      if (!navEl || !activeEl) return;
      const nav = navEl.getBoundingClientRect();
      const item = activeEl.getBoundingClientRect();
      const gap = 28;
      if (item.top < nav.top + gap) navEl.scrollTop -= nav.top + gap - item.top;
      else if (item.bottom > nav.bottom - gap) navEl.scrollTop += item.bottom - nav.bottom + gap;
    };

    const raf = requestAnimationFrame(() => {
      syncIndicator();
      revealActive();
    });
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
    role === "GM"
      ? (scope?.chosen.outlet?.name ?? scope?.chosen.brand?.name ?? "Semua Outlet")
      : session?.user?.branchName || null;
  const logoUrl =
    role === "GM"
      ? "/logo-bgi.jpg"
      : session?.user?.logoUrl === null
      ? null
      : session?.user?.logoUrl || "/logo.png";
  const initial = userName.charAt(0).toUpperCase();

  const mobileTabs: Array<{ label: string; href: string; icon: React.ReactNode }> =
    role === "GM"
      ? [
          { label: "Beranda", href: "/admin", icon: <LayoutDashboard size={18} /> },
          { label: "Member", href: "/admin/member", icon: <Users size={18} /> },
          { label: "Riwayat", href: "/admin/riwayat", icon: <History size={18} /> },
          { label: "Laporan", href: "/admin/laporan", icon: <BarChart3 size={18} /> },
        ]
      : role === "SM"
      ? [
          { label: "Beranda", href: "/admin", icon: <LayoutDashboard size={18} /> },
          { label: "Member", href: "/admin/member", icon: <Users size={18} /> },
          { label: "Riwayat", href: "/admin/riwayat", icon: <History size={18} /> },
          { label: "Laporan", href: "/admin/laporan", icon: <BarChart3 size={18} /> },
        ]
      : [
          { label: "Kasir", href: "/kasir", icon: <ScanQrCode size={18} /> },
          { label: "Voucher", href: "/kasir/voucher", icon: <TicketCheck size={18} /> },
          { label: "Tukar", href: "/kasir/tukar", icon: <Gift size={18} /> },
          { label: "Riwayat", href: "/kasir/riwayat", icon: <History size={18} /> },
        ];

  const isDrawerRouteActive =
    role !== "CASHIER" &&
    Boolean(activeHref) &&
    !mobileTabs.some((t) => t.href === activeHref);

  return (
    <div data-app-shell className="min-h-screen grid grid-cols-1 lg:grid-cols-[260px_1fr] bg-[var(--bg)] lg:bg-[var(--side)] text-[var(--ink)]">
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-30 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 w-[270px] lg:w-[262px] lg:sticky lg:top-0 lg:h-screen z-40
          bg-[var(--side)] lg:bg-transparent text-[#CFE3D5] border-r border-white/[0.08] lg:border-r-0 px-3.5 lg:pl-3.5 lg:pr-0 py-5 flex flex-col gap-1
          transition-transform duration-200 lg:translate-x-0 ${
            sidebarOpen ? "translate-x-0" : "-translate-x-full"
          }`}
      >
        <div className="flex items-center shrink-0 gap-3 px-2 pt-1 pb-3 lg:mr-3.5">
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
            className="lg:hidden w-11 h-11 min-w-[44px] min-h-[44px] grid place-items-center rounded-xl text-[#CFE3D5] hover:bg-white/10 cursor-pointer shrink-0"
            aria-label="Tutup menu"
          >
            <X size={18} />
          </button>
        </div>

        {/* Hanya menu yang bergulir; tepinya memudar sebagai tanda masih ada isi */}
        <nav
          ref={navRef}
          className="relative min-h-0 flex-1 space-y-1 overflow-y-auto overflow-x-hidden overscroll-contain pb-6 [scrollbar-width:none] [mask-image:linear-gradient(to_bottom,transparent,#000_12px,#000_calc(100%-24px),transparent)]"
        >
          {indicator && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-0 right-0 z-0 rounded-full lg:rounded-r-none lg:rounded-l-full bg-[var(--bg)]"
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
                className="pointer-events-none hidden lg:block overflow-visible absolute right-0 -top-6 w-6 h-6 text-[var(--bg)]"
                fill="currentColor"
              >
                <path d="M 24 0 L 27 0 L 27 27 L 0 27 L 0 24 A 24 24 0 0 0 24 0 Z" />
              </svg>
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="pointer-events-none hidden lg:block overflow-visible absolute right-0 -bottom-6 w-6 h-6 text-[var(--bg)]"
                fill="currentColor"
              >
                <path d="M 0 0 L 0 -3 L 27 -3 L 27 24 L 24 24 A 24 24 0 0 0 0 0 Z" />
              </svg>
            </div>
          )}

          {navGroups.map((group) => (
            <div key={group.group} className="relative z-10 space-y-1">
              <div className="text-[12px] font-semibold text-[#8FB09A] px-3 pt-3 pb-1 lg:pr-3.5">
                {group.group}
              </div>
              {group.items.map((item) => {
                const active = activeHref === item.href;

                return (
                  <Link
                    key={item.href}
                    href={scope?.href(item.href) ?? item.href}
                    ref={(el) => {
                      itemRefs.current[item.href] = el;
                    }}
                    onClick={(e) => {
                      if (e.ctrlKey || e.metaKey || e.shiftKey) return;
                      setPendingHref(item.href);
                      setSidebarOpen(false);
                    }}
                    className={`relative flex items-center gap-3 px-3.5 py-2.5 min-h-[44px] text-[13.5px] leading-5 transition-colors duration-200 ${
                      active
                        ? `${
                            indicator ? "" : "bg-[var(--bg)] "
                          }rounded-full lg:rounded-r-none lg:rounded-l-full text-[var(--ink)] font-semibold lg:pr-4`
                        : "lg:mr-3.5 rounded-full text-[#CFE3D5] font-medium hover:bg-white/[0.08] hover:text-white"
                    }`}
                  >
                    <span
                      className={`shrink-0 transition-colors duration-200 ${
                        active
                          ? "text-[var(--brand)] [&_svg]:stroke-[2.1]"
                          : "[&_svg]:stroke-[1.75]"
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

        <div className="shrink-0 pt-2 lg:mr-3.5">
          {role === "CASHIER" && (
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => {
                setSidebarOpen(false);
                setGuideOpen(true);
              }}
              className="mb-2 flex w-full min-h-[44px] items-center gap-3 rounded-full px-3.5 text-[13.5px] font-medium text-[#CFE3D5] transition-colors hover:bg-white/[0.08] hover:text-white cursor-pointer"
            >
              <CircleHelp size={18} strokeWidth={1.75} aria-hidden="true" />
              Panduan kasir
            </button>
          )}
          <div className="flex items-center gap-2.5 p-2 rounded-[14px] bg-white/[0.06]">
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
              onClick={() => {
                setSidebarOpen(false);
                setLogoutOpen(true);
              }}
              className="w-11 h-11 min-w-[44px] min-h-[44px] grid place-items-center rounded-[10px] text-[#CFE3D5] hover:bg-white/10 hover:text-white transition-colors shrink-0 cursor-pointer"
              title="Keluar"
              aria-label="Keluar"
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>

      <div className="min-w-0 flex flex-col bg-[var(--bg)] lg:my-3 lg:mr-3 lg:rounded-[26px] lg:overflow-clip">
        {/* Bingkai hijau tetap di tempat saat konten digulir. Bayangan tebal menutup sisi
            luar sudut membulat; clip-path menjaga tab aktif di kiri tetap menyatu. */}
        <div
          aria-hidden="true"
          className="hidden lg:block pointer-events-none fixed z-[21] top-3 right-3 bottom-3 left-[260px] rounded-[26px] shadow-[0_0_0_24px_var(--side)] [clip-path:inset(-14px_-14px_-14px_-1px)]"
        />
        <header className="sticky top-0 lg:top-3 z-20 flex items-center justify-between gap-3 px-3.5 sm:px-5 lg:px-7 py-[5px] lg:py-3 bg-[var(--bg)]/90 backdrop-blur-md border-b border-[var(--line)] min-h-[54px] lg:min-h-[64px] lg:rounded-t-[26px]">
          <div className="flex items-center gap-2.5 lg:gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden w-11 h-11 min-w-[44px] min-h-[44px] rounded-[11px] border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] grid place-items-center shrink-0 active:scale-95 transition-transform cursor-pointer"
              aria-label="Buka menu"
            >
              <Menu size={18} />
            </button>
            {pageHeader?.header && (
              <div
                key={pageHeader.header.title}
                className="min-w-0 flex-1 title-enter"
              >
                <h1
                  className={
                    pageHeader.header.titleClassName ??
                    "text-[18px] sm:text-[21px] lg:text-[31px] font-bold tracking-[-0.025em] text-[var(--ink)] leading-[1.2] truncate"
                  }
                >
                  {pageHeader.header.title}
                </h1>
                {pageHeader.header.subtitle && (
                  <p className="hidden lg:block text-[13px] font-normal leading-[1.4] text-[var(--mut)] truncate mt-0.5">
                    {pageHeader.header.subtitle}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="hidden lg:flex flex-wrap items-center gap-2.5 shrink-0">
            <GmScopeBar pendingPath={pendingHref} />
            <div
              ref={pageHeader?.setDesktopActionsEl}
              className="flex flex-wrap items-center gap-2 empty:hidden"
            />
          </div>
        </header>

        <main
          className={`flex-1 px-3.5 sm:px-5 lg:px-7 pt-3.5 lg:pt-5 w-full lg:has-data-fill-screen:pb-4 ${
            role === "SM"
              ? "pb-36 lg:pb-24"
              : role === "CASHIER"
                ? "max-w-[1280px] pb-24 lg:pb-10"
                : "pb-24 lg:pb-10"
          }`}
        >
          {pageHeader?.header?.subtitle && (
            <p className={`${role === "CASHIER" ? "hidden sm:block" : ""} lg:hidden text-[12px] sm:text-[13px] font-normal leading-[1.4] text-[var(--mut)] mb-2.5`}>
              {pageHeader.header.subtitle}
            </p>
          )}
          {scope && (
            <div className="mb-3 lg:hidden">
              <GmScopeBar pendingPath={pendingHref} />
            </div>
          )}
          <div
            ref={pageHeader?.setMobileActionsEl}
            className="flex lg:hidden flex-wrap items-center gap-2 mb-3.5 empty:hidden"
          />
          {/* key = path: setiap pindah halaman, isi masuk dengan animasi */}
          <div
            key={pathname}
            className="page-enter"
          >
            {children}
          </div>
        </main>

        {/* Bottom Navigation Bar Mobile ala Aplikasi Native */}
        <nav
          aria-label="Navigasi cepat mobile"
          className="lg:hidden fixed bottom-0 inset-x-0 z-25 bg-[var(--card)]/92 backdrop-blur-xl border-t border-[var(--line)] px-2 pt-1.5 shadow-[0_-6px_24px_rgba(16,51,31,0.08)]"
          style={{
            paddingBottom: "max(0.5rem, env(safe-area-inset-bottom, 0.5rem))",
          }}
        >
          <div
            className={`grid gap-1 max-w-lg mx-auto ${
              role === "CASHIER" ? "grid-cols-4" : "grid-cols-5"
            }`}
          >
            {mobileTabs.map((tab) => {
              const active = activeHref === tab.href;
              return (
                <Link
                  key={tab.href}
                  href={scope?.href(tab.href) ?? tab.href}
                  onClick={() => setPendingHref(tab.href)}
                  aria-current={active ? "page" : undefined}
                  className={`flex flex-col items-center justify-center gap-0.5 min-h-[46px] rounded-[12px] px-1 py-1 text-[10.5px] leading-tight transition-colors ${
                    active
                      ? "bg-[var(--mint)]/85 text-[var(--brand)] font-bold"
                      : "text-[var(--mut)] hover:text-[var(--ink)] font-medium"
                  }`}
                >
                  <span aria-hidden="true">{tab.icon}</span>
                  <span className="truncate max-w-full">{tab.label}</span>
                </Link>
              );
            })}

            {role !== "CASHIER" && (
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                aria-label="Buka semua menu"
                className={`flex flex-col items-center justify-center gap-0.5 min-h-[46px] rounded-[12px] px-1 py-1 text-[10.5px] leading-tight transition-colors cursor-pointer ${
                  isDrawerRouteActive
                    ? "bg-[var(--mint)]/85 text-[var(--brand)] font-bold"
                    : "text-[var(--mut)] hover:text-[var(--ink)] font-medium"
                }`}
              >
                <Menu size={18} aria-hidden="true" />
                <span>Lainnya</span>
              </button>
            )}
          </div>
        </nav>
      </div>

      {role === "SM" && <TargetAlert />}

      <GuideDialog open={guideOpen} onClose={() => setGuideOpen(false)} />

      <ConfirmDialog
        open={logoutOpen}
        onClose={() => setLogoutOpen(false)}
        onConfirm={handleLogout}
        busy={loggingOut}
        title="Keluar dari akun?"
        description="Kamu perlu masuk lagi untuk memakai aplikasi."
        confirmLabel="Ya, keluar"
        danger
      />
    </div>
  );
}
