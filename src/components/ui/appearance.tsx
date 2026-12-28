"use client";

import { useSyncExternalStore } from "react";
import { Toaster, type ToasterProps } from "sonner";

/*
 * Tampilan pilihan pengguna disimpan per perangkat dan dipasang sebagai atribut di <html>.
 * APPEARANCE_SCRIPT di layout akar memasangnya sebelum halaman digambar, jadi tidak ada kedipan.
 */
const KEYS = { theme: "kopi-theme", nav: "kopi-nav" } as const;
type Setting = keyof typeof KEYS;

export type Theme = "light" | "dark";
export type Nav = "full" | "mini";

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  // Tab lain ikut berubah
  const onStorage = (e: StorageEvent) => {
    const setting = (Object.keys(KEYS) as Setting[]).find((s) => KEYS[s] === e.key);
    if (!setting || !e.newValue) return;
    document.documentElement.dataset[setting] = e.newValue;
    listener();
  };
  listeners.add(listener);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function save(setting: Setting, value: string) {
  document.documentElement.dataset[setting] = value;
  try {
    localStorage.setItem(KEYS[setting], value);
  } catch {
    // Penyimpanan diblokir: pilihan tetap berlaku sampai halaman ditutup
  }
  listeners.forEach((listener) => listener());
}

export function useTheme(): Theme {
  return useSyncExternalStore(
    subscribe,
    () => (document.documentElement.dataset.theme === "dark" ? "dark" : "light"),
    () => "light"
  );
}

export function useNav(): Nav {
  return useSyncExternalStore(
    subscribe,
    () => (document.documentElement.dataset.nav === "mini" ? "mini" : "full"),
    () => "full"
  );
}

export const setNav = (nav: Nav) => save("nav", nav);

/** Warna berganti dengan memudar kalau browser mendukung dan pengguna tidak mengurangi gerakan. */
export function setTheme(theme: Theme) {
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (calm || !document.startViewTransition) save("theme", theme);
  else document.startViewTransition(() => save("theme", theme));
}

export function AppToaster({ position }: Pick<ToasterProps, "position">) {
  return <Toaster position={position} theme={useTheme()} richColors />;
}
