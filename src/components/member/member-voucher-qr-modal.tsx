"use client";

import Link from "next/link";
import { useState } from "react";
import { X, Copy, Check, QrCode, ArrowRight } from "lucide-react";
import { toast } from "sonner";

export interface MemberVoucherQrView {
  voucherCode: string;
  rewardName: string;
  pointsSpent: number;
  qrDataUrl?: string | null;
  items?: Array<{ slot: string; name: string }>;
  brandName?: string | null;
  newBalance?: number;
}

const SLOT_LABEL: Record<string, string> = {
  DRINK: "Minuman",
  SNACK: "Snack",
  FOOD: "Makanan",
  MERCH: "Merchandise",
};

export function MemberVoucherQrModal({
  voucher,
  onClose,
  showAllVouchersLink = false,
}: {
  voucher: MemberVoucherQrView | null;
  onClose: () => void;
  showAllVouchersLink?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  if (!voucher) return null;

  function handleCopy() {
    if (!voucher) return;
    navigator.clipboard.writeText(voucher.voucherCode);
    setCopied(true);
    toast.success(`Kode voucher ${voucher.voucherCode} disalin`);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`QR Voucher ${voucher.voucherCode}`}
      className="fixed inset-0 bg-black/80 backdrop-blur-md z-50 flex flex-col items-center justify-center p-5 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Tutup QR Voucher"
        className="absolute top-5 right-5 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center hover:bg-white/25 transition-colors cursor-pointer"
      >
        <X className="w-5 h-5" />
      </button>

      <div
        className="bg-white rounded-[24px] p-5 flex flex-col items-center shadow-2xl max-w-xs w-full text-center"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#E9F6EE] text-[#1F5C2E] mb-2">
          Siap Ditukar (UNUSED)
        </span>

        <h3 className="text-[16px] font-extrabold text-stone-900 leading-snug">
          {voucher.rewardName}
        </h3>
        <p className="text-[12px] font-bold text-[#1F5C2E] mt-0.5">
          -{voucher.pointsSpent.toLocaleString("id-ID")} poin
        </p>

        {voucher.items && voucher.items.length > 0 && (
          <ul className="mt-2 w-full bg-stone-50 border border-stone-200 rounded-[12px] px-3 py-2 text-left text-[11.5px] text-stone-700 space-y-0.5">
            {voucher.items.map((it, idx) => (
              <li key={idx} className="truncate">
                • {SLOT_LABEL[it.slot] ?? it.slot}: <b>{it.name}</b>
              </li>
            ))}
          </ul>
        )}

        <div className="my-3.5 bg-white p-2 rounded-[16px] border border-stone-200">
          {voucher.qrDataUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={voucher.qrDataUrl}
              alt={`QR Voucher ${voucher.voucherCode}`}
              className="w-56 h-56 object-contain block"
            />
          ) : (
            <div className="w-56 h-56 flex items-center justify-center bg-stone-100 text-stone-400 rounded-xl">
              <QrCode className="w-12 h-12" />
            </div>
          )}
        </div>

        <div className="w-full bg-stone-100 rounded-[14px] px-3 py-2.5 flex items-center justify-between gap-2">
          <div className="text-left min-w-0">
            <span className="block text-[10px] font-bold uppercase tracking-wider text-stone-500">
              Kode Voucher
            </span>
            <span className="font-mono text-[18px] font-black tracking-widest text-stone-900 select-all">
              {voucher.voucherCode}
            </span>
          </div>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[10px] bg-white border border-stone-200 text-[11.5px] font-bold text-stone-700 hover:bg-stone-50 cursor-pointer shrink-0"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            {copied ? "Disalin" : "Salin"}
          </button>
        </div>

        {voucher.newBalance !== undefined && (
          <p className="text-[11.5px] text-stone-600 mt-2.5">
            Sisa saldo: <b>{voucher.newBalance.toLocaleString("id-ID")} poin</b>
          </p>
        )}

        <p className="text-[11.5px] text-stone-500 mt-2 leading-relaxed">
          Tunjukkan QR atau kode ini ke kasir di semua outlet aktif{" "}
          {voucher.brandName || "brand"} untuk ACC penukaran.
        </p>

        <div className="w-full flex flex-col gap-2 mt-4">
          {showAllVouchersLink && (
            <Link
              href="/member/voucher"
              onClick={onClose}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-[12px] bg-[#1F5C2E] text-white text-[13px] font-bold hover:opacity-95"
            >
              Lihat Voucher Saya
              <ArrowRight className="w-4 h-4" />
            </Link>
          )}
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 rounded-[12px] border border-stone-200 bg-stone-50 text-stone-700 text-[13px] font-bold hover:bg-stone-100 cursor-pointer"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
