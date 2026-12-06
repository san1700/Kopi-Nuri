import { auth } from "@/lib/auth";
import { LedgerHistoryView } from "@/components/ledger-history-view";

export const dynamic = "force-dynamic";

export default async function AdminRiwayatPage() {
  const session = await auth();
  const isSM = session?.user?.role === "SM";

  return (
    <LedgerHistoryView
      title="Riwayat Poin & Mutasi Ledger"
      subtitle={
        isSM
          ? "Monitoring mutasi poin outlet Anda serta koreksi atau pembatalan penukaran."
          : "Monitoring semua mutasi poin member lintas outlet (mode lihat saja)."
      }
      allowAdjust={isSM}
    />
  );
}
