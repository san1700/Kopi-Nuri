"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";

/**
 * Ambil data lewat server action. `load` harus stabil (action atau fungsi di luar komponen).
 * Selama memuat, `data` lama tetap tersedia supaya jumlah baris skeleton tidak melompat.
 */
export function useServerData<P, T>(
  load: (params: P) => Promise<T>,
  params: P,
  errorMessage: string
) {
  const [version, setVersion] = useState(0);
  const key = JSON.stringify(params);
  const token = `${version}:${key}`;
  const [state, setState] = useState<{ token: string; data: T | null }>({
    token: "",
    data: null,
  });

  useEffect(() => {
    let active = true;
    load(JSON.parse(key) as P)
      .then((data) => {
        if (active) setState({ token, data });
      })
      .catch((err: unknown) => {
        if (!active) return;
        toast.error(err instanceof Error ? err.message : errorMessage);
        setState({ token, data: null });
      });
    return () => {
      active = false;
    };
  }, [load, key, token, errorMessage]);

  return {
    data: state.data,
    loading: state.token !== token,
    reload: () => setVersion((v) => v + 1),
  };
}

/** Nilai yang baru ikut berubah setelah pengetikan berhenti sebentar. */
export function useDebounced<T>(value: T, delay = 350): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}
