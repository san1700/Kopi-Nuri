export default function AdminLoading() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="space-y-2">
        <div className="h-7 w-56 bg-[var(--line)] rounded-lg" />
        <div className="h-4 w-80 bg-[var(--card)] rounded-lg" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="bg-[var(--card)] rounded-[20px] p-5 border border-[var(--line)] space-y-3"
          >
            <div className="h-3 w-24 bg-[var(--line)] rounded" />
            <div className="h-7 w-32 bg-[var(--line)] rounded" />
            <div className="h-3 w-40 bg-[var(--in)] rounded" />
          </div>
        ))}
      </div>

      <div className="bg-[var(--card)] rounded-[20px] p-6 border border-[var(--line)] space-y-4">
        <div className="h-5 w-44 bg-[var(--line)] rounded" />
        <div className="h-52 w-full bg-[var(--in)] rounded-xl" />
      </div>
    </div>
  );
}

