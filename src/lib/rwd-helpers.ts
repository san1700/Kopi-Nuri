const SEGMENTED_GRID_COLS: Record<number, string> = {
  1: "grid-cols-1",
  2: "grid-cols-2",
  3: "grid-cols-3",
  4: "grid-cols-4",
};

/**
 * Menentukan kelas jumlah kolom mobile untuk SegmentedControl agar tidak menyisakan kolom kosong.
 */
export function getSegmentedGridColsClass(optionCount: number): string {
  if (optionCount <= 1) return "grid-cols-1";
  return SEGMENTED_GRID_COLS[optionCount] ?? "grid-flow-col auto-cols-[minmax(0,1fr)]";
}

/**
 * Menghitung ukuran kotak pemindai QR agar proporsional di layar sempit (320px+) hingga desktop.
 */
export function computeAdaptiveQrBoxSize(
  viewfinderWidth: number,
  viewfinderHeight: number
): { width: number; height: number } {
  const minDim = Math.max(0, Math.floor(Math.min(viewfinderWidth, viewfinderHeight)));
  if (minDim === 0) return { width: 180, height: 180 };
  const target = Math.min(250, Math.max(140, Math.floor(minDim * 0.72)));
  const edge = Math.min(minDim, target);
  return { width: edge, height: edge };
}
