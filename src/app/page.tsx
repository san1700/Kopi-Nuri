import { requireVerifiedStaffPageSession } from "@/lib/auth-guard";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function Home() {
  const staff = await requireVerifiedStaffPageSession();
  if (staff.role === "GM" || staff.role === "SM") {
    redirect("/admin");
  }
  redirect("/kasir");
}
