"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, Copy, QrCode } from "lucide-react";
import { toast } from "sonner";
import { Overlay, btnPrimary, btnSecondary, useLast } from "@/components/ui/overlay";

export interface MemberVoucherQrView {
  voucherCode: string;
  rewardName: string;
  pointsSpent: number;
  qrDataUrl?: string | null;
  items?: Array<{ slot: string; name: string }>;
  brandName?: string | null;
  newBalance?: number;
}

export function MemberVoucherQrModal({
  voucher,
  onClose,
  onCancel,
  fresh = false,
}: {
  voucher: MemberVoucherQrView | null;
  onClose: () => void;
  /** Tampilkan tombol batalkan voucher. */
  onCancel?: () => void;
  /** Voucher baru dibuat: tampilkan sisa saldo dan tautan ke daftar voucher. */
  fresh?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const shown = useLast(voucher);

  function handleCopy() {
    if (!shown) return;
    navigator.clipboard.writeText(shown.voucherCode);
    setCopied(true);
    toast.success(`Kode voucher ${shown.voucherCode} disalin`);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <Overlay
      open={voucher !== null}
      onClose={onClose}
      title={fresh ? "Voucher siap dipakai" : "Voucher"}
      footer={
        <>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className={`${btnSecondary} flex-1 text-[var(--bad)]`}
            >
              Batalkan voucher
            </button>
          )}
          {fresh && (
            <Link href="/member/voucher" onClick={onClose} className={`${btnSecondary} flex-1`}>
              Lihat voucher saya
            </Link>
          )}
          <button type="button" onClick={onClose} className={`${btnPrimary} flex-1`}>
            Selesai
          </button>
        </>
      }
    >
      {shown && (
        <div className="flex flex-col items-center text-center">
          <div className="rounded-[16px] border border-[var(--line)] bg-white p-2">
            {shown.qrDataUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={shown.qrDataUrl}
                alt={`QR voucher ${shown.voucherCode}`}
                className="block w-48 h-48 min-[380px]:w-56 min-[380px]:h-56 object-contain"
              />
            ) : (
              <div className="grid w-48 h-48 min-[380px]:w-56 min-[380px]:h-56 place-items-center text-[var(--mut)]">
                <QrCode size={48} aria-hidden="true" />
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleCopy}
            aria-label={`Salin kode ${shown.voucherCode}`}
            className="mt-2 inline-flex min-h-[44px] items-center gap-2 rounded-[10px] px-3 font-mono text-[17px] font-bold cursor-pointer hover:bg-[var(--in)]"
          >
            {shown.voucherCode}
            {copied ? (
              <Check size={16} className="text-[var(--brand)]" />
            ) : (
              <Copy size={16} className="text-[var(--mut)]" />
            )}
          </button>

          <h3 className="mt-1 text-[16px] font-bold">{shown.rewardName}</h3>
          {!!shown.items?.length && (
            <p className="mt-0.5 text-[14px] text-[var(--mut)]">
              {shown.items.map((item) => item.name).join(", ")}
            </p>
          )}
          <p className="mt-2 text-[14px] leading-relaxed text-[var(--mut)]">
            Tunjukkan QR ini ke kasir di semua outlet aktif {shown.brandName || "brand"}.{" "}
            {shown.pointsSpent.toLocaleString("id-ID")} poin sudah dipotong
            {shown.newBalance !== undefined
              ? `, sisa saldo ${shown.newBalance.toLocaleString("id-ID")} poin.`
              : "."}
          </p>
        </div>
      )}
    </Overlay>
  );
}
