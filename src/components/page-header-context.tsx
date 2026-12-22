"use client";

import React, { createContext, useCallback, useContext, useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";

interface PageHeaderState {
  id: string;
  title: string;
  subtitle?: string;
  titleClassName?: string;
}

interface PageHeaderContextValue {
  header: PageHeaderState | null;
  actionsEl: HTMLDivElement | null;
  setDesktopActionsEl: (el: HTMLDivElement | null) => void;
  setMobileActionsEl: (el: HTMLDivElement | null) => void;
  setHeader: (
    id: string,
    title: string,
    subtitle?: string,
    titleClassName?: string
  ) => void;
  clearHeader: (id: string) => void;
}

const PageHeaderContext = createContext<PageHeaderContextValue | null>(null);

export function PageHeaderProvider({ children }: { children: React.ReactNode }) {
  const [header, setHeaderState] = useState<PageHeaderState | null>(null);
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

  const setHeader = useCallback(
    (id: string, title: string, subtitle?: string, titleClassName?: string) => {
      setHeaderState({ id, title, subtitle, titleClassName });
    },
    []
  );

  const clearHeader = useCallback((id: string) => {
    setHeaderState((prev) => (prev?.id === id ? null : prev));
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
        clearHeader,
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
  titleClassName,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  titleClassName?: string;
}) {
  const ctx = usePageHeader();
  const id = useId();
  const setHeader = ctx?.setHeader;
  const clearHeader = ctx?.clearHeader;

  useEffect(() => {
    if (!setHeader || !clearHeader) return;
    setHeader(id, title, subtitle, titleClassName);
    return () => clearHeader(id);
  }, [id, title, subtitle, titleClassName, setHeader, clearHeader]);

  if (!ctx) {
    return (
      <div className="flex flex-wrap items-center gap-3 mb-5">
        <div className="min-w-0">
          <h1
            className={
              titleClassName ??
              "text-[20px] sm:text-[24px] lg:text-[31px] font-bold tracking-[-0.025em] text-[var(--ink)] leading-[1.2] text-balance"
            }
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
