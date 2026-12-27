"use client";

import { useState } from "react";
import { RefreshCw, ShieldCheck } from "lucide-react";
import { getAuditLogs } from "@/app/actions/pengaturan";
import { useGmScope } from "@/components/admin/gm-scope";
import { SettingMove } from "@/components/admin/setting-move";
import {
  CheckGroup,
  ClearFilters,
  DEFAULT_PAGE_SIZE,
  DetailRow,
  FilterButton,
  FilterChip,
  FilterOverlay,
  Pager,
  PeriodFields,
  SearchBox,
  cardClass,
  orderedPeriod,
  periodLabel,
} from "@/components/ui/data-tools";
import { DataTable, EmptyState, PageHeader, StatusPill } from "@/components/ui/kopi-ui";
import { Overlay, btnPrimary, btnSecondary } from "@/components/ui/overlay";
import { ListSkeleton, TableSkeleton } from "@/components/ui/skeleton";
import { useDebounced, useServerData } from "@/components/ui/use-server-data";
import { settingLabel, type SettingChange } from "@/lib/brand-settings-fields";
import { formatTanggalWaktu } from "@/lib/format";

type Log = Awaited<ReturnType<typeof getAuditLogs>>["items"][number];

/** Kode aksi di database dan namanya di layar, dikelompokkan untuk filter. */
const GROUPS = [
  {
    value: "POINT",
    label: "Poin dan member",
    actions: { POINT_ADJUST: "Koreksi poin", MEMBER_TOGGLE: "Status member" },
  },
  {
    value: "CANCEL",
    label: "Pembatalan",
    actions: {
      TRANSACTION_VOID: "Batalkan transaksi",
      REDEMPTION_CANCEL: "Batalkan penukaran",
    },
  },
  {
    value: "REWARD",
    label: "Reward dan stok",
    actions: {
      REWARD_CREATE: "Tambah reward",
      REWARD_UPDATE: "Ubah reward",
      REWARD_TOGGLE: "Status reward",
      REWARD_DELETE: "Hapus reward",
      MERCH_STOCK_UPDATE: "Ubah stok merch",
    },
  },
  {
    value: "STAFF",
    label: "Akun staf",
    actions: {
      STAFF_CREATE: "Tambah staf",
      STAFF_TOGGLE: "Status staf",
      STAFF_PASSWORD_RESET: "Ganti password staf",
      STAFF_DELETE: "Hapus staf",
      GM_CREDENTIALS_UPDATED: "Ubah akun GM",
    },
  },
  {
    value: "OUTLET",
    label: "Brand dan outlet",
    actions: {
      BRAND_CREATE: "Tambah Brand",
      BRAND_UPDATE: "Ubah Brand",
      BRAND_TOGGLE: "Status Brand",
      BRAND_DELETE: "Hapus Brand",
      BRANCH_CREATE: "Tambah outlet",
      BRANCH_UPDATE: "Ubah outlet",
      BRANCH_TOGGLE: "Status outlet",
      BRANCH_DELETE: "Hapus outlet",
      BRANCH_SM_PHONE_UPDATE: "Nomor WhatsApp SM",
    },
  },
  {
    value: "SETTING",
    label: "Pengaturan",
    actions: {
      SETTING_UPDATE: "Ubah pengaturan",
      WA_CONFIG_UPDATE: "Sambungan WhatsApp",
    },
  },
  {
    value: "EXPORT",
    label: "Ekspor data",
    actions: {
      TRANSACTION_EXPORT: "Ekspor transaksi",
      LEDGER_EXPORT: "Ekspor riwayat poin",
      REDEMPTION_EXPORT: "Ekspor penukaran",
    },
  },
] as const;
type Group = (typeof GROUPS)[number]["value"];

const ACTION_LABEL: Record<string, string> = Object.assign({}, ...GROUPS.map((g) => g.actions));
const actionLabel = (action: string) => ACTION_LABEL[action] ?? action;
const WARN_ACTIONS = ["POINT_ADJUST", "TRANSACTION_VOID", "REDEMPTION_CANCEL"];

const ROLE_LABEL = { GM: "General Manager", SM: "Store Manager", CASHIER: "Kasir" } as const;

interface AuditFilter {
  groups: Group[];
  startDate: string;
  endDate: string;
}
const NO_FILTER: AuditFilter = { groups: [], startDate: "", endDate: "" };

/** Nilai lama dan baru, kalau catatannya punya. */
function changesOf(log: Log): SettingChange[] {
  const meta = log.metadata;
  if (!meta || typeof meta !== "object" || Array.isArray(meta) || !Array.isArray(meta.changes)) {
    return [];
  }
  return (meta.changes as unknown as SettingChange[]).filter(
    (c) => typeof c?.key === "string" && typeof c.from === "string" && typeof c.to === "string"
  );
}

export function AuditClient() {
  const gm = useGmScope();
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounced(search);
  const [filter, setFilter] = useState(NO_FILTER);
  const [draft, setDraft] = useState(NO_FILTER);
  const [filterOpen, setFilterOpen] = useState(false);
  // Halaman ikut kembali ke awal saat Brand atau Outlet di atas diganti
  const scopeKey = `${gm?.brandId}-${gm?.branchId}`;
  const [paging, setPaging] = useState({ scopeKey, page: 1 });
  const page = paging.scopeKey === scopeKey ? paging.page : 1;
  const setPage = (next: number) => setPaging({ scopeKey, page: next });
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [detail, setDetail] = useState<Log | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);

  const list = useServerData(
    getAuditLogs,
    {
      brandId: gm?.brandId,
      branchId: gm?.branchId,
      search: debouncedSearch,
      actions: GROUPS.filter((g) => filter.groups.includes(g.value)).flatMap((g) =>
        Object.keys(g.actions)
      ),
      startDate: filter.startDate,
      endDate: filter.endDate,
      page,
      limit: pageSize,
    },
    "Gagal memuat log audit"
  );
  const logs = list.data?.items ?? [];
  const hasPeriod = Boolean(filter.startDate || filter.endDate);
  const chips = [
    ...(hasPeriod
      ? [{ label: periodLabel(filter), next: { ...filter, startDate: "", endDate: "" } }]
      : []),
    ...GROUPS.filter((g) => filter.groups.includes(g.value)).map((g) => ({
      label: g.label as string,
      next: { ...filter, groups: filter.groups.filter((x) => x !== g.value) },
    })),
  ];

  function applyFilter(next: AuditFilter) {
    setFilter(next);
    setPage(1);
  }
  function openDetail(log: Log) {
    setDetail(log);
    setDetailOpen(true);
  }

  const pill = (action: string) => (
    <StatusPill variant={WARN_ACTIONS.includes(action) ? "warn" : "neutral"}>
      {actionLabel(action)}
    </StatusPill>
  );
  const place = (log: Log) => log.branch?.name ?? log.brand?.name ?? "Semua Brand";
  const empty = (
    <EmptyState
      icon={<ShieldCheck size={24} />}
      title={
        chips.length > 0 || debouncedSearch.trim()
          ? "Tidak ada catatan yang cocok"
          : "Belum ada catatan"
      }
      description={
        chips.length > 0 || debouncedSearch.trim()
          ? "Ubah pencarian atau filternya."
          : "Koreksi poin, pembatalan, dan perubahan pengaturan tercatat di sini."
      }
    />
  );
  const changes = detail ? changesOf(detail) : [];

  return (
    <div>
      <PageHeader title="Log audit" subtitle="Siapa mengubah apa, dan kapan" />

      <div className={cardClass}>
        <div className="flex items-center gap-2">
          <SearchBox
            value={search}
            onChange={(next) => {
              setSearch(next);
              setPage(1);
            }}
            label="Cari log audit"
            placeholder="Cari staf / keterangan"
          />
          <FilterButton
            count={chips.length}
            onClick={() => {
              setDraft(filter);
              setFilterOpen(true);
            }}
          />
          <button
            type="button"
            onClick={list.reload}
            disabled={list.loading}
            aria-label="Segarkan"
            title="Segarkan"
            className={`${btnSecondary} px-3! max-sm:hidden sm:ml-auto`}
          >
            <RefreshCw size={16} />
          </button>
        </div>
        {chips.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {chips.map((chip) => (
              <FilterChip
                key={chip.label}
                label={chip.label}
                onRemove={() => applyFilter(chip.next)}
              />
            ))}
            <ClearFilters onClick={() => applyFilter(NO_FILTER)} />
          </div>
        )}

        <div className="mt-2 sm:mt-4">
          {list.loading ? (
            <>
              <div className="sm:hidden">
                <ListSkeleton rows={6} />
              </div>
              <div className="hidden sm:block">
                <TableSkeleton columns={5} rows={logs.length || 8} />
              </div>
            </>
          ) : (
            <div className="animate-in fade-in duration-200 motion-reduce:animate-none">
              <div className="sm:hidden">
                {logs.length === 0 ? (
                  empty
                ) : (
                  <ul className="divide-y divide-[var(--line)]">
                    {logs.map((log) => (
                      <li
                        key={log.id}
                        className="relative py-3 active:bg-[var(--in)] has-focus-visible:outline-2 has-focus-visible:outline-[var(--brand)]"
                      >
                        <button
                          type="button"
                          onClick={() => openDetail(log)}
                          className="block w-full truncate text-left text-[14px] font-bold leading-snug cursor-pointer outline-none after:absolute after:inset-0 after:content-['']"
                        >
                          {actionLabel(log.action)}
                        </button>
                        <span className="block truncate text-[13px]">{log.reason || "—"}</span>
                        <span className="block truncate text-[12.5px] text-[var(--mut)]">
                          {log.actor.name} · {formatTanggalWaktu(log.createdAt)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="hidden sm:block">
                <DataTable
                  isEmpty={logs.length === 0}
                  empty={empty}
                  columns={["Waktu", "Staf", "Aksi", "Keterangan", "Outlet"]}
                >
                  {logs.map((log) => (
                    <tr
                      key={log.id}
                      onClick={() => openDetail(log)}
                      className="cursor-pointer transition-colors hover:bg-[var(--bg)]/60"
                    >
                      <td className="whitespace-nowrap px-3.5 py-3 text-[13px] text-[var(--mut)]">
                        {formatTanggalWaktu(log.createdAt)}
                      </td>
                      <td className="px-3.5 py-3">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openDetail(log);
                          }}
                          aria-label={`Lihat detail ${actionLabel(log.action)} oleh ${log.actor.name}`}
                          className="whitespace-nowrap rounded text-left font-bold cursor-pointer hover:underline"
                        >
                          {log.actor.name}
                        </button>
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-3">{pill(log.action)}</td>
                      <td className="w-full max-w-0 truncate px-3.5 py-3 text-[13px]">
                        {log.reason || "—"}
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-3 text-[13px] text-[var(--mut)]">
                        {place(log)}
                      </td>
                    </tr>
                  ))}
                </DataTable>
              </div>
            </div>
          )}
          <Pager
            page={page}
            pageSize={pageSize}
            totalCount={list.data?.totalCount ?? 0}
            loading={list.loading}
            onPage={setPage}
            onPageSize={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        </div>
      </div>

      <FilterOverlay
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        onReset={() => setDraft(NO_FILTER)}
        onApply={() => {
          applyFilter({ ...draft, ...orderedPeriod(draft) });
          setFilterOpen(false);
        }}
        total={null}
      >
        <PeriodFields
          allowAll
          value={draft}
          onChange={(period) => setDraft({ ...draft, ...period })}
        />
        <CheckGroup
          legend="Jenis aksi"
          options={GROUPS}
          value={draft.groups}
          onChange={(groups) => setDraft({ ...draft, groups })}
        />
      </FilterOverlay>

      <Overlay
        side
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title="Detail catatan"
        footer={
          <button
            type="button"
            className={`${btnPrimary} w-full`}
            onClick={() => setDetailOpen(false)}
          >
            Tutup
          </button>
        }
      >
        {detail && (
          <>
            <dl className="divide-y divide-[var(--line)]">
              <DetailRow label="Aksi">{actionLabel(detail.action)}</DetailRow>
              <DetailRow label="Waktu">{formatTanggalWaktu(detail.createdAt)}</DetailRow>
              <DetailRow label="Staf">{detail.actor.name}</DetailRow>
              <DetailRow label="Username">
                <span className="font-mono">{detail.actor.username}</span>
              </DetailRow>
              <DetailRow label="Peran">{ROLE_LABEL[detail.actor.role]}</DetailRow>
              <DetailRow label="Brand">{detail.brand?.name ?? "Semua Brand"}</DetailRow>
              <DetailRow label="Outlet">{detail.branch?.name ?? "Semua outlet"}</DetailRow>
            </dl>
            {changes.length > 0 ? (
              <>
                <h3 className="mt-4 text-[14px] font-bold">Yang berubah</h3>
                <dl className="mt-1.5 divide-y divide-[var(--line)] rounded-[14px] bg-[var(--bg)] px-4">
                  {changes.map((c) => (
                    <DetailRow key={c.key} label={settingLabel(c.key)}>
                      <SettingMove change={c} />
                    </DetailRow>
                  ))}
                </dl>
              </>
            ) : (
              <>
                <h3 className="mt-4 text-[14px] font-bold">Keterangan</h3>
                <p className="mt-1.5 break-words rounded-[14px] bg-[var(--bg)] px-4 py-3">
                  {detail.reason || "—"}
                </p>
              </>
            )}
            <p className="mt-4 break-all font-mono text-[12px] text-[var(--mut)]">
              {detail.targetType} {detail.targetId}
            </p>
          </>
        )}
      </Overlay>
    </div>
  );
}
