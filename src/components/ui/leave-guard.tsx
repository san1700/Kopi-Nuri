"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@/components/ui/overlay";

/**
 * Minta konfirmasi sebelum isian yang belum disimpan ditinggalkan: lewat link, pilihan
 * Brand/Outlet, tombol di dalam `[data-leave]` (misalnya tab), atau saat browser menutup maupun memuat ulang halaman.
 */
export function LeaveGuard({ dirty }: { dirty: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const target = useRef<HTMLElement | null>(null);
  const confirmed = useRef(false);

  useEffect(() => {
    if (!dirty) return;
    const onClick = (e: MouseEvent) => {
      if (confirmed.current || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const el = (e.target as Element).closest<HTMLElement>(
        'a[href], [data-leave] button, button[role="option"]'
      );
      if (!el || el.getAttribute("target") === "_blank") return;
      e.preventDefault();
      e.stopPropagation();
      target.current = el;
      setOpen(true);
    };
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    document.addEventListener("click", onClick, true);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("beforeunload", onUnload);
    };
  }, [dirty]);

  function leave() {
    setOpen(false);
    confirmed.current = true;
    const el = target.current;
    // Link di dalam menu sudah hilang dari halaman saat menunya tertutup, jadi tidak bisa diklik ulang
    if (el instanceof HTMLAnchorElement && !el.isConnected) router.push(el.getAttribute("href") ?? "");
    else el?.click();
    confirmed.current = false;
  }

  return (
    <ConfirmDialog
      open={open}
      onClose={() => setOpen(false)}
      onConfirm={leave}
      busy={false}
      danger
      title="Keluar tanpa menyimpan?"
      description="Perubahan yang sudah kamu isi akan hilang."
      confirmLabel="Ya, keluar"
    />
  );
}
