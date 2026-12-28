"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { formatTanggal, toWibDateString } from "@/lib/format";
import { Overlay, btnPrimary, btnSecondary } from "@/components/ui/overlay";

/* Potongan bersama untuk halaman berisi tabel: cari, filter, pilih baris, dan paginasi. */

export const cardClass =
  "bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-3.5 sm:px-5 sm:py-[18px] min-w-0 shadow-[var(--sh)]";
/** Kartu dashboard berlekuk; sudut kanan atasnya diisi elemen .notch-corner (globals.css). */
export const notchCardClass = "notch-card p-3.5 sm:px-5 sm:py-[18px]";
/** Baris judul di samping lekuk. */
export const notchHeaderClass = "pr-8 sm:pr-10";
export const inputClass =
  "w-full min-w-0 min-h-[44px] rounded-[12px] border border-[var(--line)] bg-[var(--in)] px-3.5 text-[14px] font-normal text-[var(--ink)] focus:outline-none focus:border-[var(--brand)]";

export const SHIFT_LABEL: Record<string, string> = {
  PAGI: "Pagi",
  SIANG: "Siang",
  MALAM: "Malam",
};
/** Warna shift di batang dan titik keterangannya. */
export const SHIFT_COLOR: Record<string, string> = {
  PAGI: "bg-[#34D399]",
  SIANG: "bg-[#FACC15]",
  MALAM: "bg-[#FB7185]",
};
export const SHIFT_OPTIONS = [
  { value: "PAGI", label: "Pagi (06.00–13.59)" },
  { value: "SIANG", label: "Siang (14.00–21.59)" },
  { value: "MALAM", label: "Malam (22.00–05.59)" },
] as const;

/* ---------- Periode ---------- */

export interface Period {
  startDate: string;
  endDate: string;
}

const PERIODS = [
  [0, "Hari ini"],
  [6, "7 hari"],
  [29, "30 hari"],
  [59, "60 hari"],
] as const;

export const daysAgo = (days: number) =>
  toWibDateString(new Date(Date.now() - days * 86_400_000));

export function periodLabel({ startDate, endDate }: Period) {
  if (!startDate && !endDate) return "Semua tanggal";
  const preset =
    endDate === daysAgo(0) && PERIODS.find(([days]) => startDate === daysAgo(days));
  if (preset) return preset[1];
  return `${startDate ? formatTanggal(startDate) : "Awal"} s.d. ${
    endDate ? formatTanggal(endDate) : "sekarang"
  }`;
}

/** Tanggal yang terbalik ditukar, bukan dianggap salah. */
export function orderedPeriod({ startDate, endDate }: Period): Period {
  return startDate && endDate && startDate > endDate
    ? { startDate: endDate, endDate: startDate }
    : { startDate, endDate };
}

export function PeriodFields({
  value,
  onChange,
  allowAll = false,
}: {
  value: Period;
  onChange: (next: Period) => void;
  allowAll?: boolean;
}) {
  const today = daysAgo(0);
  const presets: Array<[string, Period]> = [
    ...(allowAll ? [["Semua", { startDate: "", endDate: "" }] as [string, Period]] : []),
    ...PERIODS.map(
      ([days, label]) => [label, { startDate: daysAgo(days), endDate: today }] as [string, Period]
    ),
  ];
  return (
    <fieldset>
      <legend className="mb-2.5 text-[14px] font-bold">Periode</legend>
      <div className="flex flex-wrap gap-2">
        {presets.map(([label, period]) => {
          const on = value.startDate === period.startDate && value.endDate === period.endDate;
          return (
            <button
              key={label}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(period)}
              className={`min-h-[40px] rounded-full px-3.5 text-[13px] font-semibold cursor-pointer ${
                on
                  ? "bg-[var(--btn)] text-white"
                  : "bg-[var(--in)] text-[var(--ink)] hover:bg-[var(--line)]"
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>
      <div className="mt-3.5 grid grid-cols-2 gap-2.5">
        {(
          [
            ["startDate", "Dari"],
            ["endDate", "Sampai"],
          ] as const
        ).map(([field, label]) => (
          <label key={field} className="grid min-w-0 gap-1 text-[13px] text-[var(--mut)]">
            {label}
            <input
              type="date"
              max={today}
              value={value[field]}
              onChange={(e) => {
                if (e.target.value || allowAll) onChange({ ...value, [field]: e.target.value });
              }}
              className={inputClass}
            />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/* ---------- Filter ---------- */

export function CheckGroup<T extends string>({
  legend,
  options,
  value,
  onChange,
}: {
  legend: string;
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T[];
  onChange: (next: T[]) => void;
}) {
  return (
    <fieldset className="mt-6">
      <legend className="mb-1 text-[14px] font-bold">{legend}</legend>
      {options.map((option) => (
        <label
          key={option.value}
          className="flex min-h-[44px] cursor-pointer items-center gap-3 text-[14px]"
        >
          <input
            type="checkbox"
            checked={value.includes(option.value)}
            onChange={(e) =>
              onChange(
                options
                  .map((o) => o.value)
                  .filter((v) => (v === option.value ? e.target.checked : value.includes(v)))
              )
            }
            className="size-[18px] accent-[var(--brand)]"
          />
          {option.label}
        </label>
      ))}
    </fieldset>
  );
}

/** `total: null` berarti jumlah hasil belum diketahui. */
export function FilterOverlay({
  open,
  onClose,
  onReset,
  onApply,
  total,
  children,
}: {
  open: boolean;
  onClose: () => void;
  onReset: () => void;
  onApply: () => void;
  total: number | null;
  children: ReactNode;
}) {
  return (
    <Overlay
      side
      open={open}
      onClose={onClose}
      title="Filter"
      description="Pilihan boleh lebih dari satu. Kosong berarti semua."
      footer={
        <>
          <button type="button" className={btnSecondary} onClick={onReset}>
            Reset
          </button>
          <button type="button" className={`${btnPrimary} flex-1`} onClick={onApply}>
            {total === null
              ? "Tampilkan data"
              : total === 0
                ? "Tidak ada yang cocok"
                : `Tampilkan ${total.toLocaleString("id-ID")} data`}
          </button>
        </>
      }
    >
      {children}
    </Overlay>
  );
}

export function FilterButton({ count, onClick }: { count: number; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={onClick}
      className={`${btnSecondary} relative max-sm:w-11 max-sm:px-0!`}
    >
      <SlidersHorizontal size={16} />
      <span className="max-sm:sr-only">Filter</span>
      {count > 0 && (
        <span
          aria-label={`${count} filter aktif`}
          className="grid size-5 place-items-center max-sm:absolute max-sm:-right-1.5 max-sm:-top-1.5 rounded-full bg-[var(--btn)] text-[11px] font-bold text-white"
        >
          {count}
        </span>
      )}
    </button>
  );
}

const chipClass =
  "inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[var(--in)] px-3 text-[13px] font-semibold text-[var(--ink)] cursor-pointer hover:bg-[var(--line)]";

export function FilterChip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <button
      type="button"
      onClick={onRemove}
      aria-label={`Hapus filter ${label}`}
      className={chipClass}
    >
      {label}
      <X size={14} aria-hidden="true" />
    </button>
  );
}

/** Periode yang selalu membatasi data: bisa diubah, tidak bisa dihapus. */
export function PeriodChip({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Periode ${label}, ubah`}
      className={`${chipClass} border border-[var(--line)] bg-[var(--card)]`}
    >
      {label}
    </button>
  );
}

export function ClearFilters({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="min-h-[36px] px-2 text-[13px] font-semibold text-[var(--brand)] cursor-pointer hover:underline"
    >
      Hapus semua
    </button>
  );
}

export function SearchBox({
  value,
  onChange,
  label,
  placeholder,
}: {
  value: string;
  onChange: (next: string) => void;
  label: string;
  placeholder: string;
}) {
  return (
    <label className="relative min-w-0 flex-1 sm:max-w-[420px]">
      <span className="sr-only">{label}</span>
      <Search
        size={17}
        className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--mut)]"
      />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`${inputClass} pl-10!`}
      />
    </label>
  );
}

/* ---------- Tabel ---------- */

const PAGE_SIZES = [15, 30, 50, 100];
export const DEFAULT_PAGE_SIZE = PAGE_SIZES[0];

export function Pager({
  page,
  pageSize,
  totalCount,
  loading,
  onPage,
  onPageSize,
}: {
  page: number;
  pageSize: number;
  totalCount: number;
  loading: boolean;
  onPage: (page: number) => void;
  onPageSize: (size: number) => void;
}) {
  const totalPages = Math.ceil(totalCount / pageSize);
  const navClass =
    "size-10 inline-flex items-center justify-center border border-[var(--line)] rounded-[10px] bg-[var(--card)] text-[var(--ink)] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed";
  return (
    <div className="pt-4 mt-2 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-[var(--mut)]">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <label className="inline-flex items-center gap-2">
          Baris per halaman
          <select
            value={pageSize}
            onChange={(e) => onPageSize(Number(e.target.value))}
            className="min-h-[40px] rounded-[10px] border border-[var(--line)] bg-[var(--card)] px-2.5 text-[13px] font-semibold text-[var(--ink)] cursor-pointer"
          >
            {PAGE_SIZES.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <span className="tabular-nums" aria-live="polite">
          {totalCount === 0
            ? "0 data"
            : `${((page - 1) * pageSize + 1).toLocaleString("id-ID")}–${Math.min(
                page * pageSize,
                totalCount
              ).toLocaleString("id-ID")} dari ${totalCount.toLocaleString("id-ID")}`}
        </span>
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => onPage(page - 1)}
          disabled={page <= 1 || loading}
          className={navClass}
          aria-label="Halaman sebelumnya"
        >
          <ChevronLeft size={16} />
        </button>
        <button
          type="button"
          onClick={() => onPage(page + 1)}
          disabled={page >= totalPages || loading}
          className={navClass}
          aria-label="Halaman berikutnya"
        >
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}

export function SortHeader({
  label,
  dir,
  onClick,
}: {
  label: string;
  /** null = kolom ini tidak sedang dipakai mengurutkan. */
  dir: "asc" | "desc" | null;
  onClick: () => void;
}) {
  const Icon = dir === "asc" ? ArrowUp : dir === "desc" ? ArrowDown : ArrowUpDown;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Urutkan ${label}${dir ? (dir === "asc" ? ", sekarang naik" : ", sekarang turun") : ""}`}
      className={`-my-2 inline-flex min-h-[32px] items-center gap-1 cursor-pointer hover:text-[var(--ink)] ${
        dir ? "text-[var(--ink)]" : ""
      }`}
    >
      {label}
      <Icon size={13} aria-hidden="true" />
    </button>
  );
}

/** Kotak pilih dengan area tekan luas; klik di sini tidak membuka detail baris. */
export function RowCheckbox({
  checked,
  indeterminate = false,
  disabled = false,
  label,
  onChange,
}: {
  checked: boolean;
  indeterminate?: boolean;
  disabled?: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);
  return (
    <label
      onClick={(e) => e.stopPropagation()}
      className={`relative z-[1] -m-2 grid size-10 shrink-0 place-items-center ${
        disabled ? "cursor-not-allowed opacity-35" : "cursor-pointer"
      }`}
    >
      <input
        ref={ref}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        aria-label={label}
        onChange={(e) => onChange(e.target.checked)}
        className="size-[18px] cursor-[inherit] accent-[var(--brand)]"
      />
    </label>
  );
}

/** Kotak pilih semua untuk baris di halaman yang tampil. */
export function SelectAll({
  ids,
  selected,
  onChange,
}: {
  ids: string[];
  selected: ReadonlySet<string>;
  onChange: (next: Set<string>) => void;
}) {
  const count = ids.filter((id) => selected.has(id)).length;
  return (
    <RowCheckbox
      label="Pilih semua yang tampil"
      disabled={ids.length === 0}
      checked={count > 0 && count === ids.length}
      indeterminate={count > 0 && count < ids.length}
      onChange={(on) => onChange(new Set(on ? ids : []))}
    />
  );
}

export function toggled(selected: ReadonlySet<string>, id: string, on: boolean) {
  const next = new Set(selected);
  if (on) next.add(id);
  else next.delete(id);
  return next;
}

/** Bar aksi melayang; tampil selama ada yang dipilih atau diubah. */
export function BulkBar({
  label,
  onClear,
  clearLabel = "Batal pilih",
  children,
}: {
  label: string;
  onClear: () => void;
  clearLabel?: string;
  children: ReactNode;
}) {
  // Di luar pembungkus halaman: animasi transform di sana menggeser elemen fixed
  return createPortal(
    <div
      data-bulk-bar
      role="region"
      aria-label="Aksi untuk data terpilih"
      className="fixed inset-x-3 bottom-[calc(72px+env(safe-area-inset-bottom))] z-[24] lg:inset-x-auto lg:bottom-7 lg:left-[calc(50%+130px)] lg:-translate-x-1/2"
    >
      <div className="bulk-enter flex flex-wrap items-center gap-2 rounded-[18px] border border-white/10 bg-[var(--side)] p-2 pl-4 text-white shadow-[0_16px_40px_rgba(16,51,31,0.35)]">
        <span aria-live="polite" className="mr-auto text-[13.5px] font-semibold tabular-nums lg:mr-3">
          {label}
        </span>
        {children}
        <button
          type="button"
          onClick={onClear}
          aria-label={clearLabel}
          title={clearLabel}
          className="grid size-10 place-items-center rounded-[12px] text-[var(--side-ink)] cursor-pointer hover:bg-white/10 hover:text-white"
        >
          <X size={17} />
        </button>
      </div>
    </div>,
    document.body
  );
}

export const bulkBtn =
  "min-h-[40px] inline-flex items-center justify-center gap-2 rounded-[12px] bg-white/12 px-3.5 text-[13.5px] font-semibold text-white cursor-pointer hover:bg-white/20 disabled:opacity-50 disabled:cursor-not-allowed";

/** Nama yang akan terkena aksi massal, untuk dialog konfirmasi. */
export function NameList({ names }: { names: string[] }) {
  return (
    <ul className="max-h-[200px] divide-y divide-[var(--line)] overflow-y-auto rounded-[14px] bg-[var(--bg)] px-4">
      {names.map((name, i) => (
        <li key={i} className="py-2 font-semibold">
          {name}
        </li>
      ))}
    </ul>
  );
}

/** Daftar data yang gagal diproses beserta alasannya. */
export function BulkFailures({
  items,
  onClose,
}: {
  items: Array<{ id: string; name: string; error: string }> | null;
  onClose: () => void;
}) {
  return (
    <Overlay
      open={items !== null}
      onClose={onClose}
      title={`${items?.length ?? 0} data gagal diproses`}
      description="Data lain yang dipilih sudah selesai diproses."
      footer={
        <button type="button" className={btnPrimary} onClick={onClose}>
          Mengerti
        </button>
      }
    >
      <ul className="divide-y divide-[var(--line)]">
        {items?.map((it) => (
          <li key={it.id} className="py-2.5">
            <b className="block">{it.name}</b>
            <span className="text-[13px] text-[var(--bad)]">{it.error}</span>
          </li>
        ))}
      </ul>
    </Overlay>
  );
}

export function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-2.5">
      <dt className="shrink-0 text-[var(--mut)]">{label}</dt>
      <dd className="min-w-0 break-words text-right font-semibold">{children}</dd>
    </div>
  );
}
