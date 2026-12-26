import { getVerifiedStaffSession } from "@/lib/auth-guard";
import { redirect } from "next/navigation";
import { getWhatsappData } from "@/app/actions/whatsapp";
import { ScopeChooser } from "@/components/admin/gm-scope";
import { WhatsappClient } from "@/components/admin/whatsapp-client";
import { PageHeader } from "@/components/ui/kopi-ui";

export const dynamic = "force-dynamic";

export default async function AdminWhatsappPage({
  searchParams,
}: {
  searchParams: Promise<{ brandId?: string }>;
}) {
  const staff = await getVerifiedStaffSession();
  if (!staff || staff.role !== "GM") {
    redirect("/admin");
  }

  const { brandId } = await searchParams;
  const data = brandId ? await getWhatsappData(brandId) : null;
  if (!data) {
    return (
      <div>
        <PageHeader title="WhatsApp" />
        <ScopeChooser need="brand" reason="Tiap Brand punya nomor pengirim sendiri." />
      </div>
    );
  }

  const rawEmbedUrl = process.env.WA_MANAGER_EMBED_URL?.trim() || "";
  return (
    <WhatsappClient
      key={data.brand.id}
      data={data}
      managerUrl={/^https?:\/\//i.test(rawEmbedUrl) ? rawEmbedUrl : null}
    />
  );
}
