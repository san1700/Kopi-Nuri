import { auth } from "@/lib/auth";
import { LedgerHistoryView } from "@/components/ledger-history-view";

export const dynamic = "force-dynamic";

export default async function AdminRiwayatPage() {
  const session = await auth();
  const role = session?.user?.role;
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
