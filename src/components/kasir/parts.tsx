"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, Camera, Loader2, RotateCcw, ScanLine, Search } from "lucide-react";
import type { Shift } from "@prisma/client";
import { searchCashierMembers } from "@/app/actions/cashier";
import type { CashierMemberProfile } from "@/app/actions/transaction";
import { CameraScannerModal } from "@/components/camera-scanner-modal";
import { SegmentedControl, StatusPill } from "@/components/ui/kopi-ui";
import { btnPrimary, btnSecondary } from "@/components/ui/overlay";
import type { MemberHit } from "@/lib/cashier";
import { getDefaultWibShift } from "@/lib/format";
import { formatPhoneDisplay } from "@/lib/phone";

export const card =
  "bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-3.5 sm:p-5 min-w-0 shadow-[var(--sh)]";
export const cardTitle = "text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ink)]";

// Shift yang dipilih manual ikut terbawa antarhalaman Kasir; hilang saat halaman dimuat ulang
let pickedShift: Shift | null = null;

export function useShift() {
  const [shift, setShift] = useState<Shift>(() => pickedShift ?? getDefaultWibShift());
  return [
    shift,
    (next: Shift) => {
      pickedShift = next;
      setShift(next);
    },
  ] as const;
}

export function ShiftPicker({
  value,
  onChange,
}: {
  value: Shift;
  onChange: (shift: Shift) => void;
}) {
  return (
    <SegmentedControl
      value={value}
      onChange={onChange}
      options={[
        { label: "Shift Pagi", value: "PAGI" },
        { label: "Shift Siang", value: "SIANG" },
        { label: "Shift Malam", value: "MALAM" },
      ]}
    />
  );
}

const isName = (text: string) => /\p{L}/u.test(text) && !/^(MBR|VCR|KN)-/i.test(text);

/**
 * Kolom scan: menerima alat scan (ketik + Enter), kamera, kode, no. HP, dan nama
 * (bila `searchNames`). `onCode` mengembalikan true bila kode diterima.
 */
export function ScanBox({
  title,
  placeholder,
  onCode,
  error,
  onError,
  searchNames = false,
  cameraHint,
  children,
}: {
  title: string;
  placeholder: string;
  onCode: (code: string) => Promise<boolean>;
  error: string | null;
  onError: (message: string | null) => void;
  searchNames?: boolean;
  cameraHint?: string;
  children?: ReactNode;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [camera, setCamera] = useState(false);
  const [hits, setHits] = useState<MemberHit[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const query = text.trim();
  const byName = searchNames && isName(query);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!byName || query.length < 3) return;
    let active = true;
    const timer = setTimeout(() => {
      searchCashierMembers(query)
        .then((found) => active && setHits(found))
        .catch(() => active && setHits([]));
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [byName, query]);

  async function accept(code: string) {
    setBusy(true);
    setHits([]);
    onError(null);
    try {
      if (await onCode(code)) setText("");
    } finally {
      setBusy(false);
      setTimeout(() => inputRef.current?.select(), 0);
    }
  }

  async function submit() {
    if (busy) return;
    if (!query) {
      onError("Scan QR atau ketik kodenya dulu.");
      inputRef.current?.focus();
      return;
    }
    if (!byName) return accept(query);
    if (query.length < 3) return onError("Ketik minimal 3 huruf nama.");

    setBusy(true);
    onError(null);
    try {
      const found = await searchCashierMembers(query);
      if (found.length === 1) return await accept(found[0].code);
      setHits(found);
      onError(
        found.length ? "Ada beberapa member. Pilih salah satu." : `Tidak ada member bernama "${query}".`
      );
    } catch {
      onError("Pencarian gagal. Periksa koneksi, lalu coba lagi.");
    } finally {
      setBusy(false);
    }
  }

  const closeCamera = useCallback(() => setCamera(false), []);
  // Pemindai kamera menyala ulang bila callback berubah, jadi simpan di ref
  const acceptRef = useRef(accept);
  useEffect(() => {
    acceptRef.current = accept;
  });
  const onCameraScan = useCallback((code: string) => {
    setCamera(false);
    void acceptRef.current(code);
  }, []);

  return (
    <section className={card}>
      <h2 className={`${cardTitle} mb-2.5 sm:mb-3`}>{title}</h2>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="flex gap-2 sm:flex-wrap sm:gap-2.5"
      >
        <div className="relative min-w-0 flex-1 sm:min-w-[240px]">
          <ScanLine
            size={20}
            aria-hidden="true"
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--brand)]"
          />
          <input
            ref={inputRef}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setHits([]);
              onError(null);
            }}
            readOnly={busy}
            aria-label={title}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? errorId : undefined}
            placeholder={placeholder}
            autoComplete="off"
            enterKeyHint="search"
            className="w-full min-h-[46px] sm:min-h-[52px] text-ellipsis rounded-[14px] border-2 border-[var(--brand)] bg-[var(--in)] pl-11 pr-3.5 text-[15px] text-[var(--ink)] focus:outline-none focus:ring-3 focus:ring-[var(--mint)]"
          />
        </div>
        <button type="submit" disabled={busy} className={`${btnPrimary} max-sm:w-[46px] max-sm:px-0!`}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}
          <span className="max-sm:sr-only">Cari</span>
        </button>
        <button
          type="button"
          onClick={() => setCamera(true)}
          className={`${btnSecondary} max-sm:w-[46px] max-sm:px-0!`}
        >
          <Camera size={16} />
          <span className="max-sm:sr-only">Kamera</span>
        </button>
      </form>

      {error && (
        <p
          id={errorId}
          role="alert"
          className="mt-3 flex items-start gap-2 text-[13px] font-semibold text-[var(--bad)]"
        >
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          {error}
        </p>
      )}

      {byName && hits.length > 0 && (
        <ul aria-label="Hasil pencarian member" className="mt-3 divide-y divide-[var(--line)] overflow-hidden rounded-[14px] border border-[var(--line)]">
          {hits.map((hit) => (
            <li key={hit.id}>
              <button
                type="button"
                disabled={busy}
                onClick={() => void accept(hit.code)}
                className="flex w-full min-h-[52px] items-center gap-3 px-3.5 py-2 text-left cursor-pointer hover:bg-[var(--in)] focus-visible:bg-[var(--in)]"
              >
                <Avatar name={hit.name} />
                <span className="min-w-0">
                  <b className="block truncate text-[14px]">{hit.name}</b>
                  <span className="text-[12px] text-[var(--mut)]">
                    {hit.code} · {hit.phoneMasked}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {children}
      {camera && <CameraScannerModal hint={cameraHint} onScan={onCameraScan} onClose={closeCamera} />}
    </section>
  );
}

export function Avatar({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-10 shrink-0 place-items-center rounded-full bg-[var(--olive)] font-bold text-[#10331F]"
    >
      {name.charAt(0).toUpperCase()}
    </span>
  );
}

export function MemberCard({
  member,
  onChange,
  children,
}: {
  member: CashierMemberProfile;
  onChange: () => void;
  children?: ReactNode;
}) {
  const level = member.levelInfo.level;
  return (
    <section className={card}>
      <div className="flex items-center gap-x-2.5 sm:gap-x-4">
        <Avatar name={member.name} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[16.5px] font-bold tracking-[-0.02em]">{member.name}</h2>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[var(--mut)]">
            <span className="font-mono">{member.code}</span>
            <span className="whitespace-nowrap">{formatPhoneDisplay(member.phone)}</span>
            <StatusPill
              variant={level === "Platinum" ? "success" : level === "Gold" ? "warn" : "neutral"}
            >
              {level}
            </StatusPill>
          </div>
        </div>
        <div className="ml-auto text-right">
          <span className="block text-[22px] sm:text-[29px] font-bold leading-none tracking-[-0.025em] tabular-nums text-[var(--brand)]">
            {member.balance.toLocaleString("id-ID")}
          </span>
          <small className="text-[12px] text-[var(--mut)]">saldo poin</small>
        </div>
        <button
          type="button"
          onClick={onChange}
          title="Ganti member"
          className={`${btnSecondary} shrink-0 max-sm:w-11 max-sm:px-0!`}
        >
          <RotateCcw size={15} />
          <span className="max-sm:sr-only">Ganti</span>
        </button>
      </div>
      {children}
    </section>
  );
}
