/**
 * Konstanta murni indikator kunjungan ulang & peringkat outlet bulanan.
 * Dipisahkan dari modul Prisma agar aman diimpor oleh komponen Client maupun Server.
 */

export const REPEAT_VISIT_DAILY_TARGET = 5;

export const OUTLET_RANKING_MAX_INDICATOR_SCORE = 75;
export const OUTLET_RANKING_SILVER_THRESHOLD = 100;
export const OUTLET_RANKING_MAX_TOTAL_SCORE = 150;
export const OUTLET_NEW_MEMBER_MONTHLY_TARGET = 50;
export const OUTLET_REPEAT_GREEN_DAYS_TARGET = 30;

/**
 * Menyaring daftar entitas ber-outlet sesuai saklar "Hanya outlet aktif",
 * sambil tetap menyertakan outlet nonaktif apabila sedang dipilih (`selectedBranchId`).
 */
export function filterVisibleOutletsByActive<
  T extends { branchId: string; isActive: boolean }
>(
  items: readonly T[],
  onlyActive: boolean,
  selectedBranchId?: string
): T[] {
  if (!onlyActive) return [...items];
  return items.filter(
    (item) =>
      item.isActive ||
      (selectedBranchId !== undefined && item.branchId === selectedBranchId)
  );
}
