import { getAdminDashboardData } from "@/app/actions/dashboard";
import { DashboardClient } from "@/components/admin/dashboard-client";

export const dynamic = "force-dynamic";

export default async function AdminDashboard({
  searchParams,
}: {
  searchParams: Promise<{ brandId?: string; branchId?: string }>;
}) {
  const sp = await searchParams;
  const data = await getAdminDashboardData({
    brandId: sp.brandId,
    branchId: sp.branchId,
  });
  return <DashboardClient data={data} />;
}
