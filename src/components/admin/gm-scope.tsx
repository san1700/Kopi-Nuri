"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useOptimistic,
  useTransition,
  type ReactNode,
} from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Building2, ChevronRight, Layers, MapPin, Store } from "lucide-react";
import { ScopePopoverDropdown } from "@/components/admin/scope-popover-dropdown";
import { cardClass } from "@/components/ui/data-tools";
import { StatusPill } from "@/components/ui/kopi-ui";

/*
 * Brand dan Outlet yang sedang dilihat GM. Disimpan di URL dan dibawa ke semua menu.
 * Pilihan terakhir juga diingat selama tab browser terbuka, untuk alamat tanpa pilihan.
 */

export interface ScopeBrand {
  id: string;
  name: string;
  isActive: boolean;
}
export interface ScopeOutlet extends ScopeBrand {
  brandId: string;
}
export interface GmScopeData {
  brands: ScopeBrand[];
  outlets: ScopeOutlet[];
}

const STORAGE_KEY = "gm-scope";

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
  // Pilihan baru yang halamannya masih dimuat; kembali `null` setelah URL menyusul
  const [choice, setChoice] = useOptimistic<{ brandId: string; branchId: string } | null>(null);

  useEffect(() => {
    if (!data) return;
    if (urlBrandId || urlBranchId) {
      const { brand, outlet } = resolveScope(data, urlBrandId, urlBranchId);
      sessionStorage.setItem(STORAGE_KEY, `${brand?.id ?? ""}|${outlet?.id ?? ""}`);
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
    return {
      ...data,
      ...current,
      brandId: current.brand?.id,
      branchId: current.outlet?.id,
      /** Pilihan terbaru, mendahului isi halaman yang masih dimuat. */
      chosen,
      pending,
      setScope,
      /** Alamat halaman lain dengan Brand dan Outlet yang terakhir dipilih. */
      href: (path: string, extra: Record<string, string> = {}) =>
        withScope(path, new URLSearchParams(extra), chosen),
    };
  }, [data, urlBrandId, urlBranchId, choice, pending, setScope]);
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

/** Halaman yang datanya milik Brand, bukan per outlet. */
const BRAND_ONLY = ["/admin/reward", "/admin/whatsapp"];

/** `pendingPath`: menu yang sudah diklik tetapi halamannya belum terbuka. */
export function GmScopeBar({ pendingPath }: { pendingPath?: string | null }) {
  const scope = useGmScope();
  const pathname = usePathname();
  if (!scope) return null;

  const { brands, outlets, pending } = scope;
  const brandId = scope.chosen.brand?.id;
  const branchId = scope.chosen.outlet?.id;
  const brandName = new Map(brands.map((b) => [b.id, b.name]));
  const shownOutlets = brandId ? outlets.filter((o) => o.brandId === brandId) : outlets;
  const choose = (nextBrand: string, nextBranch: string) =>
    scope.setScope(nextBrand, nextBranch, pendingPath);

  return (
    <div
      aria-busy={pending}
      className={`flex flex-wrap items-center gap-2 transition-opacity ${pending ? "opacity-60" : ""}`}
    >
      <ScopePopoverDropdown
        ariaLabel="Pilih Brand"
        value={brandId ?? ""}
        // Memilih Brand yang sama tidak melepas outletnya
        onChange={(id) => id !== (brandId ?? "") && choose(id, "")}
        panelWidthClass="lg:w-[440px]"
        options={[
          {
            value: "",
            title: "Semua Brand",
            description: `${brands.length} brand`,
            icon: <Layers size={16} />,
          },
          ...brands.map((b) => ({
            value: b.id,
            title: b.name,
            description: `${outlets.filter((o) => o.brandId === b.id).length} outlet`,
            badge: b.isActive ? undefined : "Belum rilis",
            icon: <Building2 size={16} />,
          })),
        ]}
      />
      {!BRAND_ONLY.some((p) => pathname.startsWith(p)) && (
        <ScopePopoverDropdown
          ariaLabel="Pilih Outlet"
          value={branchId ?? ""}
          onChange={(id) =>
            choose(id ? outlets.find((o) => o.id === id)!.brandId : (brandId ?? ""), id)
          }
          panelWidthClass="lg:w-[480px]"
          options={[
            {
              value: "",
              title: "Semua Outlet",
              description: `${shownOutlets.length} outlet`,
              icon: <Store size={16} />,
            },
            ...shownOutlets.map((o) => ({
              value: o.id,
              title: o.name,
              description: brandName.get(o.brandId) ?? "",
              badge: o.isActive ? undefined : "Nonaktif",
              icon: <MapPin size={16} />,
            })),
          ]}
        />
      )}
    </div>
  );
}

/** Daftar pilihan untuk halaman yang hanya bisa dibuka untuk satu Brand atau satu Outlet. */
export function ScopeChooser({ need, reason }: { need: "brand" | "outlet"; reason: string }) {
  const scope = useGmScope();
  if (!scope) return null;
  const brandName = new Map(scope.brands.map((b) => [b.id, b.name]));
  const items =
    need === "brand"
      ? scope.brands.map((b) => ({
          ...b,
          note: `${scope.outlets.filter((o) => o.brandId === b.id).length} outlet`,
          pick: () => scope.setScope(b.id, ""),
        }))
      : scope.outlets
          .filter((o) => !scope.brandId || o.brandId === scope.brandId)
          .map((o) => ({
            ...o,
            note: brandName.get(o.brandId) ?? "",
            pick: () => scope.setScope(o.brandId, o.id),
          }));
  const Icon = need === "brand" ? Building2 : Store;

  return (
    <section className={cardClass}>
      <h2 className="text-[16.5px] font-bold tracking-[-0.02em]">
        Pilih {need === "brand" ? "Brand" : "Outlet"} dulu
      </h2>
      <p className="mt-0.5 text-[13px] text-[var(--mut)]">{reason}</p>
      <ul className="mt-3.5 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((it) => (
          <li key={it.id}>
            <button
              type="button"
              onClick={it.pick}
              className="flex min-h-[60px] w-full items-center gap-3 rounded-[14px] border border-[var(--line)] px-3 py-2 text-left cursor-pointer transition-colors hover:border-[var(--brand)] hover:bg-[var(--bg)]"
            >
              <span
                aria-hidden="true"
                className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-[var(--mint)] text-[var(--brand)]"
              >
                <Icon size={17} />
              </span>
              <span className="min-w-0 flex-1">
                <b className="block truncate text-[14px] leading-snug">{it.name}</b>
                <span className="block truncate text-[12.5px] text-[var(--mut)]">{it.note}</span>
              </span>
              {!it.isActive && (
                <StatusPill variant="neutral">
                  {need === "brand" ? "Belum rilis" : "Nonaktif"}
                </StatusPill>
              )}
              <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-[var(--mut)]" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
