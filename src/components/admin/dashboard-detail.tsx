"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowUpRight, SearchX } from "lucide-react";
import { getTopMemberPage, getWaitingVoucherPage } from "@/app/actions/dashboard";
import { getLedgerList } from "@/app/actions/ledger";
import type { DashboardData } from "@/components/admin/dashboard-client";
import { OutletTierBadge, StackedOutletScoreBar } from "@/components/admin/outlet-ranking-cards";
import {
  ActivitySemanticIcon,
  formatActivityTimeWib,
  mapActivityPresentation,
} from "@/components/admin/recent-activities-card";
import { DEFAULT_PAGE_SIZE, Pager, SearchBox, cardClass } from "@/components/ui/data-tools";
import { DataTable, EmptyState, LevelMemberBadge } from "@/components/ui/kopi-ui";
import { btnSecondary } from "@/components/ui/overlay";
import { ListSkeleton, TableSkeleton } from "@/components/ui/skeleton";
import { useDebounced, useServerData } from "@/components/ui/use-server-data";
import { formatRupiah, formatTanggal } from "@/lib/format";
import type { OutletMonthlyRanking } from "@/lib/outlet-ranking";

/* ---------- Tampilan yang sedang dibuka, disimpan di `?view=` ---------- */

const VIEWS = ["peringkat", "sm", "member", "aktivitas", "voucher"] as const;
export type DashboardView = (typeof VIEWS)[number];

/** Detail yang dibuka di dalam dashboard. Tombol Back browser kembali ke dashboard. */
export function useDashboardView() {
  const params = useSearchParams();
  const view = VIEWS.find((v) => v === params.get("view")) ?? null;
  const setView = (next: DashboardView | null) => {
    const query = new URLSearchParams(window.location.search);
    if (next) query.set("view", next);
    else query.delete("view");
    window.history.pushState(null, "", query.size ? `?${query}` : window.location.pathname);
  };
  return [view, setView] as const;
}

/* ---------- Bagian yang juga dipakai kartu dashboard ---------- */

export const num = (n: number) => n.toLocaleString("id-ID");
export const waitingText = (days: number) => (days === 0 ? "Hari ini" : `${days} hari`);

export const rowClass =
  "-mx-2 flex min-h-[48px] w-[calc(100%+16px)] items-center gap-3 rounded-[12px] px-2 py-1.5 text-left cursor-pointer hover:bg-[var(--in)]";

export function RowText({ title, note }: { title: string; note: string }) {
  return (
    <span className="min-w-0 flex-1">
      <b className="block truncate text-[13.5px] font-semibold" title={title}>
        {title}
      </b>
      <span className="block truncate text-[12.5px] text-[var(--mut)]">{note}</span>
    </span>
  );
}

export function RankNumber({ rank }: { rank: number }) {
  return (
    <span
      className={`grid size-8 shrink-0 place-items-center rounded-[10px] text-[13px] font-bold tabular-nums ${
        rank === 1 ? "bg-[#FDE68A] text-[#713F12]" : "bg-[var(--in)] text-[var(--ink)]"
      }`}
    >
      {rank}
    </span>
  );
}

export function PointsText({ points }: { points: number }) {
  return (
    <span
      className={`shrink-0 text-[13px] font-bold tabular-nums ${
        points < 0 ? "text-[var(--bad)]" : "text-[var(--brand)]"
      }`}
    >
      {points > 0 ? "+" : ""}
      {num(points)}
    </span>
  );
}

/* ---------- Kerangka detail ---------- */

/** Baris dibuka lewat alamat lain atau lewat aksi di halaman ini. */
type Target = { href: string } | { onClick: () => void };

function Open({ to, className, children }: { to: Target; className: string; children: ReactNode }) {
  return "href" in to ? (
    <Link href={to.href} className={className}>
      {children}
    </Link>
  ) : (
    <button type="button" onClick={to.onClick} className={className}>
      {children}
    </button>
  );
}

function usePaging() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(DEFAULT_PAGE_SIZE);
  const query = useDebounced(search.trim());
  return {
    search,
    query,
    page,
    limit,
    setPage,
    setSearch: (next: string) => {
      setSearch(next);
      setPage(1);
    },
    setLimit: (next: number) => {
      setLimit(next);
      setPage(1);
    },
  };
}

interface Column<T> {
  head: string;
  cell: (item: T) => ReactNode;
}

function DetailList<T>({
  title,
  description,
  menu,
  onBack,
  paging,
  searchLabel,
  items,
  total,
  loading,
  empty,
  itemKey,
  target,
  name,
  columns,
  row,
}: {
  title: string;
  description: string;
  menu?: { href: string; label: string };
  onBack: () => void;
  paging: ReturnType<typeof usePaging>;
  searchLabel: string;
  items: T[];
  total: number;
  loading: boolean;
  empty: string;
  itemKey: (item: T) => string;
  target: (item: T) => Target;
  /** Kolom pertama; seluruh baris ikut bisa diklik. */
  name: Column<T> & { lead?: (item: T) => ReactNode; note?: (item: T) => string };
  columns: Array<Column<T>>;
  /** Isi baris di HP. */
  row: (item: T) => ReactNode;
}) {
  const emptyState = (
    <EmptyState
      icon={<SearchX size={24} />}
      title={paging.query ? "Tidak ditemukan" : empty}
      description={paging.query ? `Tidak ada yang cocok dengan “${paging.query}”.` : undefined}
    />
  );
  const skeletonRows = Math.min(paging.limit, items.length || 8);

  return (
    <section className={`${cardClass} animate-in fade-in duration-200 motion-reduce:animate-none`}>
      <div className="mb-3.5 flex flex-wrap items-center gap-x-4 gap-y-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Kembali ke dashboard"
          title="Kembali ke dashboard"
          className="grid size-10 shrink-0 place-items-center rounded-[12px] border border-[var(--line)] cursor-pointer hover:bg-[var(--in)]"
        >
          <ArrowLeft size={18} aria-hidden="true" />
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="text-[16.5px] font-bold tracking-[-0.02em]">{title}</h2>
          <p className="text-[12.5px] text-[var(--mut)]">{description}</p>
        </div>
        <div className="flex min-w-0 items-center gap-2 max-sm:w-full sm:w-[min(100%,440px)]">
          <SearchBox
            value={paging.search}
            onChange={paging.setSearch}
            label={searchLabel}
            placeholder={searchLabel}
          />
          {menu && (
            <Link href={menu.href} className={`${btnSecondary} shrink-0`}>
              <span className="max-sm:sr-only">{menu.label}</span>
              <ArrowUpRight size={15} aria-hidden="true" />
            </Link>
          )}
        </div>
      </div>

      <div className="hidden sm:block">
        {loading ? (
          <TableSkeleton columns={columns.length + 1} rows={skeletonRows} />
        ) : (
          <DataTable
            columns={[name.head, ...columns.map((c) => c.head)]}
            isEmpty={items.length === 0}
            empty={emptyState}
          >
            {items.map((item) => (
              <tr
                key={itemKey(item)}
                className="relative text-[13px] tabular-nums transition-colors hover:bg-[var(--bg)]/60"
              >
                <td className="px-3.5 py-2.5">
                  <span className="flex items-center gap-3">
                    {name.lead?.(item)}
                    <span className="min-w-0">
                      <Open
                        to={target(item)}
                        className="block text-left font-bold cursor-pointer after:absolute after:inset-0"
                      >
                        {name.cell(item)}
                      </Open>
                      {name.note && (
                        <span className="block text-[12.5px] text-[var(--mut)]">
                          {name.note(item)}
                        </span>
                      )}
                    </span>
                  </span>
                </td>
                {columns.map((c) => (
                  <td key={c.head} className="px-3.5 py-2.5">
                    {c.cell(item)}
                  </td>
                ))}
              </tr>
            ))}
          </DataTable>
        )}
      </div>
      <div className="sm:hidden">
        {loading ? (
          <ListSkeleton rows={skeletonRows} />
        ) : items.length === 0 ? (
          emptyState
        ) : (
          <ul className="divide-y divide-[var(--line)]">
            {items.map((item) => (
              <li key={itemKey(item)}>
                <Open to={target(item)} className={rowClass}>
                  {row(item)}
                </Open>
              </li>
            ))}
          </ul>
        )}
      </div>

      <Pager
        page={paging.page}
        pageSize={paging.limit}
        totalCount={total}
        loading={loading}
        onPage={paging.setPage}
        onPageSize={paging.setLimit}
      />
    </section>
  );
}

/** Cari dan bagi halaman untuk daftar yang sudah lengkap di browser. */
function pageOf<T>(all: T[], paging: ReturnType<typeof usePaging>, text: (item: T) => string) {
  const needle = paging.query.toLowerCase();
  const found = all
    .map((item, i) => ({ ...item, rank: i + 1 }))
    .filter((item) => text(item).toLowerCase().includes(needle));
  const start = (paging.page - 1) * paging.limit;
  return { items: found.slice(start, start + paging.limit), total: found.length, loading: false };
}

/* ---------- Lima detail ---------- */

type LinkTo = (path: string, extra?: Record<string, string>) => string;
interface DetailProps {
  data: DashboardData;
  link: LinkTo;
  onBack: () => void;
}
type OpenScope = (brandId: string, branchId: string) => void;

export function OutletRankingDetail({
  ranked,
  link,
  onBack,
  onOpen,
}: Omit<DetailProps, "data"> & { ranked: OutletMonthlyRanking[]; onOpen: OpenScope }) {
  const paging = usePaging();
  return (
    <DetailList
      title="Peringkat Outlet"
      description={`${ranked[0]?.monthLabel ?? "Bulan ini"} · dihitung per bulan, tidak mengikuti periode`}
      menu={{ href: link("/admin/outlet", { tab: "outlet" }), label: "Brand & outlet" }}
      onBack={onBack}
      paging={paging}
      searchLabel="Cari outlet atau Brand"
      {...pageOf(ranked, paging, (o) => `${o.branchName} ${o.brandName}`)}
      empty="Belum ada outlet aktif"
      itemKey={(o) => o.branchId}
      target={(o) => ({ onClick: () => onOpen(o.brandId, o.branchId) })}
      name={{
        head: "Outlet",
        cell: (o) => o.branchName,
        lead: (o) => <RankNumber rank={o.rank} />,
        note: (o) => o.brandName,
      }}
      columns={[
        {
          head: "Skor",
          cell: (o) => (
            <span className="block min-w-[150px]">
              <span className="mb-1 block text-[12.5px] text-[var(--mut)]">
                <b className="text-[13.5px] text-[var(--ink)]">{o.totalScore}</b> dari{" "}
                {o.maxTotalScore}
              </span>
              <StackedOutletScoreBar item={o} />
            </span>
          ),
        },
        { head: "Hari Hijau", cell: (o) => `${num(o.greenDaysCount)} hari` },
        { head: "Member baru", cell: (o) => `${num(o.newMembersCount)} orang` },
        { head: "Peringkat", cell: (o) => <OutletTierBadge tier={o.tier} /> },
      ]}
      row={(o) => (
        <>
          <RankNumber rank={o.rank} />
          <RowText
            title={o.branchName}
            note={`${o.greenDaysCount} Hari Hijau · ${o.newMembersCount} member baru`}
          />
          <b className="shrink-0 text-[13px] tabular-nums">{o.totalScore}</b>
          <OutletTierBadge tier={o.tier} />
        </>
      )}
    />
  );
}

export function StoreManagerDetail({
  data,
  link,
  onBack,
  onOpen,
}: DetailProps & { onOpen: OpenScope }) {
  const paging = usePaging();
  return (
    <DetailList
      title="SM teratas"
      description={`Skor Peringkat Outlet bulan ini · transaksi ${data.period.label}`}
      menu={{ href: link("/admin/pengaturan", { tab: "staf" }), label: "Akun staf" }}
      onBack={onBack}
      paging={paging}
      searchLabel="Cari SM atau outlet"
      {...pageOf(data.topStoreManagers, paging, (m) => `${m.name} ${m.branchName} ${m.brandName}`)}
      empty="Belum ada akun SM aktif"
      itemKey={(m) => m.id}
      target={(m) => ({ onClick: () => onOpen(m.brandId, m.branchId) })}
      name={{
        head: "SM",
        cell: (m) => m.name,
        lead: (m) => <RankNumber rank={m.rank} />,
      }}
      columns={[
        { head: "Outlet", cell: (m) => m.branchName },
        { head: "Skor", cell: (m) => <b>{num(m.totalScore)}</b> },
        { head: "Peringkat", cell: (m) => <OutletTierBadge tier={m.tier} /> },
        { head: "Transaksi", cell: (m) => num(m.txCount) },
        { head: "Belanja", cell: (m) => formatRupiah(m.omzet) },
      ]}
      row={(m) => (
        <>
          <RankNumber rank={m.rank} />
          <RowText title={m.name} note={`${num(m.txCount)} transaksi`} />
          <b className="shrink-0 text-[13px] tabular-nums">{num(m.totalScore)}</b>
          <OutletTierBadge tier={m.tier} />
        </>
      )}
    />
  );
}

export function TopMemberDetail({ data, link, onBack }: DetailProps) {
  const paging = usePaging();
  const oneOutlet = data.scope.branchId !== "ALL";
  const list = useServerData(
    getTopMemberPage,
    { ...scopeOf(data), search: paging.query, page: paging.page, limit: paging.limit },
    "Gagal memuat member teratas"
  );
  return (
    <DetailList
      title="Member teratas"
      description="Dari Perolehan Poin sepanjang waktu, tidak mengikuti periode"
      menu={{ href: link("/admin/member"), label: "Menu Member" }}
      onBack={onBack}
      paging={paging}
      searchLabel="Cari nama atau kode member"
      items={list.data?.items ?? []}
      total={list.data?.total ?? 0}
      loading={list.loading}
      empty="Belum ada member"
      itemKey={(m) => m.id}
      target={(m) => ({ href: link("/admin/member", { search: m.code }) })}
      name={{
        head: "Member",
        cell: (m) => m.name,
        lead: (m) => <RankNumber rank={m.rank} />,
        note: (m) => m.code,
      }}
      columns={[
        ...(oneOutlet ? [] : [{ head: "Outlet", cell: (m: { branchName: string }) => m.branchName }]),
        { head: "Perolehan Poin", cell: (m) => <b>{num(m.totalEarned)}</b> },
        { head: "Saldo poin", cell: (m) => num(m.balance) },
        { head: "Level", cell: (m) => <LevelMemberBadge level={m.level} /> },
      ]}
      row={(m) => (
        <>
          <RankNumber rank={m.rank} />
          <RowText
            title={m.name}
            note={`${num(m.totalEarned)} poin${oneOutlet ? "" : ` · ${m.branchName}`}`}
          />
          <LevelMemberBadge level={m.level} />
        </>
      )}
    />
  );
}

export function ActivityDetail({ data, link, onBack }: DetailProps) {
  const paging = usePaging();
  const oneOutlet = data.scope.branchId !== "ALL";
  const { fromStr, toStr } = data.period;
  const list = useServerData(
    getLedgerList,
    {
      ...scopeOf(data),
      startDate: fromStr,
      endDate: toStr,
      search: paging.query,
      page: paging.page,
      limit: paging.limit,
    },
    "Gagal memuat aktivitas"
  );
  type Item = NonNullable<typeof list.data>["items"][number];
  const time = (a: Item) => formatActivityTimeWib(a.createdAt).replace(" WIB", "");
  const icon = (a: Item) => {
    const view = mapActivityPresentation(a);
    return (
      <span className={`grid size-8 shrink-0 place-items-center rounded-[10px] ${view.iconBgClass}`}>
        <ActivitySemanticIcon iconKind={view.iconKind} />
      </span>
    );
  };
  return (
    <DetailList<Item>
      title="Aktivitas terakhir"
      description={
        fromStr === toStr
          ? formatTanggal(fromStr)
          : `${formatTanggal(fromStr)} – ${formatTanggal(toStr)}`
      }
      menu={{ href: link("/admin/riwayat"), label: "Riwayat poin" }}
      onBack={onBack}
      paging={paging}
      searchLabel="Cari nama atau kode member"
      items={list.data?.items ?? []}
      total={list.data?.totalCount ?? 0}
      loading={list.loading}
      empty="Belum ada aktivitas pada periode ini"
      itemKey={(a) => a.id}
      target={(a) => ({ href: link("/admin/riwayat", { search: a.member.code }) })}
      name={{
        head: "Member",
        cell: (a) => a.member.name,
        lead: icon,
        note: (a) => a.member.code,
      }}
      columns={[
        { head: "Waktu", cell: time },
        { head: "Jenis", cell: (a) => mapActivityPresentation(a).typeLabel },
        { head: "Keterangan", cell: (a) => a.redemption?.reward.name ?? mapActivityPresentation(a).title },
        ...(oneOutlet ? [] : [{ head: "Outlet", cell: (a: Item) => a.branch.name }]),
        { head: "Poin", cell: (a) => <PointsText points={a.points} /> },
      ]}
      row={(a) => (
        <>
          {icon(a)}
          <RowText
            title={a.member.name}
            note={`${mapActivityPresentation(a).typeLabel} · ${time(a)}`}
          />
          <PointsText points={a.points} />
        </>
      )}
    />
  );
}

export function WaitingVoucherDetail({
  data,
  onBack,
  onOpen,
}: Omit<DetailProps, "link"> & {
  onOpen: (voucher: DashboardData["waitingVouchers"]["items"][number]) => void;
}) {
  const paging = usePaging();
  const list = useServerData(
    getWaitingVoucherPage,
    { ...scopeOf(data), search: paging.query, page: paging.page, limit: paging.limit },
    "Gagal memuat voucher"
  );
  return (
    <DetailList
      title="Voucher menunggu"
      description="Belum diambil di outlet, dari yang paling lama. ACC lewat Scan voucher kasir"
      onBack={onBack}
      paging={paging}
      searchLabel="Cari member, reward, atau kode"
      items={list.data?.items ?? []}
      total={list.data?.total ?? 0}
      loading={list.loading}
      empty="Tidak ada voucher yang menunggu"
      itemKey={(v) => v.id}
      target={(v) => ({ onClick: () => onOpen(v) })}
      name={{ head: "Reward", cell: (v) => v.rewardName, note: (v) => v.voucherCode }}
      columns={[
        { head: "Member", cell: (v) => v.memberName },
        { head: "Poin dipakai", cell: (v) => `${num(v.pointsSpent)} poin` },
        { head: "Dibuat", cell: (v) => formatActivityTimeWib(v.createdAt).replace(" WIB", "") },
        { head: "Lama menunggu", cell: (v) => <b>{waitingText(v.waitingDays)}</b> },
      ]}
      row={(v) => (
        <>
          <RowText title={v.rewardName} note={v.memberName} />
          <span className="shrink-0 text-[12.5px] font-semibold text-[var(--mut)]">
            {waitingText(v.waitingDays)}
          </span>
        </>
      )}
    />
  );
}

const scopeOf = ({ scope }: DashboardData) => ({
  brandId: scope.brandId,
  branchId: scope.branchId,
});
