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
  setActionsEl: (el: HTMLDivElement | null) => void;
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
  const [actionsEl, setActionsEl] = useState<HTMLDivElement | null>(null);

  const setHeader = useCallback(
    (id: string, title: string, subtitle?: string, titleClassName?: string) => {
      setHeaderState({ id, title, subtitle, titleClassName });
    },
    []
  );

  const clearHeader = useCallback((id: string) => {
    setHeaderState((prev) => (prev?.id === id ? null : prev));
  }, []);

  return (
    <PageHeaderContext.Provider
      value={{ header, actionsEl, setActionsEl, setHeader, clearHeader }}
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
              "text-[20px] md:text-[22px] font-semibold tracking-[-0.02em] text-[var(--ink)] leading-[1.25] text-balance"
            }
          >
            {title}
          </h1>
          {subtitle && (
            <p className="text-[13px] md:text-[13.5px] font-normal leading-[1.4] text-[var(--mut)] mt-0.5 text-pretty">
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
