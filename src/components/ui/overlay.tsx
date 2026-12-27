"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { Loader2, X } from "lucide-react";

/**
 * Lapisan di atas halaman: modal di tengah, atau slide over dari kanan
 * (dari bawah di HP). Fokus terkunci di dalam dan Esc menutup, kecuali saat `busy`.
 */
export function Overlay({
  open,
  onClose,
  onClosed,
  title,
  description,
  children,
  footer,
  side = false,
  wide = false,
  busy = false,
}: {
  open: boolean;
  onClose: () => void;
  /** Dipanggil setelah animasi tutup selesai. */
  onClosed?: () => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  side?: boolean;
  wide?: boolean;
  busy?: boolean;
}) {
  const position = side
    ? "inset-x-0 bottom-0 max-h-[88dvh] rounded-t-[22px] data-starting-style:translate-y-full data-ending-style:translate-y-full sm:inset-y-3 sm:right-3 sm:left-auto sm:max-h-none sm:w-[420px] sm:rounded-[22px] sm:data-starting-style:translate-y-0 sm:data-ending-style:translate-y-0 sm:data-starting-style:translate-x-[110%] sm:data-ending-style:translate-x-[110%]"
    : `top-1/2 left-1/2 w-[calc(100vw-24px)] -translate-x-1/2 -translate-y-1/2 max-h-[90dvh] rounded-[22px] data-starting-style:opacity-0 data-ending-style:opacity-0 data-starting-style:scale-[0.97] data-ending-style:scale-[0.97] ${
        wide ? "max-w-lg" : "max-w-md"
      }`;

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
      onOpenChangeComplete={(next) => {
        if (!next) onClosed?.();
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-200 data-starting-style:opacity-0 data-ending-style:opacity-0 motion-reduce:transition-none" />
        <Dialog.Popup
          className={`fixed z-50 flex flex-col overflow-hidden bg-[var(--card)] text-[var(--ink)] shadow-2xl outline-none transition duration-200 ease-out motion-reduce:transition-none print:transition-none print:translate-none print:scale-none ${position}`}
        >
          <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3">
            <div className="min-w-0">
              <Dialog.Title className="text-[17px] font-bold tracking-[-0.02em] leading-snug">
                {title}
              </Dialog.Title>
              {description && (
                <Dialog.Description className="mt-1 text-[13px] leading-relaxed text-[var(--mut)]">
                  {description}
                </Dialog.Description>
              )}
            </div>
            <Dialog.Close
              disabled={busy}
              aria-label="Tutup"
              className="-mr-2 -mt-1.5 grid size-10 shrink-0 place-items-center rounded-[10px] text-[var(--mut)] hover:bg-[var(--bg)] hover:text-[var(--ink)] cursor-pointer disabled:opacity-40"
            >
              <X size={18} />
            </Dialog.Close>
          </div>
          {children && (
            <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 text-[13.5px] [scrollbar-color:var(--line)_transparent] [scrollbar-width:thin] has-data-accordion:[scrollbar-gutter:stable]">
              {children}
            </div>
          )}
          {footer && (
            <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--line)] px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
              {footer}
            </div>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/**
 * Untuk modal yang dipasang dengan `{terbuka && <Modal onClose={...} />}`:
 * buka dan tutupnya tetap beranimasi, `onClose` baru dipanggil setelah animasi selesai.
 */
export function useMountedOverlay(onClose: () => void) {
  const [open, setOpen] = useState(false);
  const closing = useRef(false);
  useEffect(() => {
    const id = setTimeout(() => setOpen(true));
    return () => clearTimeout(id);
  }, []);
  const close = useCallback(() => {
    closing.current = true;
    setOpen(false);
  }, []);
  return {
    open,
    onClose: close,
    onClosed: () => {
      if (closing.current) onClose();
    },
  };
}

/** Nilai terakhir yang tidak null, supaya isi dialog tidak hilang selama animasi tutup. */
export function useLast<T>(value: T | null): T | null {
  const [last, setLast] = useState(value);
  if (value !== null && value !== last) setLast(value);
  return value ?? last;
}

export const btnSecondary =
  "min-h-[44px] inline-flex items-center justify-center gap-2 rounded-[12px] border border-[var(--line)] bg-[var(--card)] px-4 py-2 text-[14px] font-semibold text-[var(--ink)] cursor-pointer hover:bg-[var(--in)] disabled:opacity-50 disabled:cursor-not-allowed";
export const btnPrimary =
  "min-h-[44px] inline-flex items-center justify-center gap-2 rounded-[12px] bg-[var(--btn)] px-4 py-2 text-[14px] font-semibold text-white cursor-pointer hover:opacity-95 disabled:opacity-50 disabled:cursor-not-allowed";
export const btnDanger = btnPrimary.replace("bg-[var(--btn)]", "bg-[var(--danger)]");

export function ConfirmDialog({
  open,
  title,
  description,
  children,
  confirmLabel,
  cancelLabel = "Batal",
  danger = false,
  busy = false,
  disabled = false,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  disabled?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Overlay
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      busy={busy}
      footer={
        <>
          <button type="button" className={btnSecondary} disabled={busy} onClick={onClose}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={danger ? btnDanger : btnPrimary}
            disabled={busy || disabled}
            onClick={onConfirm}
          >
            {busy && <Loader2 size={16} className="animate-spin" />}
            {confirmLabel}
          </button>
        </>
      }
    >
      {children}
    </Overlay>
  );
}
