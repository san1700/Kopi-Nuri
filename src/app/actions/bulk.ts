"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireGM, requireManager, requireSM } from "@/lib/auth-guard";
import {
  setCashiersActive,
  setMembersActive,
  setMerchStocks,
  setRewardsActive,
  setStaffActive,
  type StockChange,
} from "@/lib/bulk";

const id = z.string().min(1).max(64);
const toggleSchema = z.object({ ids: z.array(id).min(1).max(100), isActive: z.boolean() });
const count = z.number().int().min(0).max(1_000_000);
const stockSchema = z
  .array(z.object({ rewardId: id, stock: count, expectedStock: count }))
  .min(1)
  .max(100);

export async function setMembersActiveAction(ids: string[], isActive: boolean) {
  const actor = await requireSM();
  const input = toggleSchema.parse({ ids, isActive });
  const result = await setMembersActive(actor, input.ids, input.isActive);
  revalidatePath("/admin/member");
  return result;
}

/** SM: kasir outletnya sendiri. GM: SM dan kasir di semua outlet. */
export async function setStaffActiveAction(ids: string[], isActive: boolean) {
  const actor = await requireManager();
  const input = toggleSchema.parse({ ids, isActive });
  const setActive = actor.role === "GM" ? setStaffActive : setCashiersActive;
  const result = await setActive(actor, input.ids, input.isActive);
  revalidatePath("/admin/staf");
  revalidatePath("/admin/pengaturan");
  return result;
}

export async function setRewardsActiveAction(ids: string[], isActive: boolean) {
  const actor = await requireGM();
  const input = toggleSchema.parse({ ids, isActive });
  const result = await setRewardsActive(actor, input.ids, input.isActive);
  revalidatePath("/admin/reward");
  revalidatePath("/admin/stok-merch");
  revalidatePath("/kasir/tukar");
  revalidatePath("/member/reward");
  return result;
}

export async function saveMerchStocksAction(changes: StockChange[]) {
  const actor = await requireSM();
  const result = await setMerchStocks(actor, stockSchema.parse(changes));
  revalidatePath("/admin/stok-merch");
  revalidatePath("/kasir/tukar");
  revalidatePath("/member/reward");
  return result;
}
