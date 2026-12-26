import { getAdminDashboardData } from "@/app/actions/dashboard";
import { DashboardClient } from "@/components/admin/dashboard-client";
import { SmDashboard } from "@/components/admin/sm-dashboard";

export const dynamic = "force-dynamic";

export default async function AdminDashboard({
  searchParams,
}: {
  searchParams: Promise<{
    brandId?: string;
    branchId?: string;
    period?: string;
    from?: string;
    to?: string;
  }>;
}) {
  const sp = await searchParams;
  const data = await getAdminDashboardData({
    brandId: sp.brandId,
    branchId: sp.branchId,
    period: sp.period,
    from: sp.from,
    to: sp.to,
  });
  const Dashboard = data.role === "SM" ? SmDashboard : DashboardClient;
  return (
    <Dashboard
      key={`${data.period.period}:${data.period.fromStr}:${data.period.toStr}`}
      data={data}
    />
  );
}
