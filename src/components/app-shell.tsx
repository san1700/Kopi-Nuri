"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { Tooltip } from "@base-ui/react/tooltip";
import { signOut, useSession } from "next-auth/react";
import { toast } from "sonner";
import type { StaffRole } from "@/types/next-auth";
import {
  GmBreadcrumb,
  GmScopeBar,
  GmScopeProvider,
  useGmScope,
  type GmScopeData,
} from "@/components/admin/gm-scope";
import { AccountMenu } from "@/components/account-menu";
import { GuideDialog } from "@/components/kasir/guide-dialog";
import { TargetAlert } from "@/components/target-alert";
import { setNav, useNav, type Nav } from "@/components/ui/appearance";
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
  PanelLeftClose,
  PanelLeftOpen,
  X,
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

/** Teks menu memudar di tempat saat sidebar dilipat, jadi ikon dan penanda aktif tidak bergeser. */
const FADE = "transition-opacity duration-200 mini:opacity-0";

/**
 * Lekukan judul naik ke bingkai, sidebar bergeser, lalu lekukan turun setelah tepi panel diam.
 * Tanpa ini lekukan melompat ke tempat barunya lebih dulu dan meninggalkan celah.
 * Jeda 240ms: --panel di globals.css sudah praktis sampai di tujuan.
 */
function switchNav(cut: Element | null, nav: Nav) {
  if (!cut || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setNav(nav);
  // Klik beruntun: gerakan sebelumnya dibatalkan, pilihan terakhir yang berlaku
  cut.getAnimations().forEach((animation) => animation.cancel());
  const away = "translateY(-96px)";
  const leave = cut.animate({ transform: ["none", away] }, { duration: 120, easing: "ease-in", fill: "forwards" });
  leave.onfinish = () => {
    setNav(nav);
    cut.animate(
      { transform: [away, "none"] },
      { delay: 240, duration: 320, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "backwards" }
    );
    leave.cancel();
  };
}

/**
 * Lekukan judul diam saat ganti halaman. Kalau teks barunya lebih panjang atau pendek, lebarnya
 * menyesuaikan perlahan. `text`: semua yang ikut menentukan lebar.
 */
function useTitleWidth(text: string | undefined) {
  const cutRef = useRef<HTMLDivElement>(null);
  const width = useRef(0);
  const resizing = useRef<Animation[]>([]);

  useLayoutEffect(() => {
    const cut = cutRef.current;
    if (!cut || !text) return;
    const from = resizing.current.some((a) => a.playState === "running")
      ? cut.offsetWidth
      : width.current;
    resizing.current.forEach((a) => a.cancel());
    const to = (width.current = cut.offsetWidth);
    if (!from || from === to || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const label = cut.lastElementChild as HTMLElement;
    const timing = { duration: 360, easing: "cubic-bezier(0.22, 1, 0.36, 1)" };
    resizing.current = [
      cut.animate({ width: [`${from}px`, `${to}px`] }, timing),
      // Teksnya langsung selebar aslinya, jadi tidak sempat terpotong "…" (+1: pembulatan)
      label.animate({ minWidth: Array(2).fill(`${label.offsetWidth + 1}px`) }, timing),
    ];
  }, [text]);

  return cutRef;
}

/** Nama menu di samping ikon, hanya saat sidebar dilipat. */
function NavTip({
  label,
  mini,
  children,
}: {
  label: string;
  mini: boolean;
  children: React.ReactElement;
}) {
  return (
    <Tooltip.Root disabled={!mini}>
      <Tooltip.Trigger delay={80} closeDelay={0} render={children} />
      <Tooltip.Portal>
        <Tooltip.Positioner side="right" sideOffset={14} className="z-[60]">
          <Tooltip.Popup className="hidden lg:block rounded-[10px] border border-white/10 bg-[var(--side2)] px-3 py-1.5 text-[13px] font-medium text-white shadow-lg transition duration-150 data-starting-style:-translate-x-1 data-starting-style:opacity-0 data-ending-style:opacity-0 motion-reduce:transition-none">
            {label}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

/**
 * Tonjolan hijau di sekitar menu saat sidebar dilipat; menyatu dengan bingkai di kiri.
 * Lebarnya 92px, jadi logo, ikon menu, dan akun semuanya berpusat di x = 46px.
 */
function NavBulge() {
  const curve = (
    <svg viewBox="0 0 92 72" className="block h-[72px] w-[92px]" fill="currentColor">
      <path d="M0 0H12C12 40 92 28 92 72.500H0Z" />
    </svg>
  );
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute -left-3.5 inset-y-0 hidden w-[92px] flex-col text-[var(--side)] lg:flex"
    >
      {curve}
      <div className="-my-px flex-1 bg-current" />
      <div className="-scale-y-100">{curve}</div>
    </div>
  );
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
  // Judul dan breadcrumb berganti bersamaan: yang lama bertahan sampai halaman baru siap
  const header = pageHeader?.header;
  const [heading, setHeading] = useState({ header, crumbs: scope?.crumbs });
  if (
    header?.pathname === pathname &&
    (heading.header !== header || heading.crumbs !== scope?.crumbs)
  ) {
    setHeading({ header, crumbs: scope?.crumbs });
  }
  const { title, subtitle } = heading.header ?? {};
  const crumbs = heading.crumbs?.length ? heading.crumbs : null;
  const cutRef = useTitleWidth(
    title && [title, crumbs ? crumbs.map((c) => c.label) : subtitle].join()
  );
  const mini = useNav() === "mini";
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
      const gap = 48;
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
  const accountHref = scope?.href("/admin/pengaturan", { tab: "akun" }) ?? null;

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
    <div data-app-shell data-scope-cut={scope ? "" : undefined} className="group/shell isolate min-h-screen grid grid-cols-1 lg:grid-cols-[var(--nav)_1fr] bg-[var(--bg)] lg:bg-[var(--side)] text-[var(--ink)]">
      {/* Alas panel konten; saat sidebar dilipat ia melebar ke belakang menu */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-y-3 right-3 left-[var(--panel)] -z-10 hidden rounded-[26px] group-data-scope-cut/shell:rounded-tr-none bg-[var(--bg)] lg:block"
      />

      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-30 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 w-[270px] lg:w-[calc(var(--nav)+2px)] lg:sticky lg:top-0 lg:h-screen z-40
          bg-[var(--side)] lg:bg-transparent text-[var(--side-ink)] border-r border-white/[0.08] lg:border-r-0 px-3.5 lg:pl-3.5 lg:pr-0 py-5 flex flex-col gap-1
          transition-transform duration-200 lg:translate-x-0 ${
            sidebarOpen ? "translate-x-0" : "-translate-x-full"
          }`}
      >
        <div className="flex items-center shrink-0 gap-3 px-2 pt-1 pb-3 lg:mr-3.5 transition-[padding] duration-[320ms] ease-[cubic-bezier(0.22,1,0.36,1)] mini:pt-[12.5px] mini:pr-0 mini:pb-[20px] mini:pl-[13.5px]">
          <div
            className={`w-14 h-14 mini:w-[40px] mini:h-[40px] mini:rounded-[12px] transition-[width,height] duration-[320ms] ease-[cubic-bezier(0.22,1,0.36,1)] rounded-[14px] shrink-0 flex items-center justify-center overflow-hidden shadow-xs ${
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
          <div className={`min-w-0 flex-1 ${FADE}`}>
            <div className="text-[#EEF6F0] text-[14px] font-semibold tracking-[-0.015em] leading-snug truncate">
              {brandTitle}
            </div>
            {outletSubtitle && (
              <span className="block text-[12px] font-normal leading-4 text-[var(--side-mut)] truncate mt-0.5">
                {outletSubtitle}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden w-11 h-11 min-w-[44px] min-h-[44px] grid place-items-center rounded-xl text-[var(--side-ink)] hover:bg-white/10 cursor-pointer shrink-0"
            aria-label="Tutup menu"
          >
            <X size={18} />
          </button>
        </div>

        <div className="relative flex min-h-0 flex-col transition-[padding] duration-[320ms] ease-[cubic-bezier(0.22,1,0.36,1)] mini:pt-9 mini:pb-[52px]">
          <NavBulge />
          {/* Hanya menu yang bergulir; tepinya memudar sebagai tanda masih ada isi.
              pb-12 = pudar 24px + lengkung menu aktif 24px, supaya lengkung menu terakhir tidak ikut pudar */}
          <nav
            ref={navRef}
            className="relative min-h-0 space-y-1 overflow-y-auto overflow-x-hidden overscroll-contain pb-12 mini:pb-6 [scrollbar-width:none] [mask-image:linear-gradient(to_bottom,transparent,#000_12px,#000_calc(100%-24px),transparent)] mini:[mask-image:linear-gradient(to_bottom,transparent_4px,#000_34px,#000_calc(100%-24px),transparent)]"
          >
            {indicator && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-0 right-0 z-0 rounded-full lg:rounded-r-none lg:rounded-l-full bg-[var(--bg)] mini:right-auto mini:left-[10px] mini:w-[47px] mini:rounded-[15px] mini:bg-white mini:shadow-[0_6px_16px_rgba(0,0,0,0.18)]"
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
                  className="pointer-events-none hidden lg:block mini:hidden overflow-visible absolute right-0 -top-6 w-6 h-6 text-[var(--bg)]"
                  fill="currentColor"
                >
                  <path d="M 24 0 L 27 0 L 27 27 L 0 27 L 0 24 A 24 24 0 0 0 24 0 Z" />
                </svg>
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="pointer-events-none hidden lg:block mini:hidden overflow-visible absolute right-0 -bottom-6 w-6 h-6 text-[var(--bg)]"
                  fill="currentColor"
                >
                  <path d="M 0 0 L 0 -3 L 27 -3 L 27 24 L 24 24 A 24 24 0 0 0 0 0 Z" />
                </svg>
              </div>
            )}

            {navGroups.map((group, index) => (
              <div
                key={group.group}
                className={`relative z-10 space-y-1 ${
                  index > 0
                    ? "mini:before:absolute mini:before:top-5 mini:before:left-[25px] mini:before:h-px mini:before:w-5 mini:before:bg-white/20"
                    : ""
                }`}
              >
                <div className={`text-[12px] font-semibold text-[var(--side-mut)] px-3 pt-3 pb-1 lg:pr-3.5 whitespace-nowrap overflow-hidden ${FADE}`}>
                  {group.group}
                </div>
                {group.items.map((item) => {
                  const active = activeHref === item.href;

                  return (
                    <NavTip key={item.href} label={item.label} mini={mini}>
                      <Link
                        href={scope?.href(item.href) ?? item.href}
                        ref={(el) => {
                          itemRefs.current[item.href] = el;
                        }}
                        onClick={(e) => {
                          if (e.ctrlKey || e.metaKey || e.shiftKey) return;
                          setPendingHref(item.href);
                          setSidebarOpen(false);
                        }}
                        className={`relative flex items-center gap-3 px-3.5 py-2.5 min-h-[44px] text-[13.5px] leading-5 transition-[color,background-color,margin] duration-200 mini:ml-[10px] mini:mr-0 mini:w-[47px] mini:pl-[14px] mini:rounded-[15px] ${
                          active
                            ? `${
                                indicator ? "" : "bg-[var(--bg)] "
                              }rounded-full lg:rounded-r-none lg:rounded-l-full text-[var(--ink)] font-semibold lg:pr-4`
                            : "lg:mr-3.5 rounded-full text-[var(--side-ink)] font-medium hover:bg-white/[0.08] hover:text-white"
                        }`}
                      >
                        <span
                          className={`shrink-0 transition-colors duration-200 ${
                            active
                              ? "text-[var(--brand)] mini:text-[#1E6B35] [&_svg]:stroke-[2.1]"
                              : "[&_svg]:stroke-[1.75]"
                          }`}
                        >
                          {item.icon}
                        </span>
                        <span className={`truncate ${FADE}`}>{item.label}</span>
                      </Link>
                    </NavTip>
                  );
                })}
              </div>
            ))}
          </nav>
        </div>

        <div className="mt-auto shrink-0 pt-2 lg:mr-3.5 transition-[padding] duration-[320ms] ease-[cubic-bezier(0.22,1,0.36,1)] mini:pb-[3px] mini:pl-[10px]">
          {role === "CASHIER" && (
            <NavTip label="Panduan kasir" mini={mini}>
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={() => {
                  setSidebarOpen(false);
                  setGuideOpen(true);
                }}
                className="mb-2 flex w-full min-h-[44px] items-center gap-3 rounded-full px-3.5 text-[13.5px] font-medium text-[var(--side-ink)] transition-colors hover:bg-white/[0.08] hover:text-white mini:w-[47px] mini:pl-[14.5px] mini:text-[var(--mut)] mini:hover:bg-[var(--in)] mini:hover:text-[var(--ink)] cursor-pointer"
              >
                <CircleHelp size={18} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
                <span className={`truncate ${FADE}`}>Panduan kasir</span>
              </button>
            </NavTip>
          )}
          <AccountMenu
            role={role}
            name={userName}
            roleLabel={roleLabel}
            mini={mini && !sidebarOpen}
            accountHref={accountHref}
            onNavigate={() => setSidebarOpen(false)}
            onLogout={() => {
              setSidebarOpen(false);
              setLogoutOpen(true);
            }}
          />
        </div>
      </aside>

      <div className="min-w-0 flex flex-col lg:my-3 lg:mr-3 lg:rounded-[26px] lg:group-data-scope-cut/shell:rounded-tr-none lg:overflow-clip lg:[overflow-clip-margin:1px] mini:overflow-visible">
        <div aria-hidden="true" className="scenery" />
        {/* Bingkai hijau tetap di tempat saat konten digulir. Bayangan tebal menutup sisi
            luar sudut membulat; clip-path menjaga tab aktif di kiri tetap menyatu. */}
        <div
          aria-hidden="true"
          className="hidden lg:block pointer-events-none fixed z-[21] top-3 right-3 bottom-3 left-[var(--panel)] rounded-[26px] group-data-scope-cut/shell:rounded-tr-none shadow-[0_0_0_24px_var(--side)] [clip-path:inset(-14px_-14px_-14px_-1px)]"
        />
        <header className="sticky top-0 lg:top-3 z-20 flex items-center justify-between gap-3 px-3.5 sm:px-5 lg:px-7 py-[5px] lg:py-3 bg-[var(--bg)]/90 backdrop-blur-md border-b border-[var(--line)] min-h-[54px] lg:min-h-[64px] lg:rounded-t-[26px] lg:group-data-scope-cut/shell:rounded-tr-none mini:rounded-tl-none mini:before:absolute mini:before:top-0 mini:before:-bottom-px mini:before:right-full mini:before:w-[calc(var(--nav)-var(--panel))] mini:before:border-b mini:before:border-[var(--line)]">
          <div ref={cutRef} className="title-cut flex items-center gap-2.5 lg:gap-1 xl:gap-2 min-w-0 max-lg:flex-1">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden w-11 h-11 min-w-[44px] min-h-[44px] rounded-[11px] border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] grid place-items-center shrink-0 active:scale-95 transition-transform cursor-pointer"
              aria-label="Buka menu"
            >
              <Menu size={18} />
            </button>
            <button
              type="button"
              onClick={(e) => switchNav(e.currentTarget.closest(".title-cut"), mini ? "full" : "mini")}
              aria-label={mini ? "Buka sidebar" : "Lipat sidebar"}
              title={mini ? "Buka sidebar" : "Lipat sidebar"}
              className="-ml-2 hidden size-11 shrink-0 place-items-center rounded-[12px] text-[var(--mut)] cursor-pointer transition-colors hover:bg-[var(--in)] hover:text-[var(--ink)] lg:grid"
            >
              {mini ? (
                <PanelLeftOpen size={20} aria-hidden="true" />
              ) : (
                <PanelLeftClose size={20} aria-hidden="true" />
              )}
            </button>
            {title && (
              <div
                key={title}
                className="min-w-0 flex-1 title-enter"
              >
                <h1 className="text-[18px] sm:text-[21px] xl:text-[26px] font-bold tracking-[-0.025em] text-[var(--ink)] leading-[1.2] truncate">
                  {title}
                </h1>
                {crumbs ? (
                  <GmBreadcrumb crumbs={crumbs} className="hidden lg:block" />
                ) : subtitle && (
                  <p className="hidden lg:block text-[13px] font-normal leading-[1.4] text-[var(--mut)] truncate">
                    {subtitle}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="hidden lg:flex items-center gap-2.5 shrink-0 self-stretch">
            <div
              ref={pageHeader?.setDesktopActionsEl}
              className="flex flex-wrap items-center justify-end gap-2 empty:hidden"
            />
            {scope && (
              <div className="scope-cut">
                <GmScopeBar pendingPath={pendingHref} />
              </div>
            )}
          </div>
        </header>

        <main
          className={`flex-1 px-3.5 sm:px-5 lg:px-7 pt-3.5 lg:pt-5 w-full lg:has-data-fill-screen:pb-4 ${
            role === "SM"
              ? "pb-36 lg:pb-24"
              : role === "CASHIER"
                ? "mx-auto max-w-[1280px] pb-24 lg:pb-10"
                : "pb-24 lg:pb-10"
          }`}
        >
          {crumbs ? (
            <GmBreadcrumb crumbs={crumbs} className="mb-1 lg:hidden" />
          ) : subtitle && (
            <p className={`${role === "CASHIER" ? "hidden sm:block" : ""} lg:hidden text-[12px] sm:text-[13px] font-normal leading-[1.4] text-[var(--mut)] mb-2.5`}>
              {subtitle}
            </p>
          )}
          <div className="mb-3.5 flex flex-wrap items-center gap-2 lg:hidden has-[>:only-child:empty]:hidden">
            {scope && <GmScopeBar pendingPath={pendingHref} />}
            <div
              ref={pageHeader?.setMobileActionsEl}
              className={`flex flex-wrap items-center gap-2 empty:hidden ${scope ? "grow" : "w-full"}`}
            />
          </div>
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
