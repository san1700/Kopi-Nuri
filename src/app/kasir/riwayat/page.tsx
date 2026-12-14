import { LedgerHistoryView } from "@/components/ledger-history-view";

export default function KasirRiwayatPage() {
  return (
    <LedgerHistoryView
      title="Riwayat poin kasir"
      subtitle="Mutasi poin & transaksi kasir"
      allowCancel
    />
  );
}
