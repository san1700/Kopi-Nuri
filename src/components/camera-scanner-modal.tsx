"use client";

import { useEffect, useRef, useState } from "react";
import { X, Camera, AlertCircle } from "lucide-react";
import { Html5Qrcode } from "html5-qrcode";
import { computeAdaptiveQrBoxSize } from "@/lib/rwd-helpers";

interface CameraScannerModalProps {
  onScan: (decodedText: string) => void;
  onClose: () => void;
  hint?: string;
}

export function CameraScannerModal({
  onScan,
  onClose,
  hint = "Arahkan kamera ke QR Code pada kartu digital member.",
}: CameraScannerModalProps) {
  const [error, setError] = useState<string | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const containerId = "html5-qrcode-reader";

  useEffect(() => {
    let mounted = true;
    const scanner = new Html5Qrcode(containerId);
    scannerRef.current = scanner;

    const config = {
      fps: 15,
      qrbox: (viewfinderWidth: number, viewfinderHeight: number) =>
        computeAdaptiveQrBoxSize(viewfinderWidth, viewfinderHeight),
      aspectRatio: 1.0,
    };

    scanner
      .start(
        { facingMode: "environment" },
        config,
        (decodedText) => {
          if (!mounted) return;
          // Hentikan kamera dan teruskan hasil scan
          scanner
            .stop()
            .then(() => {
              onScan(decodedText.trim().toUpperCase());
              onClose();
            })
            .catch(() => {
              onScan(decodedText.trim().toUpperCase());
              onClose();
            });
        },
        () => {
          // ignore frame decode failures
        }
      )
      .catch((err) => {
        if (!mounted) return;
        console.error("Gagal memulai kamera", err);
        setError("Tidak dapat mengakses kamera. Pastikan izin kamera telah diberikan.");
      });

    return () => {
      mounted = false;
      if (scanner.isScanning) {
        scanner.stop().catch((e) => console.error("Error stopping scanner", e));
      }
    };
  }, [onScan, onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 min-[380px]:p-4 bg-black/75 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl max-w-sm w-full max-h-[90dvh] overflow-y-auto shadow-2xl border border-gray-100">
        <div className="flex items-center justify-between gap-2 px-4 min-[380px]:px-5 py-3.5 border-b border-gray-100 sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2 min-w-0">
            <Camera className="text-kopi-green shrink-0" size={20} />
            <h3 className="font-semibold text-gray-900 text-sm truncate">
              Scan QR dengan Kamera
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pemindai kamera"
            className="w-10 h-10 min-w-[40px] min-h-[40px] flex items-center justify-center text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg cursor-pointer shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-4 flex flex-col items-center">
          {error ? (
            <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-center text-xs text-kopi-coral">
              <AlertCircle size={32} className="mx-auto mb-2 text-kopi-coral" />
              {error}
            </div>
          ) : (
            <div className="w-full relative rounded-xl overflow-hidden bg-black aspect-square flex items-center justify-center">
              <div id={containerId} className="w-full h-full" />
            </div>
          )}
          <p className="text-xs text-gray-500 text-center mt-3">
            {hint}
          </p>
        </div>

        <div className="p-3 bg-gray-50 border-t border-gray-100 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-200 rounded-lg transition-colors cursor-pointer"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}

