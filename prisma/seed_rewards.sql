-- =============================================================================
-- Kopi Nuri: Skrip SQL Lengkap Data Reward & Pengaturan Penukaran (Staging)
-- =============================================================================
-- Catatan:
-- 1. Idempoten & aman per Brand: semua upsert Setting dan Reward hanya menyentuh
--    brand 'kopi-nuri-indonesia', tanpa menghapus "Reward" maupun "Redemption".
-- 2. Kolom "id" diisi dengan gen_random_uuid()::text karena tidak punya DEFAULT.
-- =============================================================================

BEGIN;

-- 1. Setting batas penukaran harian per member untuk Kopi Nuri Indonesia (0 = tanpa batas)
INSERT INTO "Setting" ("id", "brandId", "key", "value")
SELECT gen_random_uuid()::text, b."id", 'redeem_daily_limit', '0'
FROM "Brand" b
WHERE b."slug" = 'kopi-nuri-indonesia'
ON CONFLICT ("brandId", "key") DO UPDATE SET "value" = '0';

-- 2. Daftar 17 reward aktif resmi untuk Kopi Nuri Indonesia
CREATE TEMP TABLE _official_rewards (
  "name" TEXT NOT NULL,
  "description" TEXT,
  "pointsCost" INTEGER NOT NULL,
  "stock" INTEGER,
  "category" "RewardCategory",
  "kind" "RewardKind" NOT NULL,
  "isBundleOption" BOOLEAN NOT NULL,
  "isRedeemableAlone" BOOLEAN NOT NULL,
  "isActive" BOOLEAN NOT NULL
) ON COMMIT DROP;

INSERT INTO _official_rewards (
  "name", "description", "pointsCost", "stock", "category", "kind", "isBundleOption", "isRedeemableAlone", "isActive"
) VALUES
  ('Coffee Milk',                'Minuman reguler — Coffee Milk',                                 100,  NULL, 'DRINK'::"RewardCategory", 'SINGLE'::"RewardKind", false, true,  true),
  ('Mineral Water',              'Minuman reguler — Mineral Water',                               100,  NULL, 'DRINK'::"RewardCategory", 'SINGLE'::"RewardKind", true,  true,  true),
  ('Tea Original',               'Minuman reguler — Tea Original',                                100,  NULL, 'DRINK'::"RewardCategory", 'SINGLE'::"RewardKind", false, true,  true),
  ('Coffee Hazelnut',            'Minuman reguler — Coffee Hazelnut',                             500,  NULL, 'DRINK'::"RewardCategory", 'SINGLE'::"RewardKind", true,  true,  true),
  ('Coffee Caramel',             'Minuman reguler — Coffee Caramel',                              500,  NULL, 'DRINK'::"RewardCategory", 'SINGLE'::"RewardKind", true,  true,  true),
  ('Matcha',                     'Minuman reguler — Matcha',                                      500,  NULL, 'DRINK'::"RewardCategory", 'SINGLE'::"RewardKind", true,  true,  true),
  ('Mie Goreng',                 'Makanan — Mie Goreng',                                          500,  NULL, 'FOOD'::"RewardCategory",  'SINGLE'::"RewardKind", false, true,  true),
  ('Mie Rebus',                  'Makanan — Mie Rebus',                                           500,  NULL, 'FOOD'::"RewardCategory",  'SINGLE'::"RewardKind", false, true,  true),
  ('Tahu Cabe Garam',            'Snack — Tahu Cabe Garam',                                       500,  NULL, 'SNACK'::"RewardCategory", 'SINGLE'::"RewardKind", true,  true,  true),
  ('Mendoan',                    'Snack — Mendoan (pilihan Paket 1000 Poin)',                     1000, NULL, 'SNACK'::"RewardCategory", 'SINGLE'::"RewardKind", true,  false, true),
  ('French Fries',               'Snack — French Fries (pilihan Paket 1000 Poin)',                1000, NULL, 'SNACK'::"RewardCategory", 'SINGLE'::"RewardKind", true,  false, true),
  ('Pisang Goreng Ori',          'Snack — Pisang Goreng Ori (pilihan Paket 1000 Poin)',           1000, NULL, 'SNACK'::"RewardCategory", 'SINGLE'::"RewardKind", true,  false, true),
  ('Dimsum',                     'Snack — Dimsum (pilihan Paket 1000 Poin)',                      1000, NULL, 'SNACK'::"RewardCategory", 'SINGLE'::"RewardKind", true,  false, true),
  ('Chicken Katsu Black Pepper', 'Makanan — Chicken Katsu Black Pepper (pilihan Paket 1000 Poin)',1000, NULL, 'FOOD'::"RewardCategory",  'SINGLE'::"RewardKind", true,  false, true),
  ('Chicken Katsu Matah',        'Makanan — Chicken Katsu Matah (pilihan Paket 1000 Poin)',       1000, NULL, 'FOOD'::"RewardCategory",  'SINGLE'::"RewardKind", true,  false, true),
  ('Nasi Goreng Nuri',           'Makanan — Nasi Goreng Nuri (pilihan Paket 1000 Poin)',          1000, NULL, 'FOOD'::"RewardCategory",  'SINGLE'::"RewardKind", true,  false, true),
  ('Paket 1000 Poin',            'Pilih tepat 1 Minuman + 1 Snack + 1 Makanan',                   1000, NULL, NULL,                      'BUNDLE'::"RewardKind", false, true,  true);

-- Upsert 17 reward aktif pada brand kopi-nuri-indonesia
UPDATE "Reward" r
SET
  "description"       = o."description",
  "pointsCost"        = o."pointsCost",
  "stock"             = o."stock",
  "category"          = o."category",
  "kind"              = o."kind",
  "isBundleOption"    = o."isBundleOption",
  "isRedeemableAlone" = o."isRedeemableAlone",
  "isActive"          = o."isActive"
FROM _official_rewards o
JOIN "Brand" b ON b."slug" = 'kopi-nuri-indonesia'
WHERE r."brandId" = b."id"
  AND r."name" = o."name";

INSERT INTO "Reward" (
  "id", "brandId", "name", "description", "pointsCost", "stock", "category", "kind", "isBundleOption", "isRedeemableAlone", "isActive", "createdAt"
)
SELECT
  gen_random_uuid()::text, b."id", o."name", o."description", o."pointsCost", o."stock", o."category", o."kind", o."isBundleOption", o."isRedeemableAlone", o."isActive", CURRENT_TIMESTAMP
FROM _official_rewards o
JOIN "Brand" b ON b."slug" = 'kopi-nuri-indonesia'
WHERE NOT EXISTS (
  SELECT 1 FROM "Reward" r WHERE r."brandId" = b."id" AND r."name" = o."name"
);

-- 3. Upsert Merchandise Kopi Nuri (MERCH, 1000 poin, stok 0, nonaktif)
UPDATE "Reward" r
SET
  "description"       = 'Merchandise eksklusif Kopi Nuri',
  "pointsCost"        = 1000,
  "stock"             = 0,
  "category"          = 'MERCH'::"RewardCategory",
  "kind"              = 'MERCH'::"RewardKind",
  "isBundleOption"    = false,
  "isRedeemableAlone" = true,
  "isActive"          = false
FROM "Brand" b
WHERE b."slug" = 'kopi-nuri-indonesia'
  AND r."brandId" = b."id"
  AND r."name" = 'Merchandise Kopi Nuri';

INSERT INTO "Reward" (
  "id", "brandId", "name", "description", "pointsCost", "stock", "category", "kind", "isBundleOption", "isRedeemableAlone", "isActive", "createdAt"
)
SELECT
  gen_random_uuid()::text, b."id", 'Merchandise Kopi Nuri', 'Merchandise eksklusif Kopi Nuri', 1000, 0, 'MERCH'::"RewardCategory", 'MERCH'::"RewardKind", false, true, false, CURRENT_TIMESTAMP
FROM "Brand" b
WHERE b."slug" = 'kopi-nuri-indonesia'
  AND NOT EXISTS (
    SELECT 1 FROM "Reward" r WHERE r."brandId" = b."id" AND r."name" = 'Merchandise Kopi Nuri'
  );

-- 4. Nonaktifkan reward lain milik Kopi Nuri Indonesia yang tidak ada di daftar resmi
UPDATE "Reward" r
SET "isActive" = false
FROM "Brand" b
WHERE b."slug" = 'kopi-nuri-indonesia'
  AND r."brandId" = b."id"
  AND r."name" NOT IN (SELECT "name" FROM _official_rewards)
  AND r."name" <> 'Merchandise Kopi Nuri';

COMMIT;

-- 5. Query verifikasi hasil akhir
SELECT
  b."name" AS "brandName",
  r."name",
  r."kind",
  r."category",
  r."pointsCost",
  r."isBundleOption",
  r."isRedeemableAlone",
  r."stock",
  r."isActive"
FROM "Reward" r
JOIN "Brand" b ON b."id" = r."brandId"
ORDER BY b."name" ASC, r."isActive" DESC, r."kind" ASC, r."pointsCost" ASC, r."name" ASC;
