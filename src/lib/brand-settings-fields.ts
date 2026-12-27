/** Aturan poin per Brand, urut sesuai formulir. */
export const RULE_FIELDS = [
  { key: "earn_rupiah_unit", group: "Poin", label: "Belanja kelipatan (Rp)", hint: "Setiap kelipatan ini member mendapat poin.", min: 1000 },
  { key: "earn_points_per_unit", group: "Poin", label: "Poin per kelipatan", hint: "", min: 1 },
  { key: "signup_bonus", group: "Poin", label: "Bonus daftar (poin)", hint: "Isi 0 jika tidak ada bonus.", min: 0 },
  { key: "redeem_min_points", group: "Penukaran", label: "Minimal poin untuk menukar", hint: "", min: 1 },
  { key: "redeem_daily_limit", group: "Penukaran", label: "Batas penukaran per hari", hint: "Per member. Isi 0 untuk tanpa batas.", min: 0 },
  { key: "level_silver_min", group: "Level Member", label: "Silver mulai (poin)", hint: "", min: 0 },
  { key: "level_gold_min", group: "Level Member", label: "Gold mulai (poin)", hint: "", min: 1 },
  { key: "level_platinum_min", group: "Level Member", label: "Platinum mulai (poin)", hint: "", min: 2 },
] as const;

export type RuleKey = (typeof RULE_FIELDS)[number]["key"];
export type RuleValues = Record<RuleKey, string>;

const LABELS: Record<string, string> = {
  ...Object.fromEntries(RULE_FIELDS.map((f) => [f.key, f.label])),
  name: "Nama",
  address: "Alamat",
  primaryColor: "Warna utama",
  wa_enable_comeback: "Ajakan kembali otomatis",
  wa_inactive_days: "Dikirim setelah tidak datang (hari)",
  wa_cooldown_days: "Jeda antar pesan (hari)",
};

export interface SettingChange {
  key: string;
  from: string;
  to: string;
}

export const settingLabel = (key: string) => LABELS[key] ?? key;

export function settingValue(value: string) {
  if (value === "true") return "Menyala";
  if (value === "false") return "Mati";
  return /^\d+$/.test(value) ? Number(value).toLocaleString("id-ID") : value;
}
