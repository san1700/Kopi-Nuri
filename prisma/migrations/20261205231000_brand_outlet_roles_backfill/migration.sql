-- Migrasi B: Migrasikan role ADMIN -> SM, isi brandId/branchId pada seluruh data lama,
-- terapkan NOT NULL, constraint unik per brand, serta Foreign Key.

-- 1. Ubah role User ADMIN -> SM & isi brandId User dari outletnya
UPDATE "User"
SET "role" = 'SM'::"Role"
WHERE "role"::text = 'ADMIN';

UPDATE "User" u
SET "brandId" = b."brandId"
FROM "Branch" b
WHERE u."branchId" = b."id"
  AND u."brandId" IS NULL;

-- 2. Ubah Member.source ADMIN -> SM
UPDATE "Member"
SET "source" = 'SM'::"MemberSource"
WHERE "source"::text = 'ADMIN';

-- 3. Backfill brandId pada Branch jika ada cabang tambahan di luar seed Migrasi A
UPDATE "Branch"
SET
  "brandId" = COALESCE("brandId", (SELECT "id" FROM "Brand" WHERE "slug" = 'kopi-nuri-indonesia' LIMIT 1)),
  "slug"    = COALESCE("slug", LOWER(REGEXP_REPLACE("name", '[^a-zA-Z0-9]+', '-', 'g')) || '-' || LEFT("id", 6))
WHERE "brandId" IS NULL OR "slug" IS NULL;

-- 4. Backfill Member ke Brand Kopi Nuri Indonesia & Outlet Kopi Nuri Concat
UPDATE "Member"
SET
  "brandId"  = COALESCE("brandId", (SELECT "id" FROM "Brand" WHERE "slug" = 'kopi-nuri-indonesia' LIMIT 1)),
  "branchId" = COALESCE("branchId", (SELECT "id" FROM "Branch" WHERE "slug" = 'kopi-nuri-concat' LIMIT 1))
WHERE "brandId" IS NULL OR "branchId" IS NULL;

-- 5. Backfill Transaction ke Brand dari Branch-nya (fallback Kopi Nuri Indonesia)
UPDATE "Transaction" t
SET "brandId" = COALESCE(b."brandId", (SELECT "id" FROM "Brand" WHERE "slug" = 'kopi-nuri-indonesia' LIMIT 1))
FROM "Branch" b
WHERE t."branchId" = b."id"
  AND t."brandId" IS NULL;

UPDATE "Transaction"
SET "brandId" = (SELECT "id" FROM "Brand" WHERE "slug" = 'kopi-nuri-indonesia' LIMIT 1)
WHERE "brandId" IS NULL;

-- 6. Backfill PointLedger dari Transaction (jika EARN), lalu fallback Member
UPDATE "PointLedger" pl
SET
  "brandId"  = t."brandId",
  "branchId" = t."branchId"
FROM "Transaction" t
WHERE pl."transactionId" = t."id"
  AND (pl."brandId" IS NULL OR pl."branchId" IS NULL);

UPDATE "PointLedger" pl
SET
  "brandId"  = COALESCE(pl."brandId", m."brandId"),
  "branchId" = COALESCE(pl."branchId", m."branchId")
FROM "Member" m
WHERE pl."memberId" = m."id"
  AND (pl."brandId" IS NULL OR pl."branchId" IS NULL);

-- 7. Backfill Reward ke Brand Kopi Nuri Indonesia
UPDATE "Reward"
SET "brandId" = (SELECT "id" FROM "Brand" WHERE "slug" = 'kopi-nuri-indonesia' LIMIT 1)
WHERE "brandId" IS NULL;

-- 8. Backfill Redemption (ambil branchId dari kasir penukar jika ada, fallback outlet Member)
UPDATE "Redemption" r
SET
  "brandId"  = COALESCE(r."brandId", m."brandId"),
  "branchId" = COALESCE(
    r."branchId",
    (SELECT u."branchId" FROM "User" u WHERE u."id" = r."usedById"),
    m."branchId"
  )
FROM "Member" m
WHERE r."memberId" = m."id"
  AND (r."brandId" IS NULL OR r."branchId" IS NULL);

-- 9. Backfill Setting (id + brandId Kopi Nuri Indonesia), lalu pastikan semua brand punya setting default
UPDATE "Setting"
SET
  "id"      = COALESCE("id", gen_random_uuid()::text),
  "brandId" = COALESCE("brandId", (SELECT "id" FROM "Brand" WHERE "slug" = 'kopi-nuri-indonesia' LIMIT 1))
WHERE "id" IS NULL OR "brandId" IS NULL;

-- 10. Backfill WaMessageLog & OtpCode
UPDATE "WaMessageLog" w
SET "brandId" = m."brandId"
FROM "Member" m
WHERE w."memberId" = m."id"
  AND w."brandId" IS NULL;

UPDATE "OtpCode"
SET "brandId" = (SELECT "id" FROM "Brand" WHERE "slug" = 'kopi-nuri-indonesia' LIMIT 1)
WHERE "brandId" IS NULL;

-- 11. Terapkan NOT NULL & ganti constraint unik global -> per Brand
ALTER TABLE "Branch"
ALTER COLUMN "brandId" SET NOT NULL,
ALTER COLUMN "slug" SET NOT NULL;

ALTER TABLE "Member"
ALTER COLUMN "brandId" SET NOT NULL,
ALTER COLUMN "branchId" SET NOT NULL;

ALTER TABLE "Transaction" ALTER COLUMN "brandId" SET NOT NULL;

ALTER TABLE "PointLedger"
ALTER COLUMN "brandId" SET NOT NULL,
ALTER COLUMN "branchId" SET NOT NULL;

ALTER TABLE "Reward" ALTER COLUMN "brandId" SET NOT NULL;

ALTER TABLE "Redemption"
ALTER COLUMN "brandId" SET NOT NULL,
ALTER COLUMN "branchId" SET NOT NULL;

ALTER TABLE "Setting"
ALTER COLUMN "id" SET NOT NULL,
ALTER COLUMN "brandId" SET NOT NULL;

ALTER TABLE "WaMessageLog" ALTER COLUMN "brandId" SET NOT NULL;

-- Drop constraint/index unik lama pada Member & Setting
DROP INDEX IF EXISTS "Member_phone_key";
DROP INDEX IF EXISTS "Member_code_key";
ALTER TABLE "Setting" DROP CONSTRAINT IF EXISTS "Setting_pkey";
ALTER TABLE "Setting" ADD CONSTRAINT "Setting_pkey" PRIMARY KEY ("id");

-- Index & Unique baru per Brand / Outlet
CREATE UNIQUE INDEX "Member_brandId_phone_key" ON "Member"("brandId", "phone");
CREATE UNIQUE INDEX "Member_brandId_code_key" ON "Member"("brandId", "code");
CREATE INDEX "Member_brandId_branchId_idx" ON "Member"("brandId", "branchId");

CREATE UNIQUE INDEX "Setting_brandId_key_key" ON "Setting"("brandId", "key");
CREATE INDEX "Setting_brandId_idx" ON "Setting"("brandId");

CREATE INDEX "Branch_brandId_isActive_idx" ON "Branch"("brandId", "isActive");
CREATE INDEX "User_brandId_branchId_role_idx" ON "User"("brandId", "branchId", "role");
CREATE INDEX "Transaction_brandId_branchId_createdAt_idx" ON "Transaction"("brandId", "branchId", "createdAt");
CREATE INDEX "PointLedger_brandId_branchId_createdAt_idx" ON "PointLedger"("brandId", "branchId", "createdAt");
CREATE INDEX "Reward_brandId_isActive_idx" ON "Reward"("brandId", "isActive");
CREATE INDEX "Redemption_brandId_branchId_createdAt_idx" ON "Redemption"("brandId", "branchId", "createdAt");
CREATE INDEX "WaMessageLog_brandId_createdAt_idx" ON "WaMessageLog"("brandId", "createdAt");
CREATE INDEX "OtpCode_brandId_phone_createdAt_idx" ON "OtpCode"("brandId", "phone", "createdAt");

-- 12. Foreign Keys
ALTER TABLE "Branch" ADD CONSTRAINT "Branch_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "User" ADD CONSTRAINT "User_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Member" ADD CONSTRAINT "Member_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Member" ADD CONSTRAINT "Member_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PointLedger" ADD CONSTRAINT "PointLedger_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PointLedger" ADD CONSTRAINT "PointLedger_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Reward" ADD CONSTRAINT "Reward_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BranchRewardStock" ADD CONSTRAINT "BranchRewardStock_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BranchRewardStock" ADD CONSTRAINT "BranchRewardStock_rewardId_fkey" FOREIGN KEY ("rewardId") REFERENCES "Reward"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Redemption" ADD CONSTRAINT "Redemption_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Redemption" ADD CONSTRAINT "Redemption_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Setting" ADD CONSTRAINT "Setting_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WaMessageLog" ADD CONSTRAINT "WaMessageLog_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "OtpCode" ADD CONSTRAINT "OtpCode_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 13. Pastikan 5 brand punya baseline Setting (mengikuti setting Kopi Nuri, tanpa menimpa yang sudah ada)
INSERT INTO "Setting" ("id", "brandId", "key", "value")
SELECT gen_random_uuid()::text, b."id", d."key", d."value"
FROM "Brand" b
CROSS JOIN (
  VALUES
    ('earn_rupiah_unit',     '10000'),
    ('earn_points_per_unit', '5'),
    ('signup_bonus',         '10'),
    ('redeem_min_points',    '100'),
    ('redeem_daily_limit',   '0'),
    ('level_silver_min',     '0'),
    ('level_gold_min',       '500'),
    ('level_platinum_min',   '1500'),
    ('wa_inactive_days',     '3'),
    ('wa_cooldown_days',     '7'),
    ('wa_enable_comeback',   'true'),
    ('wa_enable_welcome',    'false'),
    ('wa_enable_transaction','false'),
    ('wa_enable_redemption', 'false')
) AS d("key", "value")
ON CONFLICT ("brandId", "key") DO NOTHING;
