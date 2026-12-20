import type { Shift } from "@prisma/client";

export const WIB_TIME_ZONE = "Asia/Jakarta";
export const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

/**
 * Konversi Date/string menjadi tanggal kalender Asia/Jakarta (YYYY-MM-DD).
 */
export function toWibDateString(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  const wib = new Date(d.getTime() + WIB_OFFSET_MS);
  const y = wib.getUTCFullYear();
  const m = String(wib.getUTCMonth() + 1).padStart(2, "0");
  const day = String(wib.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Rentang UTC start/end untuk satu tanggal kalender WIB (00:00:00.000 - 23:59:59.999 WIB).
 */
export function getWibDayBounds(dateStr: string): { start: Date; end: Date } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw new Error(`Format tanggal WIB tidak valid: ${dateStr}`);
  }
  const [y, m, d] = dateStr.split("-").map(Number);
  const start = new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0) - WIB_OFFSET_MS);
  const end = new Date(Date.UTC(y, m - 1, d, 23, 59, 59, 999) - WIB_OFFSET_MS);
  return { start, end };
}

/**
 * Tentukan shift kasir bawaan berdasarkan jam saat ini di zona waktu WIB (Asia/Jakarta).
 */
export function getDefaultWibShift(now: Date = new Date()): Shift {
  const hourStr = new Intl.DateTimeFormat("en-US", {
    timeZone: WIB_TIME_ZONE,
    hour: "numeric",
    hour12: false,
  }).format(now);
  const hour = Number(hourStr) % 24;
  if (hour >= 6 && hour < 14) return "PAGI";
  if (hour >= 14 && hour < 22) return "SIANG";
  return "MALAM";
}

/**
 * Format angka ke Rupiah: Rp 25.000
 */
export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

/**
 * Format tanggal ke format Indonesia: 25 November 2026
 */
export function formatTanggal(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(d);
}

/**
 * Format tanggal dan waktu: 25 November 2026, 14:30 WIB
 */
export function formatTanggalWaktu(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
    timeZoneName: "short",
  }).format(d);
}

/**
 * Format tanggal pendek: 25/11/2026
 */
export function formatTanggalPendek(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(d);
}

/**
 * Format waktu saja: 14:30
 */
export function formatWaktu(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  }).format(d);
}

/**
 * Waktu sekarang di zona Asia/Jakarta
 */
export function nowJakarta(): Date {
  return new Date(
    new Date().toLocaleString("en-US", { timeZone: "Asia/Jakarta" })
  );
}

/**
 * Ambil inisial 2 huruf dari nama member untuk avatar leaderboard.
 */
export function getMemberInitials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .map((w) => w.replace(/[^a-zA-Z0-9]/g, ""))
    .filter(Boolean);

  if (words.length === 0) return "MB";
  if (words.length === 1) {
    return words[0].slice(0, 2).toUpperCase();
  }
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

