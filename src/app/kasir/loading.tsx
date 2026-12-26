import { ListSkeleton } from "@/components/ui/skeleton";

const card = "rounded-[20px] border border-[var(--line)] bg-[var(--card)] p-5";

export default function KasirLoading() {
  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(280px,1fr)]">
      <div className={card}>
        <ListSkeleton rows={2} />
      </div>
      <div className={card}>
        <ListSkeleton />
      </div>
    </div>
  );
}
