import { auth } from "@/lib/auth";
import { LedgerHistoryView } from "@/components/ledger-history-view";

export const dynamic = "force-dynamic";

export default async function AdminRiwayatPage() {
  const session = await auth();
  const isSM = session?.user?.role === "SM";

  return (
    <LedgerHistoryView
      title="Riwayat poin"
      subtitle={
        isSM
          ? "Mutasi, koreksi poin & batal penukaran"
          : "Mutasi poin lintas outlet (lihat saja)"
      }
      allowAdjust={isSM}
    />
  );
}
