export default function KasirLoading() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="h-8 w-48 bg-[var(--line)] rounded-lg" />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[var(--card)] rounded-[20px] p-6 border border-[var(--line)] h-64" />
        <div className="bg-[var(--card)] rounded-[20px] p-6 border border-[var(--line)] h-64" />
      </div>
    </div>
  );
}

