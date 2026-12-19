"use server";

import { requireManager } from "@/lib/auth-guard";
import {
  fetchAdminDashboardData,
  type AdminDashboardFilters,
} from "@/lib/dashboard-service";

export async function getAdminDashboardData(
  filters?: Omit<AdminDashboardFilters, "now">
) {
  const user = await requireManager();
  return fetchAdminDashboardData(user, filters);
}
