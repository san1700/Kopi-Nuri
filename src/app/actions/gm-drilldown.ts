"use server";

import { requireManager } from "@/lib/auth-guard";
import { getOutletCountsForStaff, getOutletSummaryAndTop10ForStaff } from "@/lib/gm-drilldown";

export async function getOutletSummaryAndTop10(branchId?: string) {
  const user = await requireManager();
  return getOutletSummaryAndTop10ForStaff(user, branchId);
}

export async function getOutletCounts() {
  return getOutletCountsForStaff(await requireManager());
}
