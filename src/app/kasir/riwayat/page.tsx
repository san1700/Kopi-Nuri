import { LedgerHistoryView } from "@/components/ledger-history-view";

export default function KasirRiwayatPage() {
  return (
    <LedgerHistoryView
      title="Riwayat poin"
      subtitle="Mutasi poin & transaksi outlet ini"
      allowCancel
    />
  );
}
