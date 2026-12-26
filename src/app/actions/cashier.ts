"use server";

import { requireOutletOperator } from "@/lib/auth-guard";
import {
  queryCashierRules,
  queryRecentServed,
  queryWaitingVouchers,
  searchMembersByName,
} from "@/lib/cashier";

export async function searchCashierMembers(query: string) {
  return searchMembersByName(await requireOutletOperator(), String(query));
}

export async function getRecentServed() {
  return queryRecentServed(await requireOutletOperator());
}

export async function getWaitingVouchers() {
  return queryWaitingVouchers(await requireOutletOperator());
}

export async function getCashierRules() {
  return queryCashierRules(await requireOutletOperator());
}
