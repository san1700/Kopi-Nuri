/**
 * Escape nilai CSV secara aman sekaligus menetralisasi formula injection
 * (=, +, -, @, tab, CR) agar aman dibuka di Excel / Google Sheets.
 */
export function escapeCsv(val: string | number | null | undefined): string {
  const raw = val === null || val === undefined ? "" : String(val);
  const str = /^[\t\r ]*[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (
    str.includes(",") ||
    str.includes('"') ||
    str.includes("\n") ||
    str.includes("\r")
  ) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}
