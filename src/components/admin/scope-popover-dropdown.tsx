"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, X } from "lucide-react";

export interface ScopeDropdownOption {
  value: string;
  title: string;
  description: string;
  icon: React.ReactNode;
  badge?: string;
}

/**
 * Popover dropdown 2-kolom pada desktop dan Bottom Sheet native pada layar HP
 * untuk pemilih Brand & Outlet GM.
 */
export function ScopePopoverDropdown({
  ariaLabel,
  value,
  options,
  onChange,
  panelWidthClass = "lg:w-[460px]",
}: {
  ariaLabel: string;
  value: string;
  options: ScopeDropdownOption[];
  onChange: (nextValue: string) => void;
  panelWidthClass?: string;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedOption = options.find((o) => o.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;

    function handleClickOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
      }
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
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex items-center justify-between gap-2 min-h-[44px] lg:min-h-0 rounded-[12px] px-3.5 py-2 text-[13px] lg:text-[13.5px] font-medium border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]/35 ${
          open
            ? "bg-[var(--in)] border-[var(--brand)]/45 text-[var(--ink)]"
            : "bg-[var(--card)] border-[var(--line)] text-[var(--ink)] hover:border-[var(--brand)]/40"
        }`}
        style={!open ? { boxShadow: "var(--sh)" } : undefined}
      >
        <span className="max-w-[125px] sm:max-w-[170px] lg:max-w-[112px] xl:max-w-[170px] truncate">
          {selectedOption?.title}
        </span>
        <ChevronDown
          size={15}
          className={`text-[var(--mut)] shrink-0 transition-transform duration-150 ${
            open ? "rotate-180 text-[var(--ink)]" : ""
          }`}
        />
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 bg-black/35 backdrop-blur-[1px] z-40 sm:hidden"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />

          <div
            role="listbox"
            aria-label={ariaLabel}
            className={`fixed inset-x-3 bottom-3 max-h-[75dvh] sm:absolute sm:inset-auto sm:left-0 sm:top-full sm:mt-2.5 sm:w-[420px] sm:max-h-none lg:left-auto lg:right-0 ${panelWidthClass} z-50 rounded-[20px] sm:rounded-[16px] border border-[var(--line)] bg-[var(--card)] p-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0.75rem))] sm:p-2.5 flex flex-col`}
            style={{
              boxShadow:
                "0 12px 36px -8px rgba(16, 51, 31, 0.25), 0 4px 12px -2px rgba(16, 51, 31, 0.08)",
            }}
          >
            {/* Header Bottom Sheet Khusus Mobile */}
            <div className="sm:hidden flex items-center justify-between px-1 pb-2.5 mb-2 border-b border-[var(--line)]">
              <span className="text-[13.5px] font-bold text-[var(--ink)]">
                {ariaLabel}
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Tutup pilihan"
                className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-full bg-[var(--in)] text-[var(--mut)] grid place-items-center cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {/* Caret pointer ke trigger (Desktop) */}
            <span
              aria-hidden="true"
              className="hidden lg:block absolute -top-1.5 right-6 w-3 h-3 rotate-45 bg-[var(--card)] border-l border-t border-[var(--line)]"
            />

            <div className="relative grid grid-cols-1 sm:grid-cols-2 gap-1.5 sm:gap-1 max-h-[58vh] sm:max-h-[360px] overflow-y-auto">
              {options.map((opt) => {
                const selected = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                    }}
                    className={`group flex items-start gap-2.5 rounded-[12px] sm:rounded-[11px] px-3 py-3 sm:py-2.5 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]/35 ${
                      selected
                        ? "bg-[var(--mint)]/70"
                        : "hover:bg-[var(--in)] active:bg-[var(--in)]"
                    }`}
                  >
                    <span
                      className={`mt-0.5 shrink-0 ${
                        selected
                          ? "text-[var(--brand)]"
                          : "text-[var(--mut)] group-hover:text-[var(--ink)]"
                      }`}
                    >
                      {opt.icon}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-[13px] font-semibold text-[var(--ink)] leading-snug truncate">
                          {opt.title}
                        </span>
                        {selected ? (
                          <Check
                            size={14}
                            className="text-[var(--brand)] shrink-0"
                          />
                        ) : (
                          opt.badge && (
                            <span className="text-[10.5px] font-medium text-[var(--mut)] shrink-0">
                              {opt.badge}
                            </span>
                          )
                        )}
                      </div>
                      <p className="text-[11.5px] leading-snug text-[var(--mut)] mt-0.5 line-clamp-2 text-pretty">
                        {opt.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
