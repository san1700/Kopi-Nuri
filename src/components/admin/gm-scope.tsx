"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useOptimistic,
  useRef,
  useTransition,
  type ReactNode,
} from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronRight, Layers, MapPin, Store } from "lucide-react";
import { ScopePicker } from "@/components/admin/scope-popover-dropdown";
import { BrandLogo } from "@/components/ui/brand-logo";

/*
 * Brand dan Outlet yang sedang dilihat GM. Disimpan di URL dan dibawa ke semua menu.
 * Pilihan terakhir juga diingat selama tab browser terbuka, untuk alamat tanpa pilihan.
 */

interface ScopeItem {
  id: string;
  name: string;
  isActive: boolean;
}
export interface ScopeBrand extends ScopeItem {
  logoUrl: string | null;
  primaryColor: string;
}
export interface ScopeOutlet extends ScopeItem {
  brandId: string;
}
export interface GmScopeData {
  brands: ScopeBrand[];
  outlets: ScopeOutlet[];
}

const STORAGE_KEY = "gm-scope";

/**
 * Halaman yang dibuka dengan kartu Brand, lalu outlet kalau datanya per outlet.
 * `all`: nama daftar lengkapnya (`?semua=1`), kalau ada.
 */
const CARD_PAGES: Record<string, { need: "brand" | "outlet"; all?: string }> = {
  "/admin/member": { need: "outlet", all: "Semua member" },
  "/admin/riwayat": { need: "outlet", all: "Semua riwayat" },
  "/admin/stok-merch": { need: "outlet" },
  "/admin/outlet": { need: "brand" },
  "/admin/whatsapp": { need: "brand" },
  "/admin/pengaturan": { need: "brand" },
};

/** Outlet yang tidak cocok dengan Brand-nya dianggap tidak dipilih. */
function resolveScope(data: GmScopeData, brandId?: string | null, branchId?: string | null) {
  const outlet =
    data.outlets.find(
      (o) => o.id === branchId && (!brandId || brandId === "ALL" || o.brandId === brandId)
    ) ?? null;
  const brand = data.brands.find((b) => b.id === (outlet?.brandId ?? brandId)) ?? null;
  return { brand, outlet };
}

/** Alamat dengan Brand dan Outlet ini, menggantikan yang ada di `params`. */
function withScope(
  path: string,
  params: URLSearchParams,
  { brand, outlet }: ReturnType<typeof resolveScope>
) {
  params.delete("brandId");
  params.delete("branchId");
  if (brand) params.set("brandId", brand.id);
  if (outlet) params.set("branchId", outlet.id);
  return params.size ? `${path}?${params}` : path;
}

function useScopeState(data: GmScopeData | null) {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const urlBrandId = params.get("brandId");
  const urlBranchId = params.get("branchId");
  // Di Pengaturan hanya tab pertama yang isinya per Brand
  const page =
    pathname === "/admin/pengaturan" && (params.get("tab") ?? "aturan") !== "aturan"
      ? undefined
      : CARD_PAGES[pathname];
  const allLabel = page?.all;
  const needsOutlet = page?.need === "outlet";
  /** Daftar tanpa memilih outlet diminta langsung, lewat tombolnya atau tautan pencarian. */
  const showAll = Boolean(allLabel) && (params.has("semua") || Boolean(params.get("search")));
  const lastPath = useRef<string | null>(null);
  // Pilihan baru yang halamannya masih dimuat; kembali `null` setelah URL menyusul
  const [choice, setChoice] = useOptimistic<{ brandId: string; branchId: string } | null>(null);

  useEffect(() => {
    if (!data) return;
    const samePage = lastPath.current === pathname;
    lastPath.current = pathname;
    if (urlBrandId || urlBranchId) {
      const { brand, outlet } = resolveScope(data, urlBrandId, urlBranchId);
      sessionStorage.setItem(STORAGE_KEY, `${brand?.id ?? ""}|${outlet?.id ?? ""}`);
      return;
    }
    // Pilihan hilang di halaman yang sama berarti dilepas, misalnya lewat tombol Back
    if (samePage) {
      sessionStorage.setItem(STORAGE_KEY, "|");
      return;
    }
    const last = resolveScope(data, ...(sessionStorage.getItem(STORAGE_KEY) ?? "").split("|"));
    if (last.brand) {
      router.replace(withScope(pathname, new URLSearchParams(params), last), { scroll: false });
    }
  }, [data, urlBrandId, urlBranchId, params, pathname, router]);

  /** `path` diisi saat GM sudah mengklik menu lain yang belum selesai dibuka. */
  const setScope = useCallback(
    (brandId: string, branchId: string, path?: string | null) => {
      if (!data) return;
      const target = path ?? pathname;
      const kept = new URLSearchParams(target === pathname ? window.location.search : "");
      kept.delete("semua");
      if (!branchId) kept.delete("search");
      sessionStorage.setItem(STORAGE_KEY, `${brandId}|${branchId}`);
      startTransition(() => {
        setChoice({ brandId, branchId });
        router.push(withScope(target, kept, resolveScope(data, brandId, branchId)), {
          scroll: false,
        });
      });
    },
    [data, pathname, router, setChoice]
  );

  return useMemo(() => {
    if (!data) return null;
    const current = resolveScope(data, urlBrandId, urlBranchId);
    const chosen = choice ? resolveScope(data, choice.brandId, choice.branchId) : current;
    const brand = chosen.brand;
    const outlet = needsOutlet ? chosen.outlet : null;
    const crumbs: Crumb[] = [];
    if (page && (brand || showAll)) {
      crumbs.push({ label: "Semua Brand", go: () => setScope("", "") });
      if (brand) {
        const go = outlet || showAll ? () => setScope(brand.id, "") : undefined;
        crumbs.push({ label: brand.name, go });
      }
      if (outlet) crumbs.push({ label: outlet.name });
      else if (showAll && allLabel) crumbs.push({ label: allLabel });
    }
    return {
      ...data,
      ...current,
      brandId: current.brand?.id,
      branchId: current.outlet?.id,
      /** Pilihan terbaru, mendahului isi halaman yang masih dimuat. */
      chosen,
      pending,
      setScope,
      /** Outlet belum dipilih di halaman yang dibuka dengan kartu. */
      showCards: needsOutlet && !current.outlet && !showAll,
      allLabel,
      /** Kosong kalau halaman ini tidak punya breadcrumb. */
      crumbs,
      /** Alamat halaman lain dengan Brand dan Outlet yang terakhir dipilih. */
      href: (path: string, extra: Record<string, string> = {}) =>
        withScope(path, new URLSearchParams(extra), chosen),
    };
  }, [data, urlBrandId, urlBranchId, choice, pending, setScope, page, needsOutlet, allLabel, showAll]);
}

const GmScopeContext = createContext<ReturnType<typeof useScopeState>>(null);

export function GmScopeProvider({
  data,
  children,
}: {
  data: GmScopeData | null;
  children: ReactNode;
}) {
  return <GmScopeContext.Provider value={useScopeState(data)}>{children}</GmScopeContext.Provider>;
}

/** `null` untuk SM dan kasir, yang selalu terikat ke outletnya sendiri. */
export function useGmScope() {
  return useContext(GmScopeContext);
}

/** Halaman yang dibuka per Brand, jadi pemilihnya tidak menawarkan outlet. */
const BRAND_ONLY = ["/admin/outlet", "/admin/reward", "/admin/whatsapp"];

/** `pendingPath`: menu yang sudah diklik tetapi halamannya belum terbuka. */
export function GmScopeBar({ pendingPath }: { pendingPath?: string | null }) {
  const scope = useGmScope();
  const pathname = usePathname();
  if (!scope) return null;

  const { brands, outlets, pending } = scope;
  const { brand, outlet } = scope.chosen;
  const brandId = brand?.id ?? "";
  const brandOnly = BRAND_ONLY.some((p) => pathname.startsWith(p));
  const brandById = new Map(brands.map((b) => [b.id, b]));
  const shownOutlets = brandId ? outlets.filter((o) => o.brandId === brandId) : outlets;
  const choose = (nextBrand: string, nextBranch: string) =>
    scope.setScope(nextBrand, nextBranch, pendingPath);

  return (
    <div
      aria-busy={pending}
      className={`transition-opacity ${pending ? "opacity-60" : ""}`}
    >
      <ScopePicker
        icon={
          brand ? (
            <BrandLogo brand={brand} className="size-7 rounded-[9px] text-[10px] lg:size-9 lg:rounded-[11px] lg:text-[12px]" />
          ) : (
            <Layers size={16} aria-hidden="true" className="ml-1.5 shrink-0 opacity-80 lg:size-5" />
          )
        }
        label={(!brandOnly && outlet?.name) || brand?.name || "Semua Brand"}
        detail={!brandOnly && outlet ? brand?.name : `${shownOutlets.length} outlet`}
        brandId={brandId}
        branchId={outlet?.id ?? ""}
        // Memilih Brand yang sama tidak melepas outletnya
        onBrand={(id) => id !== brandId && choose(id, "")}
        onOutlet={(id) => choose(id ? outlets.find((o) => o.id === id)!.brandId : brandId, id)}
        brands={[
          {
            value: "",
            title: "Semua Brand",
            description: `${brands.length} brand`,
            icon: (
              <OptionIcon>
                <Layers size={16} />
              </OptionIcon>
            ),
          },
          ...brands.map((b) => ({
            value: b.id,
            title: b.name,
            description: `${outlets.filter((o) => o.brandId === b.id).length} outlet`,
            badge: b.isActive ? undefined : "Belum rilis",
            icon: <BrandLogo brand={b} />,
          })),
        ]}
        outlets={
          brandOnly
            ? null
            : [
                {
                  value: "",
                  title: "Semua Outlet",
                  description: `${shownOutlets.length} outlet`,
                  icon: (
                    <OptionIcon>
                      <Store size={16} />
                    </OptionIcon>
                  ),
                },
                ...shownOutlets.map((o) => ({
                  value: o.id,
                  title: o.name,
                  description: brandId
                    ? o.isActive
                      ? "Aktif"
                      : "Nonaktif"
                    : (brandById.get(o.brandId)?.name ?? ""),
                  badge: brandId || o.isActive ? undefined : "Nonaktif",
                  icon: (
                    <OptionIcon>
                      <MapPin size={16} />
                    </OptionIcon>
                  ),
                })),
              ]
        }
      />
    </div>
  );
}

function OptionIcon({ children }: { children: ReactNode }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-[var(--in)] text-[var(--mut)]"
    >
      {children}
    </span>
  );
}

export interface Crumb {
  label: string;
  go?: () => void;
}

/** Letak data yang sedang dilihat; tiap bagian kecuali yang terakhir kembali ke tingkat itu. */
export function GmBreadcrumb({ crumbs, className }: { crumbs: Crumb[]; className: string }) {
  return (
    <nav data-leave aria-label="Breadcrumb" className={className}>
      <ol className="flex min-w-0 items-center gap-1 text-[13px] leading-[1.4]">
        {crumbs.map(({ label, go }, i) => (
          <li key={label} className="flex min-w-0 items-center gap-1 last:shrink-0 max-lg:last:shrink">
            {i > 0 && (
              <ChevronRight size={14} aria-hidden="true" className="shrink-0 text-[var(--mut)]" />
            )}
            {go ? (
              <button
                type="button"
                onClick={go}
                className="relative truncate rounded-[6px] text-[var(--brand)] cursor-pointer hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--brand)]/50 max-lg:min-h-[40px]"
              >
                {label}
              </button>
            ) : (
              <span aria-current="page" className="truncate font-medium text-[var(--ink)]">
                {label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
