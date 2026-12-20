import { requireVerifiedStaffPageSession } from "@/lib/auth-guard";
import { redirect } from "next/navigation";
import { LedgerHistoryView } from "@/components/ledger-history-view";

export const dynamic = "force-dynamic";

export default async function AdminRiwayatPage() {
  const staff = await requireVerifiedStaffPageSession();
  if (staff.role !== "GM" && staff.role !== "SM") {
    redirect("/kasir");
  }
  const role = staff.role;
  const isSM = role === "SM";

  return (
    <LedgerHistoryView
      title="Riwayat poin"
      subtitle={
        isSM
          ? "Mutasi, koreksi poin & batal penukaran"
          : "Mutasi poin lintas outlet (lihat saja)"
      }
      allowAdjust={isSM}
      initialRole={role}
    />
  );
}
