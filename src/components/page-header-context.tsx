"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { createPortal } from "react-dom";

interface PageHeaderState {
  pathname: string;
  title: string;
  subtitle?: string;
}

interface PageHeaderContextValue {
  /** Judul halaman terakhir; bertahan sampai halaman berikutnya mengirim judulnya. */
  header: PageHeaderState | null;
  actionsEl: HTMLDivElement | null;
  setDesktopActionsEl: (el: HTMLDivElement | null) => void;
  setMobileActionsEl: (el: HTMLDivElement | null) => void;
  setHeader: (header: PageHeaderState) => void;
}

const PageHeaderContext = createContext<PageHeaderContextValue | null>(null);

export function PageHeaderProvider({ children }: { children: React.ReactNode }) {
  const [header, setHeader] = useState<PageHeaderState | null>(null);
  const [desktopActionsEl, setDesktopActionsEl] = useState<HTMLDivElement | null>(null);
  const [mobileActionsEl, setMobileActionsEl] = useState<HTMLDivElement | null>(null);
  const [isDesktop, setIsDesktop] = useState(true);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(min-width: 1024px)");
    const sync = () => setIsDesktop(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const actionsEl = isDesktop ? desktopActionsEl : mobileActionsEl;

  return (
    <PageHeaderContext.Provider
      value={{
        header,
        actionsEl,
        setDesktopActionsEl,
        setMobileActionsEl,
        setHeader,
      }}
    >
      {children}
    </PageHeaderContext.Provider>
  );
}

export function usePageHeader() {
  return useContext(PageHeaderContext);
}

export function PageHeaderBridge({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  const ctx = usePageHeader();
  const pathname = usePathname();
  const setHeader = ctx?.setHeader;

  useEffect(() => {
    setHeader?.({ pathname, title, subtitle });
  }, [pathname, title, subtitle, setHeader]);

  if (!ctx) {
    return (
      <div className="flex flex-wrap items-center gap-3 mb-5">
        <div className="min-w-0">
          <h1
            className="text-[20px] sm:text-[24px] lg:text-[31px] font-bold tracking-[-0.025em] text-[var(--ink)] leading-[1.2] text-balance"
          >
            {title}
          </h1>
          {subtitle && (
            <p className="text-[12.5px] lg:text-[13.5px] font-normal leading-[1.4] text-[var(--mut)] mt-0.5 text-pretty">
              {subtitle}
            </p>
          )}
        </div>
        <div className="flex-1" />
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    );
  }

  if (actions && ctx.actionsEl) {
    return createPortal(actions, ctx.actionsEl);
  }

  return null;
}
