-- Tambah kolom persetujuan syarat & privasi pada Member, void transaksi pada Transaction, dan purpose pada OtpCode

ALTER TABLE "Member"
ADD COLUMN "termsAcceptedAt" TIMESTAMP(3);

ALTER TABLE "Transaction"
ADD COLUMN "isVoided" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "voidedAt" TIMESTAMP(3),
ADD COLUMN "voidedById" TEXT,
ADD COLUMN "voidReason" TEXT;

ALTER TABLE "Transaction"
ADD CONSTRAINT "Transaction_voidedById_fkey"
FOREIGN KEY ("voidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "Transaction_brandId_branchId_isVoided_createdAt_idx"
ON "Transaction"("brandId", "branchId", "isVoided", "createdAt");

ALTER TABLE "OtpCode"
ADD COLUMN "purpose" TEXT NOT NULL DEFAULT 'REGISTER';

CREATE INDEX "OtpCode_brandId_purpose_phone_createdAt_idx"
ON "OtpCode"("brandId", "purpose", "phone", "createdAt");
