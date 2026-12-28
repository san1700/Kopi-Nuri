"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { History, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { getMemberLedger } from "@/app/actions/member-portal";
import {
  Chips,
  LedgerRow,
  LoadFailed,
  MemberPage,
  memberCard,
  type LedgerType,
} from "@/components/member/parts";
import { useCached } from "@/components/member/use-cached";
import { EmptyState, StatusPill } from "@/components/ui/kopi-ui";
import { btnSecondary } from "@/components/ui/overlay";
import { ListSkeleton } from "@/components/ui/skeleton";

type Filter = "ALL" | LedgerType;

interface LedgerEntry {
  id: string;
  type: LedgerType;
  points: number;
  note: string | null;
  createdAt: string | Date;
  redemption?: {
    status: string;
    reward: { name: string };
    items: Array<{ reward: { name: string } }>;
  } | null;
}

const FILTERS: ReadonlyArray<{ value: Filter; label: string }> = [
  { value: "ALL", label: "Semua" },
  { value: "EARN", label: "Belanja" },
  { value: "BONUS", label: "Bonus" },
  { value: "REDEEM", label: "Tukar" },
  { value: "ADJUST", label: "Koreksi" },
];

export default function RiwayatPage() {
  const [filter, setFilter] = useState<Filter>("ALL");
  const [latest, setLatest] = useCached<LedgerEntry[] | null>("riwayat", null);
  const [entries, setEntries] = useState(latest);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const request = useRef(0);

  const load = useCallback(async (type: Filter, nextPage: number) => {
    const id = ++request.current;
    const result = await getMemberLedger({
      page: nextPage,
      pageSize: 20,
      type: type === "ALL" ? undefined : type,
    }).catch(() => null);
    // Filter sudah diganti sebelum jawaban ini datang
    if (id !== request.current) return;
    setLoadingMore(false);
    const data = result?.data;
    if (!data) {
      if (nextPage === 1) setFailed(true);
      else toast.error("Riwayat berikutnya belum bisa dimuat. Coba lagi.");
      return;
    }
    setFailed(false);
    setEntries((prev) => (nextPage === 1 ? data.entries : [...(prev ?? []), ...data.entries]));
    if (type === "ALL" && nextPage === 1) setLatest(data.entries);
    setPage(nextPage);
    setHasMore(data.hasMore);
  }, [setLatest]);

  useEffect(() => {
    const id = setTimeout(() => load("ALL", 1));
    return () => clearTimeout(id);
  }, [load]);

  function reload(next: Filter) {
    setFilter(next);
    setEntries(null);
    setFailed(false);
    load(next, 1);
  }

  return (
    <MemberPage
      title="Riwayat poin"
      bar={<Chips label="Jenis riwayat" options={FILTERS} value={filter} onChange={reload} />}
    >
      <div className={failed || entries?.length === 0 ? "my-auto" : memberCard}>
        {failed ? (
          <LoadFailed onRetry={() => reload(filter)} />
        ) : !entries ? (
          <ListSkeleton rows={8} />
        ) : entries.length === 0 ? (
          <EmptyState
            icon={<History size={24} />}
            title="Belum ada riwayat"
            description="Poin masuk dan keluar akan tercatat di sini."
          />
        ) : (
          <ul className="content-enter divide-y divide-[var(--line)]">
            {entries.map((item) => {
              const { redemption } = item;
              const redeem = item.type === "REDEEM" ? redemption : null;
              return (
                <LedgerRow
                  key={item.id}
                  type={item.type}
                  points={item.points}
                  title={redeem ? `Tukar ${redeem.reward.name}` : undefined}
                  createdAt={item.createdAt}
                  badge={
                    redeem?.status === "UNUSED" ? (
                      <StatusPill variant="success">Voucher aktif</StatusPill>
                    ) : redeem?.status === "CANCELLED" ? (
                      <StatusPill variant="danger">Dibatalkan</StatusPill>
                    ) : null
                  }
                  note={
                    redemption?.items.length
                      ? `Isi paket: ${redemption.items.map((it) => it.reward.name).join(", ")}`
                      : redeem
                        ? null
                        : item.note
                  }
                />
              );
            })}
          </ul>
        )}
      </div>
      {entries && hasMore && (
        <button
          type="button"
          disabled={loadingMore}
          onClick={() => {
            setLoadingMore(true);
            load(filter, page + 1);
          }}
          className={`${btnSecondary} mt-3 w-full`}
        >
          {loadingMore && <Loader2 size={16} className="animate-spin" />}
          Muat lebih banyak
        </button>
      )}
    </MemberPage>
  );
}
