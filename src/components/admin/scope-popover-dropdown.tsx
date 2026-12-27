"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, X } from "lucide-react";

export interface ScopeOption {
  value: string;
  title: string;
  description: string;
  icon: ReactNode;
  badge?: string;
}

/**
 * Pemilih Brand dan Outlet GM dalam satu tombol: dua kolom di layar lebar, bottom sheet di HP.
 * Panel tetap terbuka setelah Brand dipilih supaya outletnya bisa langsung dipilih.
 */
export function ScopePicker({
  icon,
  label,
  detail,
  brandId,
  branchId,
  brands,
  outlets,
  onBrand,
  onOutlet,
}: {
  icon: ReactNode;
  label: string;
  /** Baris kedua tombol, hanya di desktop. */
  detail?: string;
  brandId: string;
  branchId: string;
  brands: ScopeOption[];
  /** `null` di halaman yang datanya milik Brand. */
  outlets: ScopeOption[] | null;
  onBrand: (id: string) => void;
  onOutlet: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const title = outlets ? "Pilih Brand dan Outlet" : "Pilih Brand";

  useEffect(() => {
    if (!open) return;

    function handleClickOutside(e: MouseEvent) {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      setOpen(false);
      triggerRef.current?.focus();
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-label={`${title}. Sekarang: ${label}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex min-h-[44px] items-center gap-2 rounded-[12px] border bg-[var(--card)] py-1.5 pr-3 pl-2 text-[13px] font-medium text-[var(--ink)] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]/35 lg:h-[52px] lg:gap-2.5 lg:rounded-[17px] lg:border-transparent lg:bg-[var(--side2)] lg:py-0 lg:text-left lg:text-[13.5px] lg:leading-[1.25] lg:font-semibold lg:text-white lg:hover:brightness-115 lg:focus-visible:ring-inset lg:focus-visible:ring-white/70 ${
          open ? "border-[var(--brand)]/45" : "border-[var(--line)]"
        }`}
      >
        {icon}
        <span className="max-w-[210px] truncate lg:max-w-[112px] xl:max-w-[220px]">
          {label}
          {detail && (
            <span className="hidden truncate text-[12px] font-normal text-[#D5EAD9] lg:block">
              {detail}
            </span>
          )}
        </span>
        <ChevronDown
          size={15}
          aria-hidden="true"
          className={`shrink-0 opacity-70 transition-transform duration-150 ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-40 bg-black/35 backdrop-blur-[1px] sm:hidden"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />

          <div
            role="dialog"
            aria-label={title}
            className={`fixed inset-x-3 bottom-3 z-50 flex max-h-[80dvh] flex-col rounded-[20px] border border-[var(--line)] bg-[var(--card)] p-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0.75rem))] text-[var(--ink)] sm:absolute sm:inset-auto sm:left-0 sm:top-full sm:mt-2 sm:max-h-none sm:rounded-[18px] sm:p-2 lg:left-auto lg:right-2 lg:mt-4 ${
              outlets ? "sm:w-[540px]" : "sm:w-[280px]"
            }`}
            style={{
              boxShadow:
                "0 12px 36px -8px rgba(16, 51, 31, 0.25), 0 4px 12px -2px rgba(16, 51, 31, 0.08)",
            }}
          >
            <div className="mb-1 flex items-center justify-between pl-1 sm:hidden">
              <span className="text-[14px] font-bold">{title}</span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Tutup pilihan"
                className="grid h-10 min-h-[40px] w-10 min-w-[40px] place-items-center rounded-full bg-[var(--in)] text-[var(--mut)] cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div
              className={`min-h-0 overflow-y-auto ${outlets ? "sm:grid sm:grid-cols-2 sm:overflow-visible" : ""}`}
            >
              <OptionList
                heading="Brand"
                options={brands}
                value={brandId}
                onPick={(id) => {
                  onBrand(id);
                  if (!id || !outlets) setOpen(false);
                }}
              />
              {outlets && (
                <OptionList
                  heading="Outlet"
                  options={outlets}
                  value={branchId}
                  className="max-sm:mt-2 max-sm:border-t max-sm:pt-2 border-[var(--line)] sm:ml-2 sm:border-l sm:pl-2"
                  onPick={(id) => {
                    onOutlet(id);
                    setOpen(false);
                  }}
                />
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function OptionList({
  heading,
  options,
  value,
  onPick,
  className = "",
}: {
  heading: string;
  options: ScopeOption[];
  value: string;
  onPick: (id: string) => void;
  className?: string;
}) {
  return (
    <div className={`min-w-0 ${className}`}>
      <p className="px-2.5 pt-1 pb-1.5 text-[12px] font-medium text-[var(--mut)]">{heading}</p>
      <ul className="flex flex-col gap-0.5 sm:max-h-[360px] sm:overflow-y-auto">
        {options.map((opt) => {
          const selected = opt.value === value;
          return (
            <li key={opt.value}>
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => onPick(opt.value)}
                className={`flex w-full items-center gap-2.5 rounded-[12px] px-2.5 py-2 text-left cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--brand)]/50 ${
                  selected ? "bg-[var(--mint)]/70" : "hover:bg-[var(--in)] active:bg-[var(--in)]"
                }`}
              >
                {opt.icon}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold leading-snug">
                    {opt.title}
                  </span>
                  <span className="block truncate text-[12px] leading-snug text-[var(--mut)]">
                    {opt.badge ? `${opt.description} · ${opt.badge}` : opt.description}
                  </span>
                </span>
                {selected && (
                  <Check size={15} aria-hidden="true" className="shrink-0 text-[var(--brand)]" />
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
