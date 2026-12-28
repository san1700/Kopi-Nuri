"use client";

import type { ReactNode } from "react";

export type Segment = "MAHASISWA" | "PELAJAR" | "PEKERJA" | "UMUM";

export const SEGMENTS: Record<Segment, string> = {
  MAHASISWA: "Mahasiswa",
  PELAJAR: "Pelajar",
  PEKERJA: "Pekerja",
  UMUM: "Umum",
};

export const inputClass =
  "w-full min-h-[44px] rounded-[12px] border border-[var(--line)] bg-[var(--bg)] px-3.5 py-2 text-[16px] outline-none focus-visible:border-[var(--brand)] focus-visible:ring-2 focus-visible:ring-[var(--mint)] aria-invalid:border-[var(--bad)]";

export function FieldError({ children }: { children?: string }) {
  if (!children) return null;
  return (
    <span role="alert" className="mt-1 block text-[13px] font-semibold text-[var(--bad)]">
      {children}
    </span>
  );
}

export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <label className="mb-4 block">
      <span className="mb-1.5 block text-[14px] font-semibold">{label}</span>
      {children}
      {hint && !error && (
        <span className="mt-1 block text-[13px] text-[var(--mut)]">{hint}</span>
      )}
      <FieldError>{error}</FieldError>
    </label>
  );
}

export function FormAlert({ children }: { children?: string }) {
  if (!children) return null;
  return (
    <p
      role="alert"
      className="mb-4 rounded-[12px] bg-[var(--badbg)] px-3.5 py-2.5 text-[14px] font-semibold text-[var(--bad)]"
    >
      {children}
    </p>
  );
}

export function Switch({
  labelledBy,
  checked,
  onChange,
}: {
  labelledBy: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      onClick={() => onChange(!checked)}
      className="grid min-h-[44px] shrink-0 place-items-center cursor-pointer"
    >
      <span
        className={`block h-[28px] w-[48px] rounded-full p-[3px] transition-colors ${
          checked ? "bg-[var(--btn)]" : "bg-[#8A9A8F]"
        }`}
      >
        <span
          className={`block size-[22px] rounded-full bg-white transition-transform ${
            checked ? "translate-x-[20px]" : ""
          }`}
        />
      </span>
    </button>
  );
}
