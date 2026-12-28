"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import type { RewardCategory } from "@prisma/client";
import { ArrowDownLeft, Gift, RotateCw, Sparkles, Undo2, WifiOff } from "lucide-react";
import { EmptyState } from "@/components/ui/kopi-ui";
import { btnSecondary } from "@/components/ui/overlay";
import { formatWaktu, toWibDateString } from "@/lib/format";
import { rewardArt } from "@/lib/member-reward";

export const memberCard =
  "rounded-[20px] border border-[var(--line)] bg-[var(--card)] px-4";

export const btnSmall =
  "inline-flex min-h-[40px] shrink-0 items-center justify-center rounded-[11px] bg-[var(--btn)] px-3.5 text-[14px] font-semibold text-white cursor-pointer hover:opacity-95";

/**
 * Halaman Member: judul dan pilihan filter tetap di atas saat isi digulir.
 * Isinya mengisi sisa tinggi layar, jadi keadaan kosong cukup diberi my-auto supaya di tengah.
 */
export function MemberPage({
  title,
  sub,
  action,
  bar,
  children,
}: {
  title: string;
  sub?: ReactNode;
  action?: ReactNode;
  bar?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-1 flex-col pb-[calc(6rem+env(safe-area-inset-bottom,0px))]">
      <header className="sticky top-0 z-20 bg-[var(--bg)] px-4 pt-5 pb-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="flex items-center gap-1.5 text-[23px] font-bold leading-tight tracking-[-0.02em]">
              {title}
            </h1>
            {sub && <p className="mt-0.5 text-[14px] text-[var(--mut)]">{sub}</p>}
          </div>
          {action}
        </div>
        {bar && <div className="mt-3">{bar}</div>}
      </header>
      <div className="flex flex-1 flex-col px-4">{children}</div>
    </div>
  );
}

export function Chips<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="-mx-4 flex gap-2 overflow-x-auto px-4 py-0.5 [scrollbar-width:none]"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={`min-h-[40px] shrink-0 rounded-full border px-3.5 text-[14px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
            option.value === value
              ? "border-[var(--side2)] bg-[var(--side2)] text-white"
              : "border-[var(--line)] bg-[var(--card)] hover:bg-[var(--in)]"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function RewardArt({
  name,
  category,
  className = "size-14",
}: {
  name: string;
  category?: RewardCategory | null;
  className?: string;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={rewardArt(name, category)}
      alt=""
      width={56}
      height={56}
      className={`shrink-0 object-contain ${className}`}
    />
  );
}

export function LoadFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <EmptyState
      icon={<WifiOff size={24} />}
      title="Data belum bisa dimuat"
      description="Periksa koneksi internet kamu, atau masuk ulang kalau sesimu sudah berakhir."
      action={
        <div className="flex flex-wrap justify-center gap-2">
          <button type="button" className={btnSecondary} onClick={onRetry}>
            <RotateCw size={16} />
            Coba lagi
          </button>
          <Link href="/member/login" className={btnSecondary}>
            Masuk ulang
          </Link>
        </div>
      }
    />
  );
}

export function formatKapan(date: Date | string): string {
  const day = toWibDateString(date);
  const label =
    day === toWibDateString(new Date())
      ? "Hari ini"
      : day === toWibDateString(new Date(Date.now() - 86_400_000))
        ? "Kemarin"
        : new Date(date).toLocaleDateString("id-ID", {
            day: "numeric",
            month: "short",
            year: "numeric",
            timeZone: "Asia/Jakarta",
          });
  return `${label}, ${formatWaktu(date)}`;
}

export type LedgerType = "EARN" | "BONUS" | "REDEEM" | "ADJUST";

const LEDGER: Record<LedgerType, { label: string; icon: typeof Gift }> = {
  EARN: { label: "Belanja", icon: ArrowDownLeft },
  BONUS: { label: "Bonus", icon: Sparkles },
  REDEEM: { label: "Tukar reward", icon: Gift },
  ADJUST: { label: "Koreksi", icon: Undo2 },
};

export function LedgerRow({
  type,
  points,
  title,
  createdAt,
  badge,
  note,
}: {
  type: LedgerType;
  points: number;
  title?: string;
  createdAt: Date | string;
  badge?: ReactNode;
  note?: string | null;
}) {
  const { label, icon: Icon } = LEDGER[type];
  const plus = points >= 0;
  return (
    <li className="flex items-center gap-3 py-3">
      <Icon
        size={20}
        aria-hidden="true"
        className={`shrink-0 ${plus ? "text-[var(--brand)]" : "text-[var(--mut)]"}`}
      />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px] font-semibold leading-snug">
          <span className="min-w-0 break-words">{title ?? label}</span>
          {badge}
        </p>
        <p className="mt-0.5 text-[13px] text-[var(--mut)]">{formatKapan(createdAt)}</p>
        {note && <p className="text-[13px] break-words text-[var(--mut)]">{note}</p>}
      </div>
      <span
        className={`shrink-0 text-[15px] font-bold tabular-nums ${
          plus ? "text-[var(--brand)]" : "text-[var(--mut)]"
        }`}
      >
        {plus ? "+" : "−"}
        {Math.abs(points).toLocaleString("id-ID")}
      </span>
    </li>
  );
}
