"use client";

import { useState, useEffect } from "react";
import Image from "next/image";
import { Printer } from "lucide-react";
import { formatTanggal } from "@/lib/format";
import { formatPhoneDisplay } from "@/lib/phone";
import { generateMemberQrDataUrl } from "@/app/actions/member";
import { MemberLevel } from "@/lib/points";
import { Overlay, btnPrimary, btnSecondary, useMountedOverlay } from "@/components/ui/overlay";

interface MemberCardModalProps {
  member: {
    id: string;
    code: string;
    name: string;
    phone: string;
    level: MemberLevel;
    balance: number;
    createdAt: Date | string;
    brand?: {
      name: string;
      logoUrl?: string | null;
      primaryColor?: string | null;
    } | null;
    branch?: {
      name: string;
    } | null;
  } | null;
  onClose: () => void;
}

export function MemberCardModal({ member, onClose }: MemberCardModalProps) {
  const overlay = useMountedOverlay(onClose);
  const [qrUrl, setQrUrl] = useState<string>("");
  const [loadingQr, setLoadingQr] = useState<boolean>(true);

  useEffect(() => {
    if (!member) return;
    let isMounted = true;
    generateMemberQrDataUrl(member.code)
      .then((url) => {
        if (isMounted) {
          setQrUrl(url);
          setLoadingQr(false);
        }
      })
      .catch((err) => {
        console.error("Gagal generate QR", err);
        if (isMounted) setLoadingQr(false);
      });

    return () => {
      isMounted = false;
    };
  }, [member]);

  if (!member) return null;

  function handlePrint() {
    window.print();
  }

  const levelStyles: Record<MemberLevel, { badge: string; border: string; bg: string }> = {
    Silver: {
      badge: "bg-slate-200 text-slate-800",
      border: "border-slate-300",
      bg: "from-slate-800 to-slate-900",
    },
    Gold: {
      badge: "bg-amber-100 text-amber-900 font-bold border border-amber-300",
      border: "border-amber-400",
      bg: "from-amber-900 via-stone-900 to-amber-950",
    },
    Platinum: {
      badge: "bg-emerald-100 text-emerald-950 font-bold border border-emerald-300",
      border: "border-emerald-500",
      bg: "from-[#1F5C2E] via-stone-900 to-emerald-950",
    },
  };

  const style = levelStyles[member.level] || levelStyles.Silver;
  const brandName = member.brand?.name || "Kopi Nuri Indonesia";
  const brandLogoUrl =
    member.brand !== undefined ? member.brand?.logoUrl ?? null : "/logo.png";
  const brandColor = member.brand?.primaryColor || "#1F5C2E";
  const brandSub = member.branch?.name || "LOYALTY CARD";
  const isDefaultKopiNuri =
    brandName.toLowerCase().includes("kopi nuri") || brandLogoUrl === "/logo.png";

  return (
    <Overlay
      {...overlay}
      title="Kartu member"
      description="QR bisa dipindai scanner atau kamera kasir."
      footer={
        <>
          <button type="button" className={btnSecondary} onClick={overlay.onClose}>
            Tutup
          </button>
          <button type="button" className={btnPrimary} onClick={handlePrint}>
            <Printer size={16} />
            Cetak kartu
          </button>
        </>
      }
    >
      <div className="flex justify-center">
          <div
            id="printable-loyalty-card"
            className={`w-full max-w-[400px] rounded-2xl bg-gradient-to-br ${style.bg} text-white p-4 min-[420px]:p-6 shadow-xl relative overflow-hidden border ${style.border} print:w-[85.6mm] print:h-auto print:rounded-lg print:shadow-none print:m-0`}
          >
            {/* Dekorasi Aksen Lingkaran Brand */}
            <div className="absolute -right-12 -top-12 w-40 h-40 bg-white/5 rounded-full blur-xl pointer-events-none" />
            <div className="absolute -left-12 -bottom-12 w-40 h-40 bg-kopi-olive/10 rounded-full blur-xl pointer-events-none" />

            {/* Header Kartu */}
            <div className="flex flex-col min-[420px]:flex-row min-[420px]:items-start justify-between gap-2.5 relative z-10 mb-4">
              <div className="flex items-center gap-3 min-w-0">
                {brandLogoUrl ? (
                  <div className="bg-white p-1 rounded-lg shrink-0">
                    <Image
                      src={brandLogoUrl}
                      alt={brandName}
                      width={38}
                      height={38}
                      className="object-contain"
                    />
                  </div>
                ) : (
                  <div
                    className="w-[46px] h-[46px] rounded-lg flex items-center justify-center font-bold text-sm text-white border border-white/25 shrink-0"
                    style={{ backgroundColor: brandColor }}
                  >
                    {brandName.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <h3 className="font-bold tracking-wide text-sm leading-tight text-white uppercase truncate">
                    {isDefaultKopiNuri ? "KOPI NURI" : brandName}
                  </h3>
                  <p className="text-[10px] text-white/80 tracking-wider uppercase truncate">
                    {isDefaultKopiNuri ? "COFFEE & SPACE" : brandSub}
                  </p>
                </div>
              </div>
              <span
                className={`self-start text-xs px-2.5 py-0.5 rounded-full tracking-wide uppercase font-semibold shrink-0 ${style.badge}`}
              >
                {member.level}
              </span>
            </div>

            {/* QR Code Utama - Bersih, Latar Putih Polos, Min 180px */}
            <div className="flex flex-col items-center justify-center my-3 relative z-10">
              <div className="bg-white p-2.5 min-[380px]:p-3 rounded-xl shadow-md flex items-center justify-center">
                {loadingQr ? (
                  <div className="w-[180px] h-[180px] flex items-center justify-center text-gray-600 text-xs">
                    Memuat QR...
                  </div>
                ) : (
                  <Image
                    src={qrUrl}
                    alt={`QR Code ${member.code}`}
                    width={180}
                    height={180}
                    unoptimized
                    className="w-[180px] h-[180px] block"
                  />
                )}
              </div>
              <p className="font-mono text-sm tracking-widest font-bold mt-2 text-white">
                {member.code}
              </p>
            </div>

            {/* Informasi Member */}
            <div className="pt-2.5 border-t border-white/10 flex flex-col min-[420px]:flex-row min-[420px]:justify-between min-[420px]:items-end gap-2 relative z-10">
              <div className="min-w-0">
                <p className="font-semibold text-sm text-white truncate">
                  {member.name}
                </p>
                <p className="text-[11px] text-white/80">
                  {formatPhoneDisplay(member.phone)}
                </p>
              </div>
              <div className="min-[420px]:text-right shrink-0">
                <p className="text-[10px] text-white/75">Saldo Poin</p>
                <p className="font-bold text-sm text-kopi-olive-light">
                  {member.balance.toLocaleString("id-ID")} pts
                </p>
              </div>
            </div>

            <div className="mt-2 text-[9px] text-white/75 text-center relative z-10">
              Member sejak {formatTanggal(member.createdAt)}
            </div>
          </div>
      </div>
    </Overlay>
  );
}
