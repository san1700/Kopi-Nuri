"use server";

import { requireManager } from "@/lib/auth-guard";
import {
  fetchAdminDashboardData,
  fetchTopMemberPage,
  fetchWaitingVoucherPage,
  type AdminDashboardFilters,
  type DashboardDetailParams,
} from "@/lib/dashboard-service";

export async function getAdminDashboardData(
  filters?: Omit<AdminDashboardFilters, "now">
) {
  const user = await requireManager();
  return fetchAdminDashboardData(user, filters);
}

export async function getTopMemberPage(params: DashboardDetailParams) {
  return fetchTopMemberPage(await requireManager(), params);
}

export async function getWaitingVoucherPage(params: DashboardDetailParams) {
  return fetchWaitingVoucherPage(await requireManager(), params);
}
