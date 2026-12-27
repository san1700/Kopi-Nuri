import { getVerifiedStaffSession } from "@/lib/auth-guard";
import { redirect } from "next/navigation";
import { getPengaturanData } from "@/app/actions/pengaturan";
import { PengaturanClient } from "@/components/admin/pengaturan-client";

export const dynamic = "force-dynamic";

export default async function AdminPengaturanPage({
  searchParams,
}: {
  searchParams: Promise<{ brandId?: string }>;
}) {
  const staff = await getVerifiedStaffSession();
  if (!staff || staff.role !== "GM") {
    redirect("/admin");
  }
  const { brandId } = await searchParams;
  return <PengaturanClient {...await getPengaturanData(brandId)} />;
}
