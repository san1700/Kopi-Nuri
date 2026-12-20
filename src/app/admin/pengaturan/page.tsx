import { getVerifiedStaffSession } from "@/lib/auth-guard";
import { redirect } from "next/navigation";
import { getSettingsAndCashiers } from "@/app/actions/pengaturan";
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

  const sp = await searchParams;
  const data = await getSettingsAndCashiers(sp.brandId);
  const currentGm = data.users.find((u) => u.id === staff.id);
  const currentUsername = currentGm?.username ?? staff.name ?? "gm";
  const rawEmbedUrl = process.env.WA_MANAGER_EMBED_URL?.trim() || "";
  const waManagerEmbedUrl = /^https?:\/\//i.test(rawEmbedUrl) ? rawEmbedUrl : null;

  return (
    <PengaturanClient
      brands={data.brands}
      outlets={data.outlets}
      selectedBrandId={data.selectedBrandId}
      initialSettings={data.settings}
      initialUsers={data.users}
      currentUsername={currentUsername}
      waManagerEmbedUrl={waManagerEmbedUrl}
    />
  );
}
