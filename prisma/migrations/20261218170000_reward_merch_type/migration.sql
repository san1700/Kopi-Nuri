-- CreateEnum
CREATE TYPE "MerchType" AS ENUM ('KAOS', 'TOPI', 'TUMBLER');

-- AlterTable
ALTER TABLE "Reward" ADD COLUMN "merchType" "MerchType";
