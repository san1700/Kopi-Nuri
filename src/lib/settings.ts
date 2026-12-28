import { Prisma, PrismaClient } from "@prisma/client";
import prisma from "@/lib/prisma";

export type SettingsClient = PrismaClient | Prisma.TransactionClient;

export type SettingsMap = Record<string, string>;

export const DEFAULT_BRAND_SETTINGS_MAP: Record<string, string> = {
  earn_rupiah_unit: "10000",
  earn_points_per_unit: "5",
  signup_bonus: "10",
  redeem_min_points: "100",
  redeem_daily_limit: "0",
  level_silver_min: "0",
  level_gold_min: "500",
  level_platinum_min: "1500",
  wa_inactive_days: "3",
  wa_cooldown_days: "7",
  wa_enable_comeback: "true",
  wa_enable_welcome: "false",
  wa_enable_transaction: "false",
  wa_enable_redemption: "false",
};

/**
 * Baca semua Setting untuk 1 Brand dari database
 */
export async function getAllSettings(
  brandId: string,
  db: SettingsClient = prisma
): Promise<SettingsMap> {
  const rows = await db.setting.findMany({ where: { brandId } });
  const map: SettingsMap = { ...DEFAULT_BRAND_SETTINGS_MAP };
  for (const row of rows) {
    map[row.key] = row.value;
  }
  return map;
}

/**
 * Baca satu Setting berdasarkan key & brandId
 */
export async function getSetting(
  key: string,
  brandId: string,
  db: SettingsClient = prisma
): Promise<string | null> {
  const row = await db.setting.findUnique({
    where: { brandId_key: { brandId, key } },
  });
  return row?.value ?? DEFAULT_BRAND_SETTINGS_MAP[key] ?? null;
}

/**
 * Baca satu Setting berdasarkan key & brandId, kembalikan sebagai number
 */
export async function getSettingNumber(
  key: string,
  brandId: string,
  db: SettingsClient = prisma
): Promise<number> {
  const val = await getSetting(key, brandId, db);
  if (val === null) throw new Error(`Setting "${key}" tidak ditemukan`);
  return Number(val);
}

/**
 * Key-key Setting yang digunakan sistem
 */
export const SETTING_KEYS = {
  EARN_RUPIAH_UNIT: "earn_rupiah_unit",
  EARN_POINTS_PER_UNIT: "earn_points_per_unit",
  SIGNUP_BONUS: "signup_bonus",
  REDEEM_MIN_POINTS: "redeem_min_points",
  REDEEM_DAILY_LIMIT: "redeem_daily_limit",
  LEVEL_SILVER_MIN: "level_silver_min",
  LEVEL_GOLD_MIN: "level_gold_min",
  LEVEL_PLATINUM_MIN: "level_platinum_min",
  WA_INACTIVE_DAYS: "wa_inactive_days",
  WA_COOLDOWN_DAYS: "wa_cooldown_days",
  WA_ENABLE_COMEBACK: "wa_enable_comeback",
  WA_ENABLE_WELCOME: "wa_enable_welcome",
  WA_ENABLE_TRANSACTION: "wa_enable_transaction",
  WA_ENABLE_REDEMPTION: "wa_enable_redemption",
} as const;
