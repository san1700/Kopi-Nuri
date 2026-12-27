"use client";

import type { ReactNode } from "react";
import { Popover } from "@base-ui/react/popover";
import { Info } from "lucide-react";

/** Ikon info: keterangan muncul saat hover, atau saat diketuk di HP. */
export function InfoTip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Popover.Root>
      <Popover.Trigger
        openOnHover
        delay={100}
        aria-label={`Info ${label}`}
        className="relative z-[1] inline-grid size-5 shrink-0 cursor-help place-items-center rounded-full text-[var(--mut)] after:absolute after:-inset-2.5 after:content-[''] hover:text-[var(--brand)] data-popup-open:text-[var(--brand)]"
      >
        <Info size={14} aria-hidden="true" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={6} collisionPadding={12} className="z-[60]">
          <Popover.Popup
            initialFocus={false}
            className="max-w-[260px] rounded-[12px] border border-white/10 bg-[var(--side)] px-3.5 py-2.5 text-[12.5px] leading-relaxed text-white shadow-lg outline-none transition duration-150 data-starting-style:scale-95 data-starting-style:opacity-0 data-ending-style:scale-95 data-ending-style:opacity-0 motion-reduce:transition-none"
          >
            {children}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
