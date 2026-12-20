import { getVerifiedStaffSession } from "@/lib/auth-guard";
import { redirect } from "next/navigation";
import { getWhatsappDashboardData } from "@/app/actions/whatsapp";
import { WhatsappClient } from "@/components/admin/whatsapp-client";

export const dynamic = "force-dynamic";

export default async function AdminWhatsappPage({
  searchParams,
}: {
  searchParams: Promise<{ brandId?: string; status?: string; page?: string }>;
}) {
  const staff = await getVerifiedStaffSession();
  if (!staff || staff.role !== "GM") {
    redirect("/admin");
  }

  const sp = await searchParams;
  const status = sp.status || "ALL";
  const page = Number(sp.page || "1") || 1;

  const data = await getWhatsappDashboardData({
    brandId: sp.brandId,
    status: status === "ALL" ? undefined : status,
    page,
  });

  return <WhatsappClient data={data} currentStatus={status} />;
}
