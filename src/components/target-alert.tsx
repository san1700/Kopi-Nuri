"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AlertTriangle, CheckCircle2, CircleAlert } from "lucide-react";
import { getTodayTarget } from "@/app/actions/laporan";
import { Overlay, btnPrimary, btnSecondary } from "@/components/ui/overlay";
import type { RepeatVisitAlertStatus } from "@/lib/outlet-metrics";

type Target = Awaited<ReturnType<typeof getTodayTarget>>;

const THEME: Record<
  RepeatVisitAlertStatus,
  { icon: typeof AlertTriangle; pill: string; soft: string; bar: string; title: string }
> = {
  RED: {
    icon: AlertTriangle,
    pill: "bg-[var(--danger)] text-white",
    soft: "bg-[var(--badbg)] text-[var(--bad)]",
    bar: "bg-[var(--bad)]",
    title: "Masih di bawah target",
  },
  YELLOW: {
    icon: CircleAlert,
    pill: "bg-[var(--warnbg)] text-[var(--warn)] ring-1 ring-[var(--warn)]/40",
    soft: "bg-[var(--warnbg)] text-[var(--warn)]",
    bar: "bg-[var(--warn)]",
    title: "Hampir mencapai target",
  },
  GREEN: {
    icon: CheckCircle2,
    pill: "bg-[var(--btn)] text-white",
    soft: "bg-[var(--mint)] text-[var(--brand)]",
    bar: "bg-[var(--brand)]",
    title: "Target hari ini tercapai",
  },
};

const dayName = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("id-ID", {
    weekday: "short",
    timeZone: "UTC",
  });

/**
 * Gulir ke kartu Peringkat Outlet setelah Dashboard tampil.
 * Tidak memakai "#peringkat-outlet": router Next menggandakan hash itu dan tidak menggulir.
 */
function scrollToRanking(triesLeft = 40) {
  setTimeout(() => {
    const card = document.getElementById("peringkat-outlet");
    if (card) card.scrollIntoView({ block: "start" });
    else if (triesLeft > 0) scrollToRanking(triesLeft - 1);
  }, 250);
}

/** Peringatan melayang target kunjungan ulang harian outlet, untuk Store Manager. */
export function TargetAlert() {
  const pathname = usePathname();
  const [target, setTarget] = useState<Target | null>(null);
  const [open, setOpen] = useState(false);

  // Dihitung ulang tiap pindah halaman dan saat dibuka, jadi angkanya ikut transaksi terbaru
  useEffect(() => {
    let active = true;
    getTodayTarget()
      .then((res) => active && setTarget(res))
      .catch(() => {}); // hanya info; halaman tetap bisa dipakai
    return () => {
      active = false;
    };
  }, [pathname, open]);

  if (!target) return null;
  const { today, week, greenDaysThisMonth } = target;
  const theme = THEME[today.status];
  const Icon = theme.icon;
  const left = Math.max(0, today.target - today.count);

  return (
    <>
      <button
        type="button"
        data-target-alert
        aria-haspopup="dialog"
        aria-label={`Target hari ini: ${today.count} dari ${today.target} member kembali. ${theme.title}`}
        onClick={() => setOpen(true)}
        className={`fixed right-3.5 bottom-[calc(72px+env(safe-area-inset-bottom))] z-[23] inline-flex min-h-[46px] items-center gap-2 rounded-full px-4 text-[13.5px] font-semibold shadow-[0_10px_28px_rgba(16,51,31,0.28)] cursor-pointer transition-transform hover:-translate-y-0.5 motion-reduce:transition-none lg:right-8 lg:bottom-7 ${theme.pill}`}
      >
        <Icon size={18} aria-hidden="true" />
        <span className="max-sm:sr-only">Target hari ini</span>
        <b className="text-[15px] tabular-nums">
          {today.count}/{today.target}
        </b>
      </button>

      <Overlay
        open={open}
        onClose={() => setOpen(false)}
        title="Target hari ini"
        description="Member lama yang kembali belanja di outlet ini."
        footer={
          <>
            <Link href="/admin/member" className={btnSecondary} onClick={() => setOpen(false)}>
              Lihat member
            </Link>
            <Link
              href="/admin"
              className={btnPrimary}
              onClick={(e) => {
                if (pathname === "/admin") e.preventDefault();
                setOpen(false);
                scrollToRanking();
              }}
            >
              Lihat Peringkat Outlet
            </Link>
          </>
        }
      >
        <div className={`rounded-[16px] p-4 ${theme.soft}`}>
          <div className="flex items-center gap-2 text-[14px] font-bold">
            <Icon size={18} aria-hidden="true" />
            {theme.title}
          </div>
          <p className="mt-2 flex items-baseline gap-1.5 tabular-nums">
            <b className="text-[34px] leading-none tracking-[-0.03em]">{today.count}</b>
            <span className="text-[14px] font-semibold">dari {today.target} member</span>
          </p>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-[var(--card)]">
            <div
              className={`h-full rounded-full ${theme.bar}`}
              style={{ width: `${Math.min(100, (today.count / today.target) * 100)}%` }}
            />
          </div>
          <p className="mt-2.5 text-[13px] text-[var(--ink)]">
            {left > 0
              ? `Kurang ${left} member lagi supaya hari ini menjadi Hari Hijau.`
              : "Hari ini sudah dihitung sebagai Hari Hijau."}
          </p>
        </div>

        <h3 className="mt-5 text-[14px] font-bold">7 hari terakhir</h3>
        <ul className="mt-2 grid grid-cols-7 gap-1.5">
          {week.map((day) => (
            <li
              key={day.date}
              aria-label={`${dayName(day.date)}: ${day.count} member kembali`}
              className={`rounded-[10px] py-2 text-center ${THEME[day.status].soft}`}
            >
              <b className="block text-[15px] leading-tight tabular-nums">{day.count}</b>
              <span className="text-[11.5px]">{dayName(day.date)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-4 flex items-center justify-between rounded-[12px] bg-[var(--bg)] px-4 py-3">
          <span>Hari Hijau bulan ini</span>
          <b className="tabular-nums">{greenDaysThisMonth} hari</b>
        </p>
      </Overlay>
    </>
  );
}
