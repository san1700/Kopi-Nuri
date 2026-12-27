"use client";

import { AlertTriangle, RotateCcw } from "lucide-react";
import { PageHeader } from "@/components/ui/kopi-ui";

export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div
      className="bg-[var(--card)] rounded-[20px] border border-[var(--line)] p-8 max-w-lg mx-auto mt-10 text-center space-y-4"
      style={{ boxShadow: "var(--sh)" }}
    >
      <PageHeader title="Gagal dimuat" />
      <div className="w-12 h-12 rounded-full bg-[var(--badbg)] flex items-center justify-center mx-auto">
        <AlertTriangle className="w-6 h-6 text-[var(--bad)]" />
      </div>
      <h2 className="text-lg font-bold text-[var(--ink)]">
        Terjadi Kesalahan Saat Memuat Halaman
      </h2>
      <p className="text-sm text-[var(--mut)] break-words">
        {error.message || "Gagal mengambil data dari server. Silakan coba lagi."}
      </p>
      <button
        onClick={() => reset()}
        className="inline-flex items-center gap-2 bg-[var(--btn)] hover:opacity-95 text-white px-5 py-2.5 rounded-[12px] text-sm font-semibold cursor-pointer"
      >
        <RotateCcw className="w-4 h-4" />
        Coba Lagi
      </button>
    </div>
  );
}

