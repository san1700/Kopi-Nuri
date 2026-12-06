import { Prisma, PrismaClient } from "@prisma/client";
import prisma from "@/lib/prisma";

export interface RecordAuditParams {
  brandId?: string | null;
  branchId?: string | null;
  actorId: string;
  action: string;
  targetType: string;
  targetId: string;
  reason?: string | null;
  metadata?: Prisma.InputJsonValue;
}

/**
 * Catat aktivitas penting ke tabel AuditLog (dapat dilihat GM)
 */
export async function recordAuditLog(
  params: RecordAuditParams,
  tx: PrismaClient | Prisma.TransactionClient = prisma
) {
  return tx.auditLog.create({
    data: {
      brandId: params.brandId ?? null,
      branchId: params.branchId ?? null,
      actorId: params.actorId,
      action: params.action,
      targetType: params.targetType,
      targetId: params.targetId,
      reason: params.reason ?? null,
      metadata: params.metadata ?? undefined,
    },
  });
}
