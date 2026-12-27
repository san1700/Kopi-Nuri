import { getVerifiedStaffSession } from "@/lib/auth-guard";
import { redirect } from "next/navigation";
import { AuditClient } from "@/components/admin/audit-client";

export const dynamic = "force-dynamic";

export default async function AdminAuditPage() {
  const staff = await getVerifiedStaffSession();
  if (!staff || staff.role !== "GM") {
    redirect("/admin");
  }
  return <AuditClient />;
}
