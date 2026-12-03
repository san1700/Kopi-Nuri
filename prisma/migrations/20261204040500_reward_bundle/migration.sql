-- AlterEnum
ALTER TYPE "VoucherStatus" ADD VALUE IF NOT EXISTS 'CANCELLED';

-- CreateEnum
CREATE TYPE "RewardCategory" AS ENUM ('DRINK', 'FOOD', 'SNACK', 'MERCH');

-- CreateEnum
CREATE TYPE "RewardKind" AS ENUM ('SINGLE', 'BUNDLE', 'MERCH');

-- AlterTable
ALTER TABLE "Reward"
ADD COLUMN "category" "RewardCategory",
ADD COLUMN "kind" "RewardKind" NOT NULL DEFAULT 'SINGLE',
ADD COLUMN "isBundleOption" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Redemption"
ADD COLUMN "shift" "Shift",
ADD COLUMN "cancelledAt" TIMESTAMP(3),
ADD COLUMN "cancelledById" TEXT,
ADD COLUMN "cancelReason" TEXT;

-- CreateTable
CREATE TABLE "RedemptionItem" (
    "id" TEXT NOT NULL,
    "redemptionId" TEXT NOT NULL,
    "rewardId" TEXT NOT NULL,
    "slot" "RewardCategory" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RedemptionItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Redemption_memberId_createdAt_idx" ON "Redemption"("memberId", "createdAt");

-- CreateIndex
CREATE INDEX "Redemption_createdAt_idx" ON "Redemption"("createdAt");

-- CreateIndex
CREATE INDEX "RedemptionItem_redemptionId_idx" ON "RedemptionItem"("redemptionId");

-- CreateIndex
CREATE INDEX "RedemptionItem_rewardId_idx" ON "RedemptionItem"("rewardId");

-- AddForeignKey
ALTER TABLE "Redemption" ADD CONSTRAINT "Redemption_cancelledById_fkey" FOREIGN KEY ("cancelledById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RedemptionItem" ADD CONSTRAINT "RedemptionItem_redemptionId_fkey" FOREIGN KEY ("redemptionId") REFERENCES "Redemption"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RedemptionItem" ADD CONSTRAINT "RedemptionItem_rewardId_fkey" FOREIGN KEY ("rewardId") REFERENCES "Reward"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
