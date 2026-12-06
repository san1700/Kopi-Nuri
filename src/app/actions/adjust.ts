"use server";

import { revalidatePath } from "next/cache";
import { requireSM } from "@/lib/auth-guard";
import { executeAdjustPoints } from "@/lib/adjust";

export interface AdjustPointsInput {
  memberId: string;
  points: number;
  reason: string;
}

/**
 * Koreksi poin oleh SM (terbatas pada outlet sendiri; GM dan Kasir ditolak)
 * - Alasan (reason) WAJIB diisi dan dicatat di AuditLog
 */
export async function adjustMemberPoints(input: AdjustPointsInput) {
  const user = await requireSM();

  const result = await executeAdjustPoints({
    memberId: input.memberId,
    points: input.points,
    reason: input.reason,
    actorId: user.id,
    actorBranchId: user.branchId,
  });

  revalidatePath("/admin/riwayat");
  revalidatePath("/admin/member");
  revalidatePath("/admin/audit");
  revalidatePath("/admin");
  revalidatePath("/kasir/tukar");

  return {
    success: true,
    entry: result.entry,
    newBalance: result.newBalance,
  };
}
