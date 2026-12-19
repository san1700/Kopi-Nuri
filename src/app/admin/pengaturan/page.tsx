import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { getSettingsAndCashiers } from "@/app/actions/pengaturan";
import { PengaturanClient } from "@/components/admin/pengaturan-client";

export const dynamic = "force-dynamic";

export default async function AdminPengaturanPage({
  searchParams,
}: {
  searchParams: Promise<{ brandId?: string }>;
}) {
  const session = await auth();
  if (!session?.user || session.user.role !== "GM") {
    redirect("/admin");
  }

  const sp = await searchParams;
  const data = await getSettingsAndCashiers(sp.brandId);
  const currentGm = data.users.find((u) => u.id === session.user.id);
  const currentUsername = currentGm?.username ?? session.user.name ?? "gm";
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
