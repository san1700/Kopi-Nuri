"use server";

import { requireGM, requireManager } from "@/lib/auth-guard";
import {
  getGmBrandCardsForStaff,
  getGmOutletCardsByBrandForStaff,
  getOutletSummaryAndTop10ForStaff,
} from "@/lib/gm-drilldown";

export async function getGmBrandCards() {
  const user = await requireGM();
  return getGmBrandCardsForStaff(user);
}

export async function getGmOutletCardsByBrand(brandId: string) {
  const user = await requireGM();
  return getGmOutletCardsByBrandForStaff(user, brandId);
}

export async function getOutletSummaryAndTop10(branchId?: string) {
  const user = await requireManager();
  return getOutletSummaryAndTop10ForStaff(user, branchId);
}
