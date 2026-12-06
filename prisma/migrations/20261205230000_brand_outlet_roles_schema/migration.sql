-- Migrasi A: Tambah enum baru (GM, SM), tabel Brand, BranchRewardStock, AuditLog,
-- kolom nullable brandId/branchId, serta seed 5 Brand + 16 Outlet.

-- 1. AlterEnum (nilai baru baru bisa dipakai di transaksi migrasi terpisah: Migrasi B)
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'GM';
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'SM';
ALTER TYPE "MemberSource" ADD VALUE IF NOT EXISTS 'SM';

-- 2. CreateTable Brand
CREATE TABLE "Brand" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "logoUrl" TEXT,
    "primaryColor" TEXT NOT NULL DEFAULT '#1F5C2E',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "waProvider" TEXT NOT NULL DEFAULT 'gateway',
    "waBaseUrl" TEXT,
    "waDeviceId" TEXT,
    "waTemplateComeback" TEXT,
    "waDryRun" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Brand_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Brand_slug_key" ON "Brand"("slug");

-- 3. AlterTable Branch (Outlet) & tabel lain dengan kolom nullable sementara
ALTER TABLE "Branch"
ADD COLUMN "brandId" TEXT,
ADD COLUMN "slug" TEXT,
ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "User"
ADD COLUMN "brandId" TEXT,
ALTER COLUMN "branchId" DROP NOT NULL;

ALTER TABLE "Member"
ADD COLUMN "brandId" TEXT,
ADD COLUMN "branchId" TEXT;

ALTER TABLE "Transaction"
ADD COLUMN "brandId" TEXT;

ALTER TABLE "PointLedger"
ADD COLUMN "brandId" TEXT,
ADD COLUMN "branchId" TEXT;

ALTER TABLE "Reward"
ADD COLUMN "brandId" TEXT;

ALTER TABLE "Redemption"
ADD COLUMN "brandId" TEXT,
ADD COLUMN "branchId" TEXT;

ALTER TABLE "Setting"
ADD COLUMN "id" TEXT,
ADD COLUMN "brandId" TEXT;

ALTER TABLE "WaMessageLog"
ADD COLUMN "brandId" TEXT;

ALTER TABLE "OtpCode"
ADD COLUMN "brandId" TEXT;

-- 4. CreateTable BranchRewardStock & AuditLog
CREATE TABLE "BranchRewardStock" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "rewardId" TEXT NOT NULL,
    "stock" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BranchRewardStock_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BranchRewardStock_branchId_rewardId_key" ON "BranchRewardStock"("branchId", "rewardId");
CREATE INDEX "BranchRewardStock_rewardId_idx" ON "BranchRewardStock"("rewardId");

CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "brandId" TEXT,
    "branchId" TEXT,
    "actorId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "reason" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AuditLog_brandId_branchId_createdAt_idx" ON "AuditLog"("brandId", "branchId", "createdAt");
CREATE INDEX "AuditLog_actorId_createdAt_idx" ON "AuditLog"("actorId", "createdAt");

-- 5. Seed 5 Brand Bento Group
INSERT INTO "Brand" (
    "id", "slug", "name", "logoUrl", "primaryColor", "isActive",
    "waProvider", "waBaseUrl", "waTemplateComeback", "waDryRun", "updatedAt"
) VALUES
    ('brand-kopi-nuri',       'kopi-nuri-indonesia', 'Kopi Nuri Indonesia', '/logo.png', '#1F5C2E', true,  'gateway', 'https://eatoreh.alifauzan.my.id/api', 'comeback_template', true, CURRENT_TIMESTAMP),
    ('brand-bento-kopi',      'bento-kopi-indonesia','Bento Kopi Indonesia', NULL,       '#334155', false, 'gateway', NULL,                                  'comeback_template', true, CURRENT_TIMESTAMP),
    ('brand-bento-kopi-plus', 'bento-kopi-plus',     'Bento Kopi Plus',      NULL,       '#334155', false, 'gateway', NULL,                                  'comeback_template', true, CURRENT_TIMESTAMP),
    ('brand-koat-kopi',       'koat-kopi',           'Koat Kopi',            NULL,       '#334155', false, 'gateway', NULL,                                  'comeback_template', true, CURRENT_TIMESTAMP),
    ('brand-koat-coffee',     'koat-coffee',         'Koat Coffee',          NULL,       '#334155', false, 'gateway', NULL,                                  'comeback_template', true, CURRENT_TIMESTAMP)
ON CONFLICT ("slug") DO NOTHING;

-- 6. Petakan cabang lama ("Kopi Nuri Pusat" / baris Branch pertama) menjadi outlet pilot "Kopi Nuri Concat"
UPDATE "Branch"
SET
    "name"     = 'Kopi Nuri Concat',
    "slug"     = 'kopi-nuri-concat',
    "brandId"  = 'brand-kopi-nuri',
    "isActive" = true
WHERE "id" = (SELECT "id" FROM "Branch" ORDER BY "createdAt" ASC LIMIT 1);

CREATE UNIQUE INDEX "Branch_slug_key" ON "Branch"("slug");

-- 7. Seed 16 Outlet (Kopi Nuri Concat aktif sebagai pilot; 15 outlet lainnya isActive = false)
INSERT INTO "Branch" ("id", "brandId", "slug", "name", "isActive") VALUES
    ('branch-pusat',                  'brand-kopi-nuri',       'kopi-nuri-concat',               'Kopi Nuri Concat',               true),
    ('branch-kopi-nuri-seturan',      'brand-kopi-nuri',       'kopi-nuri-seturan',              'Kopi Nuri Seturan',              false),
    ('branch-kopi-nuri-isi',          'brand-kopi-nuri',       'kopi-nuri-isi',                  'Kopi Nuri Isi',                  false),
    ('branch-kopi-nuri-sukoharjo',    'brand-kopi-nuri',       'kopi-nuri-sukoharjo',            'Kopi Nuri Sukoharjo',            false),
    ('branch-kopi-nuri-ums',          'brand-kopi-nuri',       'kopi-nuri-ums',                  'Kopi Nuri UMS',                  false),
    ('branch-kopi-nuri-semarang',     'brand-kopi-nuri',       'kopi-nuri-semarang',             'Kopi Nuri Semarang',             false),
    ('branch-kopi-nuri-malang',       'brand-kopi-nuri',       'kopi-nuri-malang',               'Kopi Nuri Malang',               false),
    ('branch-bento-kopi-nologaten',   'brand-bento-kopi',      'bento-kopi-nologaten',           'Bento Kopi Nologaten',           false),
    ('branch-bento-kopi-jakal',       'brand-bento-kopi',      'bento-kopi-jakal',               'Bento Kopi Jakal',               false),
    ('branch-bento-kopi-sorowajan',   'brand-bento-kopi',      'bento-kopi-sorowajan',           'Bento Kopi Sorowajan',           false),
    ('branch-bento-kopi-umy',         'brand-bento-kopi',      'bento-kopi-umy',                 'Bento Kopi UMY',                 false),
    ('branch-bento-kopi-godean',      'brand-bento-kopi',      'bento-kopi-godean',              'Bento Kopi Godean',              false),
    ('branch-bento-kopi-bantul',      'brand-bento-kopi',      'bento-kopi-bantul',              'Bento Kopi Bantul',              false),
    ('branch-bento-plus-klojen',      'brand-bento-kopi-plus', 'bento-kopi-plus-klojen-malang',  'Bento Kopi Plus Klojen Malang',  false),
    ('branch-koat-kopi-uin-malang',   'brand-koat-kopi',       'koat-kopi-uin-malang',           'Koat Kopi UIN Malang',           false),
    ('branch-koat-coffee-sawojajar',  'brand-koat-coffee',     'koat-coffee-sawojajar',          'Koat Coffee Sawojajar',          false)
ON CONFLICT ("slug") DO NOTHING;
