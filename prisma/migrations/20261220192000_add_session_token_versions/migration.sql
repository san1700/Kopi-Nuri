-- Additive non-destructive columns for server-side JWT session revocation
ALTER TABLE "User" ADD COLUMN "sessionVersion" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Member" ADD COLUMN "tokenVersion" INTEGER NOT NULL DEFAULT 1;
