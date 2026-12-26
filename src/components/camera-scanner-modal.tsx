"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle } from "lucide-react";
import { Html5Qrcode } from "html5-qrcode";
import { Overlay, btnSecondary, useMountedOverlay } from "@/components/ui/overlay";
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
  const overlay = useMountedOverlay(onClose);
  return (
    <Overlay
      {...overlay}
      title="Pindai QR"
      description={hint}
      footer={
        <button type="button" className={btnSecondary} onClick={overlay.onClose}>
          Tutup
        </button>
      }
    >
      <CameraReader onScan={onScan} onClose={overlay.onClose} />
    </Overlay>
  );
}

/** Terpisah supaya kamera baru dinyalakan setelah wadahnya ada di layar. */
function CameraReader({ onScan, onClose }: Pick<CameraScannerModalProps, "onScan" | "onClose">) {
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

  return error ? (
    <p
      role="alert"
      className="flex flex-col items-center gap-2 rounded-[14px] bg-[var(--badbg)] px-4 py-6 text-center text-[13.5px] font-semibold text-[var(--bad)]"
    >
      <AlertCircle size={28} />
      {error}
    </p>
  ) : (
    <div className="aspect-square w-full overflow-hidden rounded-[14px] bg-black">
      <div id={containerId} className="size-full" />
    </div>
  );
}
