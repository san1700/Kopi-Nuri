"use client";

import type { ReactNode } from "react";
import { Award, CalendarCheck2, UserPlus } from "lucide-react";
import { notchCardClass, notchHeaderClass } from "@/components/ui/data-tools";
import { InfoTip } from "@/components/ui/info-tip";
import type { OutletMonthlyRanking, OutletRankingTier } from "@/lib/outlet-ranking";
import { computeStackedScoreSegments, partitionOutletRankings } from "@/lib/outlet-ranking-summary";

const TIER_STYLES: Record<
  OutletRankingTier,
  { badge: string; dot: string; bar: string; ring: string }
> = {
  Putih: {
    badge: "bg-[#F3F5F1] text-[#12261A] border-[#788A7E]",
    dot: "bg-[#4F6155]",
    bar: "bg-[#4F6155]",
    ring: "border-[#788A7E]",
  },
  Silver: {
    badge: "bg-[#E8EBE6] text-[#1F2E24] border-[#6E7D73]",
    dot: "bg-[#47564C]",
    bar: "bg-[#47564C]",
    ring: "border-[#6E7D73]/75",
  },
  Gold: {
    badge: "bg-[#F6F3D4] text-[#5C5208] border-[#8E8A22]",
    dot: "bg-[#626311]",
    bar: "bg-[#626311]",
    ring: "border-[#8E8A22]/60",
  },
};

export function OutletTierBadge({
  tier,
  size = "sm",
}: {
  tier: OutletRankingTier;
  size?: "sm" | "lg";
}) {
  const style = TIER_STYLES[tier];
  const sizeClass =
    size === "lg"
      ? "px-3.5 py-1.5 text-[13px] font-bold gap-2"
      : "px-2.5 py-[3px] text-[12px] font-semibold gap-1.5";

  return (
    <span
      className={`inline-flex items-center rounded-full border whitespace-nowrap ${sizeClass} ${style.badge}`}
    >
      <span
        aria-hidden="true"
        className={`w-2 h-2 rounded-full shrink-0 ${style.dot}`}
      />
      <span>{tier}</span>
    </span>
  );
}

/**
 * Kartu Peringkat Outlet bulanan untuk Dashboard SM.
 */
export function SmOutletRankingCard({
  ranking,
  showName = false,
}: {
  ranking: OutletMonthlyRanking;
  /** Tulis nama outletnya, saat dashboard menampilkan lebih dari satu outlet. */
  showName?: boolean;
}) {
  const { totalScore } = ranking;
  const nextTierHint =
    totalScore >= 150
      ? "Skor penuh. Gold tercapai bulan ini."
      : totalScore >= 100
        ? `Butuh ${150 - totalScore} poin lagi untuk mencapai Gold.`
        : `Butuh ${100 - totalScore} poin lagi untuk mencapai Silver.`;

  return (
    <section
      id="peringkat-outlet"
      aria-label="Peringkat Outlet Bulanan"
      className={`${notchCardClass} notch-card-folder notch-card-tier flex h-full scroll-mt-24 flex-col justify-between gap-4`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-[15.5px] font-bold tracking-[-0.015em]">Peringkat Outlet</h2>
            <InfoTip label="Peringkat Outlet">
              Putih 0–99, Silver 100–149, Gold 150. Skor dihitung ulang setiap awal bulan.
            </InfoTip>
          </div>
          <p className="mt-0.5 text-[12.5px] text-[var(--mut)] lg:max-xl:max-w-[130px]">
            {showName && `${ranking.branchName} · `}
            {ranking.monthLabel}
          </p>
        </div>
        <div className="notch-side flex shrink-0 items-center">
          <OutletTierBadge tier={ranking.tier} size="lg" />
        </div>
      </div>

      <div className="text-center">
        <ScoreArc item={ranking} />
        <p className="mt-2 text-[13px] font-semibold">{nextTierHint}</p>
      </div>

      <dl className="grid grid-cols-2 gap-2.5">
        <div className="min-w-0 rounded-[14px] bg-[var(--mint)] p-3">
          <dt className="flex items-center gap-1.5 text-[12.5px] text-[var(--ink)]">
            <CalendarCheck2 size={15} className="shrink-0 text-[var(--brand)]" aria-hidden="true" />
            <span className="truncate" title="Hari Hijau Kunjungan Ulang">
              Hari Hijau
            </span>
            <InfoTip label="Hari Hijau">
              Hari dengan minimal {ranking.repeatDailyMemberTarget} member yang datang kembali.
              Setiap hari hijau bernilai 2,5 poin, paling banyak 75.
            </InfoTip>
          </dt>
          <dd className="mt-1.5 text-[18px] font-bold leading-tight tabular-nums">
            {ranking.greenDaysCount} hari
            <span className="block text-[12.5px] font-normal text-[var(--ink)]/80">
              {ranking.repeatScore} dari 75 poin
            </span>
          </dd>
        </div>
        <div className="min-w-0 rounded-[14px] bg-[var(--sand)] p-3">
          <dt className="flex items-center gap-1.5 text-[12.5px] text-[var(--ink)]">
            <UserPlus size={15} className="shrink-0 text-[var(--warn)]" aria-hidden="true" />
            <span className="truncate" title="Member Baru Bulan Ini">
              Member baru
            </span>
            <InfoTip label="Member baru">
              Member yang terdaftar bulan ini. Setiap member baru bernilai 1,5 poin, paling banyak
              75. Skor penuh di {ranking.newMembersTarget} member.
            </InfoTip>
          </dt>
          <dd className="mt-1.5 text-[18px] font-bold leading-tight tabular-nums">
            {ranking.newMembersCount} orang
            <span className="block text-[12.5px] font-normal text-[var(--ink)]/80">
              {ranking.newMemberScore} dari 75 poin
            </span>
          </dd>
        </div>
      </dl>
    </section>
  );
}

const ARC_COLUMNS = 30;
const ARC_ROWS = [
  { radius: 104, dot: 3.9 },
  { radius: 93, dot: 2.9 },
  { radius: 84, dot: 2 },
];

/** Busur titik 0–150: hijau dari Hari Hijau, kuning dari member baru. Satu kolom bernilai 5 skor. */
function ScoreArc({ item }: { item: OutletMonthlyRanking }) {
  const perColumn = item.maxTotalScore / ARC_COLUMNS;
  const point = (score: number, radius: number) => {
    const angle = (score / item.maxTotalScore) * Math.PI;
    return {
      x: (125 - Math.cos(angle) * radius).toFixed(1),
      y: (114 - Math.sin(angle) * radius).toFixed(1),
    };
  };
  const silver = point(100, 113);
  return (
    <div className="relative mx-auto max-w-[270px]">
      <svg
        viewBox="0 0 250 120"
        role="img"
        aria-label={`Total skor ${item.branchName}: ${item.totalScore} dari ${item.maxTotalScore} (Hari hijau ${item.repeatScore}, Member baru ${item.newMemberScore})`}
        className="block w-full"
      >
        {Array.from({ length: ARC_COLUMNS }, (_, i) => {
          const start = i * perColumn;
          const color =
            start < item.repeatScore
              ? "var(--brand)"
              : start < item.totalScore
                ? "var(--warn)"
                : "var(--line)";
          return (
            <g key={i} fill={color}>
              {ARC_ROWS.map(({ radius, dot }) => {
                const { x, y } = point(start + perColumn / 2, radius);
                return <circle key={radius} cx={x} cy={y} r={dot} />;
              })}
            </g>
          );
        })}
        <text x={silver.x} y={silver.y} dx={3} dy={2} fontSize={10.5} fill="var(--mut)">
          Silver
        </text>
      </svg>
      <p aria-hidden="true" className="absolute inset-x-0 bottom-0">
        <strong className="block text-[38px] font-bold leading-none tracking-[-0.03em] tabular-nums">
          {item.totalScore}
        </strong>
        <span className="text-[12.5px] text-[var(--mut)]">dari {item.maxTotalScore} skor</span>
      </p>
    </div>
  );
}

export function StackedOutletScoreBar({ item }: { item: OutletMonthlyRanking }) {
  const segments = computeStackedScoreSegments({
    repeatScore: item.repeatScore,
    newMemberScore: item.newMemberScore,
    maxTotalScore: item.maxTotalScore,
  });

  return (
    <div
      role="progressbar"
      aria-valuenow={item.totalScore}
      aria-valuemin={0}
      aria-valuemax={item.maxTotalScore}
      aria-label={`Total skor ${item.branchName}: ${item.totalScore} dari ${item.maxTotalScore} (Hari hijau ${item.repeatScore}, Member baru ${item.newMemberScore})`}
      title={`Hari Hijau: ${item.repeatScore}/75 · Member Baru: ${item.newMemberScore}/75 · Silver 100 · Gold 150`}
      className="relative h-2.5 w-full rounded-full bg-[var(--in)] border border-[var(--line)] overflow-hidden flex"
    >
      {segments.repeatPct > 0 && (
        <div
          className="h-full bg-[var(--brand)] transition-all duration-300 shrink-0"
          style={{ width: `${segments.repeatPct}%` }}
        />
      )}
      {segments.newMemberPct > 0 && (
        <div
          className="h-full bg-[var(--warn)] transition-all duration-300 shrink-0"
          style={{ width: `${segments.newMemberPct}%` }}
        />
      )}
      {/* Penanda ambang batas Silver (100/150) & Gold (150/150) */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-0 bottom-0 w-[1.5px] bg-[var(--ink)]/45"
        style={{ left: `${segments.silverMarkerPct}%` }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-0 bottom-0 w-[2px] bg-[var(--warn)]/60"
        style={{ left: `calc(${segments.goldMarkerPct}% - 2px)` }}
      />
    </div>
  );
}

/** Peringkat semua outlet aktif untuk GM. Klik outlet membuka dashboard-nya. */
export function GmOutletRankingCard({
  ranked,
  more,
  onOpen,
}: {
  /** Outlet aktif, skor tertinggi dulu. */
  ranked: OutletMonthlyRanking[];
  /** Tombol di lekuk kartu yang membuka daftar lengkap. */
  more: ReactNode;
  onOpen: (brandId: string, branchId: string) => void;
}) {
  const { activeTierCounts } = partitionOutletRankings(ranked);

  const list = (
    <ul className="divide-y divide-[var(--line)]">
      {ranked.slice(0, 3).map((item) => (
        <li key={item.branchId}>
          <button
            type="button"
            onClick={() => onOpen(item.brandId, item.branchId)}
            className="-mx-2 w-[calc(100%+16px)] space-y-1.5 rounded-[12px] px-2 py-2.5 text-left cursor-pointer hover:bg-[var(--in)]"
          >
            <span className="flex items-center gap-2.5">
              <b className="min-w-0 flex-1 truncate text-[13.5px] font-semibold">
                {item.branchName}
              </b>
              <span className="shrink-0 text-[12.5px] text-[var(--mut)] tabular-nums">
                <b className="text-[13.5px] text-[var(--ink)]">{item.totalScore}</b> dari{" "}
                {item.maxTotalScore}
              </span>
              <OutletTierBadge tier={item.tier} />
            </span>
            <StackedOutletScoreBar item={item} />
            <span className="block text-[12.5px] text-[var(--mut)] tabular-nums">
              {item.greenDaysCount} Hari Hijau · {item.newMembersCount} member baru
            </span>
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    <section
      aria-label="Peringkat Outlet"
      className={`${notchCardClass} h-full`}
    >
      {more}
      <div className={`mb-1.5 ${notchHeaderClass}`}>
        <div className="flex items-center gap-2">
          <Award size={17} className="shrink-0 text-[var(--brand)]" aria-hidden="true" />
          <h2 className="text-[15.5px] font-bold tracking-[-0.015em]">Peringkat Outlet</h2>
          <InfoTip label="Peringkat Outlet">
            Putih 0–99, Silver 100–149, Gold 150. Skor dari Hari Hijau (hijau) dan member baru
            (kuning), dihitung ulang setiap awal bulan. Tidak mengikuti periode.
          </InfoTip>
        </div>
        <p className="mt-0.5 text-[12.5px] text-[var(--mut)] tabular-nums">
          {[
            ranked[0]?.monthLabel,
            ...(["Gold", "Silver", "Putih"] as const).map(
              (tier) => `${tier} ${activeTierCounts[tier]}`
            ),
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
      {ranked.length === 0 ? (
        <p className="py-6 text-center text-[13px] text-[var(--mut)]">Belum ada outlet aktif.</p>
      ) : (
        list
      )}
    </section>
  );
}
