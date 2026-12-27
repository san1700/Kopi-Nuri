"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronDown, Moon, Sun, Sunrise } from "lucide-react";
import { Overlay, btnPrimary } from "@/components/ui/overlay";

// Jam harus sama dengan getDefaultWibShift di lib/format.ts
const SHIFTS = [
  { name: "Pagi", hours: "06.00–13.59", icon: Sunrise },
  { name: "Siang", hours: "14.00–21.59", icon: Sun },
  { name: "Malam", hours: "22.00–05.59", icon: Moon },
];

// Tinggi dianimasikan lewat grid 0fr -> 1fr supaya ukuran modal ikut berubah halus
function Section({
  title,
  open,
  onToggle,
  children,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const panelId = useId();
  return (
    <section data-accordion className="border-t border-[var(--line)] first:border-t-0">
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={onToggle}
          className="flex w-full min-h-[48px] cursor-pointer items-center justify-between gap-3 text-left text-[14.5px] font-bold"
        >
          {title}
          <ChevronDown
            size={18}
            aria-hidden="true"
            className={`shrink-0 text-[var(--mut)] transition-transform duration-300 ease-in-out motion-reduce:transition-none ${
              open ? "rotate-180" : ""
            }`}
          />
        </button>
      </h3>
      <div
        id={panelId}
        inert={!open}
        className={`grid transition-[grid-template-rows,opacity] duration-300 ease-in-out motion-reduce:transition-none ${
          open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
        }`}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="space-y-2.5 pb-4 leading-relaxed">{children}</div>
        </div>
      </div>
    </section>
  );
}

function Steps({ children }: { children: ReactNode }) {
  return (
    <ol className="list-decimal space-y-1.5 pl-5 marker:font-bold marker:text-[var(--brand)]">
      {children}
    </ol>
  );
}

export function GuideDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [active, setActive] = useState<string | null>("shift");
  const section = (key: string) => ({
    open: active === key,
    onToggle: () => setActive(active === key ? null : key),
  });

  return (
    <Overlay
      wide
      open={open}
      onClose={onClose}
      title="Panduan kasir"
      footer={
        <button type="button" className={btnPrimary} onClick={onClose}>
          Mengerti
        </button>
      }
    >
      <Section title="Shift Pagi, Siang, dan Malam" {...section("shift")}>
        <p>
          Shift menandai waktu kerja saat transaksi dicatat. Store Manager memakainya untuk melihat
          rekap per shift di Laporan. Shift tidak mengubah jumlah poin member.
        </p>
        <ul className="grid grid-cols-3 gap-2">
          {SHIFTS.map(({ name, hours, icon: Icon }) => (
            <li key={name} className="rounded-[12px] bg-[var(--bg)] px-2 py-3 text-center">
              <Icon size={20} aria-hidden="true" className="mx-auto mb-1 text-[var(--brand)]" />
              <b className="block">{name}</b>
              <span className="text-[12px] tabular-nums text-[var(--mut)]">{hours}</span>
            </li>
          ))}
        </ul>
        <ul className="list-disc space-y-1.5 pl-5 marker:text-[var(--brand)]">
          <li>Shift terpilih otomatis sesuai jam WIB. Biasanya tidak perlu diubah.</li>
          <li>
            Ganti manual kalau shift kerjamu berbeda dengan jamnya, misalnya shift Pagi yang masih
            melayani setelah pukul 14.00.
          </li>
          <li>
            Pilihan manual tetap terbawa saat pindah halaman, dan kembali otomatis setelah halaman
            dimuat ulang.
          </li>
          <li>Cek shift sebelum menyimpan. Shift pada data yang sudah tersimpan tidak bisa diubah.</li>
        </ul>
      </Section>

      <Section title="Mencatat transaksi" {...section("transaksi")}>
        <Steps>
          <li>Buka Kasir transaksi, lalu scan QR member atau ketik nama, no. HP, atau kodenya.</li>
          <li>Isi total belanja. Perkiraan poin langsung terlihat.</li>
          <li>Tekan Catat transaksi. Poin masuk ke saldo member.</li>
        </Steps>
      </Section>

      <Section title="Menerima voucher member" {...section("voucher")}>
        <Steps>
          <li>Buka Scan Voucher, lalu scan QR voucher dari HP member.</li>
          <li>Cocokkan nama member dan reward-nya.</li>
          <li>Tekan ACC, lalu serahkan reward. Poin sudah terpotong saat member membuat voucher.</li>
        </Steps>
      </Section>

      <Section title="Menukar poin langsung di kasir" {...section("tukar")}>
        <Steps>
          <li>Buka Tukar reward, lalu scan member.</li>
          <li>Pilih reward yang bertombol Tukar. Reward lain menampilkan alasan belum bisa ditukar.</li>
          <li>Periksa sisa saldo, lalu konfirmasi. Poin langsung terpotong.</li>
        </Steps>
      </Section>

      <Section title="Kalau salah input" {...section("salah")}>
        <ul className="list-disc space-y-1.5 pl-5 marker:text-[var(--brand)]">
          <li>
            Salah tukar reward: buka Riwayat poin, ketuk datanya, lalu tekan Batalkan penukaran dan
            isi alasannya. Poin dan stok kembali.
          </li>
          <li>Salah nominal belanja: minta Store Manager melakukan void di Laporan.</li>
          <li>
            Koneksi putus saat menyimpan: tekan Catat transaksi lagi. Transaksi tidak tercatat dua
            kali.
          </li>
        </ul>
      </Section>
    </Overlay>
  );
}
