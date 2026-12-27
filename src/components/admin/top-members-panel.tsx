"use client";

import { useState } from "react";
import { Trophy } from "lucide-react";
import { getOutletSummaryAndTop10 } from "@/app/actions/gm-drilldown";
import { InfoTip } from "@/components/ui/info-tip";
import { EmptyState, LevelMemberBadge } from "@/components/ui/kopi-ui";
import { Overlay, btnSecondary } from "@/components/ui/overlay";
import { ListSkeleton } from "@/components/ui/skeleton";
import { useServerData } from "@/components/ui/use-server-data";

/** Ringkasan member dan Top 10 satu outlet. */
export function TopMembersPanel({
  branchId,
  onPick,
}: {
  branchId: string;
  onPick: (code: string) => void;
}) {
  const { data, loading } = useServerData(
    getOutletSummaryAndTop10,
    branchId,
    "Gagal memuat Top 10 Member"
  );
  if (loading) return <ListSkeleton rows={8} />;
  if (!data) return null;
  return (
    <div className="animate-in fade-in duration-200 motion-reduce:animate-none">
      <dl className="grid grid-cols-3 gap-2 sm:gap-3">
        {(
          [
            ["Total member", data.totalMembers],
            ["Member aktif", data.activeMembers],
            ["Mutasi poin", data.totalLedgerCount],
          ] as const
        ).map(([label, value], i) => (
          <div
            key={label}
            className={`rounded-[14px] p-3 ${i === 0 ? "bg-[var(--mint)]" : "bg-[var(--bg)]"}`}
          >
            <dt className="text-[12.5px] leading-tight text-[var(--mut)]">{label}</dt>
            <dd className="mt-1.5 text-[22px] font-bold leading-tight tracking-[-0.015em] tabular-nums">
              {value.toLocaleString("id-ID")}
            </dd>
          </div>
        ))}
      </dl>
      <h3 className="mt-4 flex items-center gap-1.5 text-[14px] font-bold">
        Top 10 Member
        <InfoTip label="Top 10 Member">
          Member aktif {data.branch.name} dengan Perolehan Poin terbanyak. Menukar poin tidak
          menurunkan urutan.
        </InfoTip>
      </h3>
      {data.top10Members.length === 0 ? (
        <EmptyState icon={<Trophy size={22} />} title="Belum ada member aktif di outlet ini" />
      ) : (
        <ol className="mt-1.5 space-y-0.5">
          {data.top10Members.map((m) => (
            <li key={m.id}>
              <button
                type="button"
                onClick={() => onPick(m.code)}
                className="flex w-full items-center gap-3 rounded-[12px] px-2 py-2 text-left cursor-pointer hover:bg-[var(--bg)]"
              >
                <span
                  className={`grid size-8 shrink-0 place-items-center rounded-[10px] text-[13px] font-bold tabular-nums ${
                    m.rank === 1 ? "bg-[#FDE68A] text-[#713F12]" : "bg-[var(--in)]"
                  }`}
                >
                  {m.rank}
                </span>
                <span className="min-w-0 flex-1">
                  <b className="block truncate text-[14px] leading-snug">{m.name}</b>
                  <span className="block text-[12.5px] tabular-nums text-[var(--mut)]">
                    {m.totalEarned.toLocaleString("id-ID")} poin · saldo{" "}
                    {m.balance.toLocaleString("id-ID")}
                  </span>
                </span>
                <LevelMemberBadge level={m.level} />
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** Tombol yang membuka Top 10 Member sebagai slide over. */
export function TopMembersButton({
  branchId,
  onPick,
  className = "",
}: {
  branchId: string;
  onPick: (code: string) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={`${btnSecondary} ${className}`}
      >
        <Trophy size={16} />
        Top 10
      </button>
      <Overlay side open={open} onClose={() => setOpen(false)} title="Member outlet ini">
        <TopMembersPanel
          branchId={branchId}
          onPick={(code) => {
            setOpen(false);
            onPick(code);
          }}
        />
      </Overlay>
    </>
  );
}
