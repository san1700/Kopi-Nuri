"use client";

import { useSearchParams } from "next/navigation";

/** Tab yang sedang dibuka, disimpan di `?tab=` supaya tetap sama setelah dimuat ulang. */
export function useUrlTab<T extends string>(tabs: ReadonlyArray<{ value: T }>) {
  const params = useSearchParams();
  const tab = tabs.find((t) => t.value === params.get("tab"))?.value ?? tabs[0].value;
  const setTab = (next: T) => {
    const query = new URLSearchParams(window.location.search);
    query.set("tab", next);
    window.history.replaceState(null, "", `?${query}`);
  };
  return [tab, setTab] as const;
}
