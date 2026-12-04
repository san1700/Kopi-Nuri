-- =============================================================================
-- Kopi Nuri: Skrip SQL Lengkap Data Reward & Pengaturan Penukaran (Staging)
-- =============================================================================
-- Catatan:
-- 1. Idempoten: aman dijalankan berkali-kali, tidak membuat duplikat (dicocokkan via "name").
-- 2. Aman: tidak pernah melakukan DELETE pada tabel "Reward" maupun "Redemption".
-- 3. Kolom "id" pada "Reward" diisi dengan gen_random_uuid()::text karena tidak
--    memiliki DEFAULT di level PostgreSQL.
-- 4. Representasi item khusus pilihan paket di skema:
--    - 7 item khusus pilihan "Paket 1000 Poin" (Mendoan, French Fries, Pisang Goreng Ori,
--      Dimsum, Chicken Katsu Black Pepper, Chicken Katsu Matah, Nasi Goreng Nuri)
--      memiliki kind = 'SINGLE', isBundleOption = true, isRedeemableAlone = false, isActive = true.
--    - Server (executeRedeemReward) menolak penukaran SINGLE untuk item dengan
--      isRedeemableAlone = false, dan UI kasir/member menyembunyikannya dari daftar
--      tukar satuan sementara tetap menampilkannya sebagai opsi slot paket.
--    - Item yang boleh ditukar satuan sekaligus menjadi opsi paket (Mineral Water,
--      Coffee Hazelnut, Coffee Caramel, Matcha, Tahu Cabe Garam) memiliki
--      isBundleOption = true dan isRedeemableAlone = true.
-- =============================================================================

BEGIN;

-- 1. Setting batas penukaran harian per member (0 = tanpa batas)
INSERT INTO "Setting" ("key", "value")
VALUES ('redeem_daily_limit', '0')
ON CONFLICT ("key") DO UPDATE SET "value" = '0';

-- 2. Daftar 17 reward aktif + 1 Merchandise placeholder resmi (sumber kebenaran sama dengan prisma/seed.ts)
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
  -- 100 poin SINGLE DRINK (3 aktif)
  ('Coffee Milk',                'Minuman reguler — Coffee Milk',                                 100,  NULL, 'DRINK'::"RewardCategory", 'SINGLE'::"RewardKind", false, true,  true),
  ('Mineral Water',              'Minuman reguler — Mineral Water',                               100,  NULL, 'DRINK'::"RewardCategory", 'SINGLE'::"RewardKind", true,  true,  true),
  ('Tea Original',               'Minuman reguler — Tea Original',                                100,  NULL, 'DRINK'::"RewardCategory", 'SINGLE'::"RewardKind", false, true,  true),

  -- 500 poin SINGLE (6 aktif; sebagian sekaligus opsi paket)
  ('Coffee Hazelnut',            'Minuman reguler — Coffee Hazelnut',                             500,  NULL, 'DRINK'::"RewardCategory", 'SINGLE'::"RewardKind", true,  true,  true),
  ('Coffee Caramel',             'Minuman reguler — Coffee Caramel',                              500,  NULL, 'DRINK'::"RewardCategory", 'SINGLE'::"RewardKind", true,  true,  true),
  ('Matcha',                     'Minuman reguler — Matcha',                                      500,  NULL, 'DRINK'::"RewardCategory", 'SINGLE'::"RewardKind", true,  true,  true),
  ('Mie Goreng',                 'Makanan — Mie Goreng',                                          500,  NULL, 'FOOD'::"RewardCategory",  'SINGLE'::"RewardKind", false, true,  true),
  ('Mie Rebus',                  'Makanan — Mie Rebus',                                           500,  NULL, 'FOOD'::"RewardCategory",  'SINGLE'::"RewardKind", false, true,  true),
  ('Tahu Cabe Garam',            'Snack — Tahu Cabe Garam',                                       500,  NULL, 'SNACK'::"RewardCategory", 'SINGLE'::"RewardKind", true,  true,  true),

  -- 7 item khusus pilihan paket (isBundleOption = true, isRedeemableAlone = false)
  ('Mendoan',                    'Snack — Mendoan (pilihan Paket 1000 Poin)',                     1000, NULL, 'SNACK'::"RewardCategory", 'SINGLE'::"RewardKind", true,  false, true),
  ('French Fries',               'Snack — French Fries (pilihan Paket 1000 Poin)',                1000, NULL, 'SNACK'::"RewardCategory", 'SINGLE'::"RewardKind", true,  false, true),
  ('Pisang Goreng Ori',          'Snack — Pisang Goreng Ori (pilihan Paket 1000 Poin)',           1000, NULL, 'SNACK'::"RewardCategory", 'SINGLE'::"RewardKind", true,  false, true),
  ('Dimsum',                     'Snack — Dimsum (pilihan Paket 1000 Poin)',                      1000, NULL, 'SNACK'::"RewardCategory", 'SINGLE'::"RewardKind", true,  false, true),
  ('Chicken Katsu Black Pepper', 'Makanan — Chicken Katsu Black Pepper (pilihan Paket 1000 Poin)',1000, NULL, 'FOOD'::"RewardCategory",  'SINGLE'::"RewardKind", true,  false, true),
  ('Chicken Katsu Matah',        'Makanan — Chicken Katsu Matah (pilihan Paket 1000 Poin)',       1000, NULL, 'FOOD'::"RewardCategory",  'SINGLE'::"RewardKind", true,  false, true),
  ('Nasi Goreng Nuri',           'Makanan — Nasi Goreng Nuri (pilihan Paket 1000 Poin)',          1000, NULL, 'FOOD'::"RewardCategory",  'SINGLE'::"RewardKind", true,  false, true),

  -- BUNDLE (1 aktif)
  ('Paket 1000 Poin',            'Pilih tepat 1 Minuman + 1 Snack + 1 Makanan',                   1000, NULL, NULL,                      'BUNDLE'::"RewardKind", false, true,  true);

-- Upsert 17 reward aktif berdasarkan "name"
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
WHERE r."name" = o."name";

INSERT INTO "Reward" (
  "id", "name", "description", "pointsCost", "stock", "category", "kind", "isBundleOption", "isRedeemableAlone", "isActive", "createdAt"
)
SELECT
  gen_random_uuid()::text, o."name", o."description", o."pointsCost", o."stock", o."category", o."kind", o."isBundleOption", o."isRedeemableAlone", o."isActive", CURRENT_TIMESTAMP
FROM _official_rewards o
WHERE NOT EXISTS (
  SELECT 1 FROM "Reward" r WHERE r."name" = o."name"
);

-- 3. Upsert Merchandise Kopi Nuri (MERCH, 1000 poin, stok 0, nonaktif)
UPDATE "Reward"
SET
  "description"       = 'Merchandise eksklusif Kopi Nuri',
  "pointsCost"        = 1000,
  "stock"             = 0,
  "category"          = 'MERCH'::"RewardCategory",
  "kind"              = 'MERCH'::"RewardKind",
  "isBundleOption"    = false,
  "isRedeemableAlone" = true,
  "isActive"          = false
WHERE "name" = 'Merchandise Kopi Nuri';

INSERT INTO "Reward" (
  "id", "name", "description", "pointsCost", "stock", "category", "kind", "isBundleOption", "isRedeemableAlone", "isActive", "createdAt"
)
SELECT
  gen_random_uuid()::text, 'Merchandise Kopi Nuri', 'Merchandise eksklusif Kopi Nuri', 1000, 0, 'MERCH'::"RewardCategory", 'MERCH'::"RewardKind", false, true, false, CURRENT_TIMESTAMP
WHERE NOT EXISTS (
  SELECT 1 FROM "Reward" r WHERE r."name" = 'Merchandise Kopi Nuri'
);

-- 4. Nonaktifkan semua reward lain yang tidak ada di daftar resmi (tanpa DELETE)
UPDATE "Reward"
SET "isActive" = false
WHERE "name" NOT IN (SELECT "name" FROM _official_rewards)
  AND "name" <> 'Merchandise Kopi Nuri';

COMMIT;

-- 5. Query verifikasi hasil akhir
SELECT
  "name",
  "kind",
  "category",
  "pointsCost",
  "isBundleOption",
  "isRedeemableAlone",
  "stock",
  "isActive"
FROM "Reward"
ORDER BY "isActive" DESC, "kind" ASC, "pointsCost" ASC, "name" ASC;
