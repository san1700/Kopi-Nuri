-- CreateEnum
CREATE TYPE "ChatSessionStatus" AS ENUM ('OPEN', 'ESCALATED');

-- CreateEnum
CREATE TYPE "ChatMessageSender" AS ENUM ('MEMBER', 'AI', 'SYSTEM');

-- AlterTable
ALTER TABLE "Branch" ADD COLUMN     "smPhone" TEXT;

-- CreateTable
CREATE TABLE "MemberChatSession" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "status" "ChatSessionStatus" NOT NULL DEFAULT 'OPEN',
    "escalatedAt" TIMESTAMP(3),
    "escalationReason" TEXT,
    "escalatedToPhone" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberChatSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberChatMessage" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "sender" "ChatMessageSender" NOT NULL,
    "content" TEXT NOT NULL,
    "needsEscalation" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MemberChatMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MemberChatSession_memberId_updatedAt_idx" ON "MemberChatSession"("memberId", "updatedAt");

-- CreateIndex
CREATE INDEX "MemberChatSession_brandId_branchId_createdAt_idx" ON "MemberChatSession"("brandId", "branchId", "createdAt");

-- CreateIndex
CREATE INDEX "MemberChatMessage_sessionId_createdAt_idx" ON "MemberChatMessage"("sessionId", "createdAt");

-- AddForeignKey
ALTER TABLE "MemberChatSession" ADD CONSTRAINT "MemberChatSession_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberChatSession" ADD CONSTRAINT "MemberChatSession_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberChatSession" ADD CONSTRAINT "MemberChatSession_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberChatMessage" ADD CONSTRAINT "MemberChatMessage_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "MemberChatSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
