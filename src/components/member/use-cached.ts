"use client";

import { useEffect, useState } from "react";

const cache = new Map<string, unknown>();

/**
 * `useState` yang nilainya diingat selama tab terbuka, supaya halaman yang pernah dibuka
 * langsung tampil sambil datanya diperbarui. Kosong lagi setelah halaman dimuat ulang,
 * jadi keluar akun wajib memuat ulang halaman.
 */
export function useCached<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => (cache.get(key) as T | undefined) ?? initial);
  useEffect(() => {
    cache.set(key, value);
  }, [key, value]);
  return [value, setValue] as const;
}
