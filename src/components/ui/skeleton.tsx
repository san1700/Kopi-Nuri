import type { ReactNode } from "react";

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

function Bar({ className }: { className: string }) {
  return <div className={`rounded-md bg-[var(--line)] ${className}`} />;
}

function Pulse({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div role="status" className={`animate-pulse motion-reduce:animate-none ${className}`}>
      <span className="sr-only">Memuat data</span>
      {children}
    </div>
  );
}

/** Kerangka tabel; di HP (< 640px) berubah menjadi kerangka kartu seperti daftar aslinya. */
export function TableSkeleton({ columns = 5, rows = 8 }: { columns?: number; rows?: number }) {
  return (
    <Pulse>
      <div className="hidden sm:block">
        <div className="flex gap-4 rounded-[10px] bg-[var(--bg)] px-3.5 py-3">
          {range(columns).map((c) => (
            <div key={c} className="flex-1">
              <Bar className="h-2.5 w-16 max-w-full" />
            </div>
          ))}
        </div>
        <div className="divide-y divide-[var(--line)]">
          {range(rows).map((r) => (
            <div key={r} className="flex h-[60px] items-center gap-4 px-3.5">
              {range(columns).map((c) => (
                <div key={c} className="flex-1 space-y-2">
                  <Bar className={`h-3 ${(r + c) % 3 === 0 ? "w-4/5" : (r + c) % 3 === 1 ? "w-3/5" : "w-2/3"}`} />
                  {c === 1 && <Bar className="h-2 w-2/5" />}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
      <div className="space-y-3 sm:hidden">
        {range(Math.min(rows, 5)).map((r) => (
          <div key={r} className="space-y-3.5 rounded-[16px] border border-[var(--line)] p-3.5">
            <div className="flex justify-between">
              <Bar className="h-3.5 w-2/5" />
              <Bar className="h-3.5 w-12" />
            </div>
            <Bar className="h-2.5 w-1/4" />
            <Bar className="h-3 w-3/4" />
          </div>
        ))}
      </div>
    </Pulse>
  );
}

/** Kerangka daftar: ikon, dua baris teks, dan nilai di kanan. */
export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <Pulse className="mt-2 divide-y divide-[var(--line)]">
      {range(rows).map((r) => (
        <div key={r} className="flex min-h-[56px] items-center gap-3 py-2.5">
          <Bar className="size-9 shrink-0 rounded-[10px]" />
          <div className="flex-1 space-y-2">
            <Bar className={`h-3 ${r % 2 ? "w-2/5" : "w-1/2"}`} />
            <Bar className="h-2.5 w-1/3" />
          </div>
          <Bar className="h-3 w-12" />
        </div>
      ))}
    </Pulse>
  );
}

/** Kerangka kisi kartu. */
export function CardGridSkeleton({ cards = 6 }: { cards?: number }) {
  return (
    <Pulse className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {range(cards).map((c) => (
        <div
          key={c}
          className="space-y-4 rounded-[20px] border border-[var(--line)] bg-[var(--card)] p-5"
        >
          <div className="flex items-center gap-3">
            <Bar className="size-11 shrink-0 rounded-[12px]" />
            <div className="flex-1 space-y-2">
              <Bar className="h-3.5 w-3/5" />
              <Bar className="h-2.5 w-2/5" />
            </div>
          </div>
          <Bar className="h-7 w-1/2" />
          <Bar className="h-2.5 w-4/5" />
        </div>
      ))}
    </Pulse>
  );
}
