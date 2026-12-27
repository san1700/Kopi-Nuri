"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

const PAGE_SIZE = 30;
/** Batas `limit` di server 100, jadi muat ulang mengambil paling banyak 3 halaman sekaligus. */
const MAX_RELOAD_PAGES = 3;

interface Page<T> {
  items: T[];
  totalCount: number;
}

/**
 * Daftar yang bertambah saat digulir. `load` harus stabil (di luar komponen).
 * Muat ulang mempertahankan daftar lama di layar sampai data barunya tiba.
 */
export function usePagedData<P extends object, T extends { id: string }>(
  load: (params: P & { page: number; limit: number }) => Promise<Page<T>>,
  params: P,
  errorMessage: string
) {
  const key = JSON.stringify(params);
  const [version, setVersion] = useState(0);
  const token = `${version}:${key}`;
  const [state, setState] = useState({
    key: "",
    token: "",
    pages: 0,
    items: [] as T[],
    totalCount: 0,
    failed: false,
  });
  const [loadingMore, setLoadingMore] = useState(false);
  const current = useRef({ token, key: "", pages: 0 });

  useEffect(() => {
    // Kunci sama berarti muat ulang: ambil lagi sebanyak yang sudah tampil
    const pages =
      current.current.key === key
        ? Math.min(MAX_RELOAD_PAGES, Math.max(1, current.current.pages))
        : 1;
    current.current = { token, key, pages };
    let active = true;
    load({ ...(JSON.parse(key) as P), page: 1, limit: pages * PAGE_SIZE })
      .then(({ items, totalCount }) => {
        if (active) setState({ key, token, pages, items, totalCount, failed: false });
      })
      .catch((err: unknown) => {
        if (!active) return;
        toast.error(err instanceof Error ? err.message : errorMessage);
        setState({ key, token, pages: 0, items: [], totalCount: 0, failed: true });
      });
    return () => {
      active = false;
    };
  }, [load, key, token, errorMessage]);

  async function loadMore() {
    if (loadingMore || state.token !== token) return;
    setLoadingMore(true);
    const page = state.pages + 1;
    try {
      const next = await load({ ...(JSON.parse(key) as P), page, limit: PAGE_SIZE });
      if (current.current.token !== token) return; // filter sudah berganti
      current.current.pages = page;
      setState((s) => {
        // Data yang masuk di tengah jalan menggeser halaman, jadi baris kembar dibuang
        const seen = new Set(s.items.map((it) => it.id));
        return {
          ...s,
          pages: page,
          items: [...s.items, ...next.items.filter((it) => !seen.has(it.id))],
          totalCount: next.totalCount,
          failed: false,
        };
      });
    } catch (err) {
      if (current.current.token !== token) return;
      toast.error(err instanceof Error ? err.message : errorMessage);
      setState((s) => ({ ...s, failed: true }));
    } finally {
      setLoadingMore(false);
    }
  }

  return {
    items: state.items,
    totalCount: state.totalCount,
    /** Belum ada data untuk pencarian/filter ini. */
    loading: state.key !== key,
    refreshing: state.token !== token,
    failed: state.failed,
    hasMore: state.pages * PAGE_SIZE < state.totalCount,
    loadMore,
    reload: () => setVersion((v) => v + 1),
  };
}
