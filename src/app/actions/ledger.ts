"use server";

import { requireStaff } from "@/lib/auth-guard";
import {
  queryLedgerList,
  type GetLedgerParams,
} from "@/lib/gm-drilldown";

export type { GetLedgerParams };

export async function getLedgerList(params: GetLedgerParams) {
  const user = await requireStaff();
  return queryLedgerList(user, params);
}
