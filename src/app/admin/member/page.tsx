"use client";

import { Suspense, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Coins,
  Edit,
  Power,
  QrCode,
  RefreshCw,
  UserPlus,
  UserRound,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { setMembersActiveAction } from "@/app/actions/bulk";
import { getLedgerList } from "@/app/actions/ledger";
import { getMembersList } from "@/app/actions/member";
import { AdjustPointsModal } from "@/components/adjust-points-modal";
import { GmScopeCards } from "@/components/admin/gm-scope-cards";
import { useGmScope } from "@/components/admin/gm-scope";
import { TopMembersButton, TopMembersPanel } from "@/components/admin/top-members-panel";
import { MemberCardModal } from "@/components/member-card-modal";
import { MemberFormModal } from "@/components/member-form-modal";
import {
  BulkBar,
  BulkFailures,
  CheckGroup,
  ClearFilters,
  DetailRow,
  FilterButton,
  FilterChip,
  FilterOverlay,
  NameList,
  RowCheckbox,
  SearchBox,
  SelectAll,
  bulkBtn,
  toggled,
} from "@/components/ui/data-tools";
import {
  EmptyState,
  LevelMemberBadge,
  PageHeader,
  StatusPill,
} from "@/components/ui/kopi-ui";
import { ConfirmDialog, btnPrimary, btnSecondary } from "@/components/ui/overlay";
import { ListSkeleton } from "@/components/ui/skeleton";
import { usePagedData } from "@/components/ui/use-paged-data";
import { useDebounced, useServerData } from "@/components/ui/use-server-data";
import {
  formatTanggal,
  formatTanggalPendek,
  formatTanggalWaktu,
  getMemberInitials,
} from "@/lib/format";
import type { VisitFilter } from "@/lib/gm-drilldown";
import { formatPhoneDisplay } from "@/lib/phone";
import type { MemberLevel } from "@/lib/points";

interface MemberItem {
  id: string;
  code: string;
  name: string;
  phone: string;
  email: string | null;
  source: "SM" | "SELF";
  segment: "MAHASISWA" | "PELAJAR" | "PEKERJA" | "UMUM" | null;
  isActive: boolean;
  waOptIn: boolean;
  createdAt: Date | string;
  lastVisitAt: Date | string | null;
  balance: number;
  level: MemberLevel;
  transactionCount: number;
  brand?: {
    id: string;
    name: string;
    slug: string;
    logoUrl: string | null;
    primaryColor: string;
  };
  branch?: {
    id: string;
    name: string;
  };
}

const SEGMENT_LABEL = {
  MAHASISWA: "Mahasiswa",
  PELAJAR: "Pelajar",
  PEKERJA: "Pekerja",
  UMUM: "Umum",
} as const;

const LEVEL_OPTIONS = (["Silver", "Gold", "Platinum"] as const).map((value) => ({
  value,
  label: value,
}));
const STATUS_OPTIONS = [
  { value: "ACTIVE", label: "Aktif" },
  { value: "INACTIVE", label: "Nonaktif" },
] as const;
const VISIT_OPTIONS = [
  { value: "RECENT", label: "Datang 3 hari terakhir" },
  { value: "IDLE", label: "Lebih dari 3 hari tidak datang" },
  { value: "NEVER", label: "Belum pernah belanja" },
] as const;

interface MemberFilter {
  levels: MemberLevel[];
  statuses: Array<(typeof STATUS_OPTIONS)[number]["value"]>;
  visits: VisitFilter[];
}
const NO_FILTER: MemberFilter = { levels: [], statuses: [], visits: [] };

const toParams = (f: MemberFilter) => ({
  levels: f.levels,
  visits: f.visits,
  isActive: f.statuses.length === 1 ? f.statuses[0] === "ACTIVE" : undefined,
});

/** Daftar dan detail berdampingan mulai lg; di bawahnya hanya salah satu yang tampil. */
const splitClass =
  "grid gap-3 lg:h-[calc(100dvh-132px)] lg:min-h-[400px] lg:grid-cols-[clamp(300px,30%,400px)_minmax(0,1fr)]";
const panelClass =
  "flex min-h-0 min-w-0 flex-col rounded-[20px] border border-[var(--line)] bg-[var(--card)] shadow-[var(--sh)]";

const loadMembers = async (params: Parameters<typeof getMembersList>[0]) => {
  const res = await getMembersList(params);
  return { items: res.members as MemberItem[], totalCount: res.totalCount };
};

/** Batas server untuk satu kali aksi massal. */
const BULK_LIMIT = 100;

const lastVisit = (m: MemberItem) =>
  m.lastVisitAt ? formatTanggalPendek(m.lastVisitAt) : "Belum pernah";

function MemberTableSection({
  isSM,
  userBranchId,
  brandId,
  branchId,
  initialSearch = "",
  externalReloadSignal = 0,
  onEditMember,
  onDetailChange,
}: {
  isSM: boolean;
  userBranchId?: string | null;
  brandId?: string;
  branchId?: string;
  initialSearch?: string;
  externalReloadSignal?: number;
  onEditMember?: (member: MemberItem) => void;
  onDetailChange?: (open: boolean) => void;
}) {
  const [search, setSearch] = useState(initialSearch);
  const debouncedSearch = useDebounced(search);
  const [filter, setFilter] = useState(NO_FILTER);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());

  const [filterOpen, setFilterOpen] = useState(false);
  const [detail, setDetail] = useState<MemberItem | null>(null);
  const [version, setVersion] = useState(0);
  const listScroll = useRef(0);
  const detailRef = useRef<HTMLElement>(null);
  const [cardMember, setCardMember] = useState<MemberItem | null>(null);
  const [adjustMember, setAdjustMember] = useState<MemberItem | null>(null);
  const [toggle, setToggle] = useState<{ members: MemberItem[]; isActive: boolean } | null>(null);
  const [toggleOpen, setToggleOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failures, setFailures] = useState<
    Array<{ id: string; name: string; error: string }> | null
  >(null);

  const list = usePagedData(
    loadMembers,
    { ...toParams(filter), search: debouncedSearch, brandId, branchId },
    "Gagal memuat data member"
  );
  const { items: members, totalCount, loading } = list;
  /** Muat ulang daftar sekaligus panel detail yang sedang terbuka. */
  const reload = () => {
    list.reload();
    setVersion((v) => v + 1);
  };

  // Muat ulang setelah form tambah/ubah di halaman induk tersimpan
  const [seenSignal, setSeenSignal] = useState(externalReloadSignal);
  if (seenSignal !== externalReloadSignal) {
    setSeenSignal(externalReloadSignal);
    reload();
  }

  // Member yang terbuka bisa saja sudah tidak ada di daftar (misalnya karena filter), jadi diambil sendiri
  const detailCode = detail?.code;
  useEffect(() => {
    if (version === 0 || !detailCode) return;
    let active = true;
    getMembersList({ search: detailCode, brandId, branchId, limit: 1 })
      .then((res) => {
        const fresh = (res.members as MemberItem[]).find((m) => m.code === detailCode);
        if (active && fresh) setDetail(fresh);
      })
      .catch(() => {}); // daftar sudah menampilkan pesan gagalnya
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hanya setelah data diubah atau disegarkan
  }, [version]);

  // Di HP detail menggantikan daftar, jadi tombol kembali di HP harus kembali ke daftar
  useEffect(() => {
    const close = () => setDetail(null);
    window.addEventListener("popstate", close);
    return () => window.removeEventListener("popstate", close);
  }, []);

  const detailShown = detail !== null;
  useEffect(() => onDetailChange?.(detailShown), [detailShown, onDetailChange]);
  useLayoutEffect(() => {
    if (!isStacked()) return;
    if (detailShown) detailRef.current?.scrollIntoView();
    else window.scrollTo(0, listScroll.current);
  }, [detailShown]);

  const canManage = (m: MemberItem) =>
    isSM && (!userBranchId || m.branch?.id === userBranchId);
  const chosen = members.filter((m) => selected.has(m.id));
  /** Ambang level diatur per Brand, jadi GM harus memilih Brand dulu untuk menyaringnya. */
  const canFilterLevel = isSM || Boolean(brandId);

  function applyFilter(next: MemberFilter) {
    setFilter(next);
    setSelected(new Set());
  }
  function openDetail(m: MemberItem) {
    if (!detail && isStacked()) {
      listScroll.current = window.scrollY;
      window.history.pushState(null, "", "#detail");
    }
    setDetail(m);
  }
  async function openByCode(code: string) {
    try {
      const res = await getMembersList({ search: code, brandId, branchId, limit: 1 });
      const member = (res.members as MemberItem[]).find((m) => m.code === code);
      if (member) openDetail(member);
    } catch {
      toast.error("Gagal membuka data member");
    }
  }
  function askToggle(targets: MemberItem[], isActive: boolean) {
    setToggle({ members: targets, isActive });
    setToggleOpen(true);
  }

  async function handleToggle() {
    if (!toggle) return;
    setSaving(true);
    try {
      const ids = toggle.members.map((m) => m.id);
      const res: Awaited<ReturnType<typeof setMembersActiveAction>> = { done: 0, failed: [] };
      for (let i = 0; i < ids.length; i += BULK_LIMIT) {
        const part = await setMembersActiveAction(ids.slice(i, i + BULK_LIMIT), toggle.isActive);
        res.done += part.done;
        res.failed.push(...part.failed);
      }
      const verb = toggle.isActive ? "diaktifkan" : "dinonaktifkan";
      if (res.done > 0) {
        toast.success(
          toggle.members.length === 1
            ? `${toggle.members[0].name} ${verb}.`
            : `${res.done} member ${verb}.`
        );
      }
      if (res.failed.length > 0) {
        setFailures(
          res.failed.map((f) => ({
            ...f,
            name: toggle.members.find((m) => m.id === f.id)?.name ?? "Member",
          }))
        );
      }
      setToggleOpen(false);
      setSelected(new Set());
      reload();
    } catch {
      toast.error("Gagal mengubah status member");
    } finally {
      setSaving(false);
    }
  }

  const chips = [
    ...filter.levels.map((x) => ({
      label: x as string,
      next: { ...filter, levels: filter.levels.filter((y) => y !== x) },
    })),
    ...filter.statuses.map((x) => ({
      label: STATUS_OPTIONS.find((o) => o.value === x)!.label as string,
      next: { ...filter, statuses: filter.statuses.filter((y) => y !== x) },
    })),
    ...filter.visits.map((x) => ({
      label: VISIT_OPTIONS.find((o) => o.value === x)!.label as string,
      next: { ...filter, visits: filter.visits.filter((y) => y !== x) },
    })),
  ];

  const filtered = Boolean(debouncedSearch.trim()) || chips.length > 0;
  const empty = (
    <EmptyState
      icon={<Users size={24} />}
      title={filtered ? "Tidak ada member yang cocok" : "Belum ada member"}
      description={
        filtered
          ? "Ubah pencarian atau filternya."
          : isSM
            ? "Klik “Tambah member” untuk mendaftarkan yang pertama."
            : "Belum ada member terdaftar di Brand atau Outlet ini."
      }
    />
  );

  return (
    <>
      <div data-fill-screen className={splitClass}>
        <section
          aria-label="Daftar member"
          className={`${panelClass} ${detail ? "max-lg:hidden" : ""}`}
        >
          <div className="border-b border-[var(--line)] p-3 pb-1.5">
            <div className="flex items-center gap-2">
              <SearchBox
                value={search}
                onChange={(next) => {
                  setSearch(next);
                  setSelected(new Set());
                }}
                label="Cari member"
                placeholder="Nama, kode, HP"
              />
              <FilterButton count={chips.length} onClick={() => setFilterOpen(true)} />
              {!isSM && branchId && (
                <TopMembersButton branchId={branchId} onPick={openByCode} className="lg:hidden" />
              )}
            </div>
            {chips.length > 0 && (
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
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
            <div className="mt-1.5 flex min-h-[36px] items-center gap-3 px-1 text-[12.5px] text-[var(--mut)]">
              {isSM && (
                <SelectAll
                  ids={members.filter(canManage).map((m) => m.id)}
                  selected={selected}
                  onChange={setSelected}
                />
              )}
              <span className="tabular-nums">
                {chosen.length > 0
                  ? `${chosen.length} dari ${totalCount.toLocaleString("id-ID")} dipilih`
                  : `${totalCount.toLocaleString("id-ID")} member`}
              </span>
              <button
                type="button"
                onClick={() => {
                  setSelected(new Set());
                  reload();
                }}
                disabled={list.refreshing}
                aria-label="Segarkan"
                title="Segarkan"
                className="-mr-1.5 ml-auto grid size-9 place-items-center rounded-[10px] cursor-pointer hover:bg-[var(--in)] hover:text-[var(--ink)] disabled:opacity-50"
              >
                <RefreshCw
                  size={15}
                  className={list.refreshing ? "animate-spin motion-reduce:animate-none" : ""}
                />
              </button>
            </div>
          </div>

          <div
            className={`ghost-scroll min-h-0 flex-1 lg:overflow-y-auto lg:overscroll-contain ${
              chosen.length > 0 ? "lg:pb-20" : ""
            }`}
          >
            {loading ? (
              <div className="px-3">
                <ListSkeleton rows={8} />
              </div>
            ) : members.length === 0 ? (
              empty
            ) : (
              <>
                <ul className="animate-in space-y-0.5 p-1.5 fade-in duration-200 motion-reduce:animate-none">
                  {members.map((m) => {
                    const open = detail?.id === m.id;
                    const sub = open ? "text-[#DDF3E4]" : "text-[var(--mut)]";
                    return (
                      <li
                        key={m.id}
                        className={`relative flex items-center gap-2.5 rounded-[14px] px-2.5 py-2 transition-colors has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-[var(--coral)] ${
                          open
                            ? "bg-[var(--btn)] text-white"
                            : selected.has(m.id)
                              ? "bg-[var(--mint)]"
                              : "hover:bg-[var(--bg)] active:bg-[var(--in)]"
                        }`}
                      >
                        {isSM && (
                          <RowCheckbox
                            label={
                              canManage(m)
                                ? `Pilih ${m.name}`
                                : `${m.name} terdaftar di outlet lain`
                            }
                            checked={selected.has(m.id)}
                            disabled={!canManage(m)}
                            onChange={(on) => setSelected(toggled(selected, m.id, on))}
                          />
                        )}
                        <Avatar member={m} onDark={open} />
                        <div className="min-w-0 flex-1">
                          <button
                            type="button"
                            aria-current={open || undefined}
                            onClick={() => openDetail(m)}
                            className="block w-full truncate text-left text-[14px] font-bold leading-snug cursor-pointer outline-none after:absolute after:inset-0 after:content-['']"
                          >
                            {m.name}
                          </button>
                          <span className={`block truncate text-[12.5px] leading-snug ${sub}`}>
                            {!m.isActive && (
                              <b className={`font-semibold ${open ? "" : "text-[var(--bad)]"}`}>
                                Nonaktif ·{" "}
                              </b>
                            )}
                            {(isSM ? !canManage(m) : !branchId) && m.branch
                              ? m.branch.name
                              : formatPhoneDisplay(m.phone)}
                          </span>
                        </div>
                        <div className="shrink-0 text-right">
                          <b className="block text-[13.5px] leading-snug tabular-nums">
                            {m.balance.toLocaleString("id-ID")} poin
                          </b>
                          <span className={`block text-[12.5px] leading-snug ${sub}`}>
                            {m.level}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
                {list.hasMore &&
                  (list.failed ? (
                    <div className="p-3 pt-1">
                      <button
                        type="button"
                        className={`${btnSecondary} w-full`}
                        onClick={list.loadMore}
                      >
                        Coba muat lagi
                      </button>
                    </div>
                  ) : (
                    <LoadMoreOnView key={`${members.length}-${list.refreshing}`} onView={list.loadMore} />
                  ))}
              </>
            )}
          </div>
        </section>

        <section
          ref={detailRef}
          aria-label="Detail member"
          className={`${panelClass} scroll-mt-20 ${detail ? "" : "max-lg:hidden"}`}
        >
          {detail ? (
            <MemberDetail
              key={detail.id}
              member={detail}
              version={version}
              brandId={brandId}
              branchId={branchId}
              onBack={() => {
                if (window.location.hash === "#detail") window.history.back();
                else setDetail(null);
              }}
              actions={
                <>
                  {canManage(detail) && (
                    <>
                      <button
                        type="button"
                        className={btnPrimary}
                        onClick={() => onEditMember?.(detail)}
                      >
                        <Edit size={16} />
                        Ubah data
                      </button>
                      <button
                        type="button"
                        className={btnSecondary}
                        onClick={() => setAdjustMember(detail)}
                      >
                        <Coins size={16} />
                        Koreksi poin
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    className={btnSecondary}
                    onClick={() => setCardMember(detail)}
                  >
                    <QrCode size={16} />
                    Kartu QR
                  </button>
                  {canManage(detail) && (
                    <button
                      type="button"
                      className={`${btnSecondary} ${
                        detail.isActive ? "text-[var(--bad)]!" : "text-[var(--brand)]!"
                      }`}
                      onClick={() => askToggle([detail], !detail.isActive)}
                    >
                      <Power size={16} />
                      {detail.isActive ? "Nonaktifkan" : "Aktifkan"}
                    </button>
                  )}
                </>
              }
            />
          ) : !isSM && branchId ? (
            <div className="ghost-scroll min-h-0 flex-1 p-4 lg:overflow-y-auto lg:overscroll-contain">
              <TopMembersPanel branchId={branchId} onPick={openByCode} />
            </div>
          ) : (
            <div className="grid flex-1 place-items-center">
              <EmptyState
                icon={<UserRound size={24} />}
                title="Belum ada member yang dipilih"
                description="Pilih salah satu member di daftar untuk melihat detailnya."
              />
            </div>
          )}
        </section>
      </div>

      {chosen.length > 0 && (
        <BulkBar label={`${chosen.length} dipilih`} onClear={() => setSelected(new Set())}>
          {chosen.some((m) => !m.isActive) && (
            <button
              type="button"
              className={bulkBtn}
              onClick={() => askToggle(chosen.filter((m) => !m.isActive), true)}
            >
              Aktifkan
            </button>
          )}
          {chosen.some((m) => m.isActive) && (
            <button
              type="button"
              className={bulkBtn}
              onClick={() => askToggle(chosen.filter((m) => m.isActive), false)}
            >
              Nonaktifkan
            </button>
          )}
        </BulkBar>
      )}

      <MemberFilterPanel
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        value={filter}
        canFilterLevel={canFilterLevel}
        base={{ search: debouncedSearch, brandId, branchId }}
        onApply={(next) => {
          applyFilter(next);
          setFilterOpen(false);
        }}
      />

      <ConfirmDialog
        open={toggleOpen}
        onClose={() => setToggleOpen(false)}
        onConfirm={handleToggle}
        busy={saving}
        danger={toggle?.isActive === false}
        title={
          toggle
            ? `${toggle.isActive ? "Aktifkan" : "Nonaktifkan"} ${
                toggle.members.length === 1
                  ? toggle.members[0].name
                  : `${toggle.members.length} member`
              }?`
            : ""
        }
        description={
          toggle?.isActive
            ? "Member bisa masuk ke portal dan memakai poinnya lagi."
            : "Member keluar dari portal dan tidak bisa mengumpulkan atau menukar poin sampai diaktifkan lagi. Saldo poinnya tetap tersimpan."
        }
        confirmLabel={toggle?.isActive ? "Ya, aktifkan" : "Ya, nonaktifkan"}
      >
        {toggle && toggle.members.length > 1 && <NameList names={toggle.members.map((m) => m.name)} />}
      </ConfirmDialog>

      <BulkFailures items={failures} onClose={() => setFailures(null)} />

      {cardMember && (
        <MemberCardModal member={cardMember} onClose={() => setCardMember(null)} />
      )}
      {adjustMember && (
        <AdjustPointsModal
          initialMember={adjustMember}
          onClose={() => setAdjustMember(null)}
          onSuccess={reload}
        />
      )}
    </>
  );
}

/** Layar yang hanya memuat satu panel (di bawah lg). */
const isStacked = () => !window.matchMedia("(min-width: 1024px)").matches;

/** Kerangka baris di ujung daftar; begitu terlihat, halaman berikutnya dimuat. */
function LoadMoreOnView({ onView }: { onView: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const latest = useRef(onView);
  useEffect(() => {
    latest.current = onView;
  });
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) latest.current();
    });
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} className="px-3">
      <ListSkeleton rows={2} />
    </div>
  );
}

function Avatar({
  member,
  large = false,
  onDark = false,
}: {
  member: MemberItem;
  large?: boolean;
  onDark?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center font-bold ${
        large ? "size-12 rounded-[14px] text-[16px]" : "size-9 rounded-[11px] text-[12.5px]"
      } ${
        onDark
          ? "bg-black/25 text-white"
          : member.isActive
            ? "bg-[var(--mint)] text-[var(--brand)]"
            : "bg-[var(--in)] text-[var(--mut)]"
      }`}
    >
      {getMemberInitials(member.name)}
    </span>
  );
}

function MemberDetail({
  member,
  version,
  brandId,
  branchId,
  onBack,
  actions,
}: {
  member: MemberItem;
  /** Naik setiap data diubah, supaya riwayat ikut dimuat ulang. */
  version: number;
  brandId?: string;
  branchId?: string;
  onBack: () => void;
  actions: ReactNode;
}) {
  const historyParams = new URLSearchParams({
    search: member.code,
    ...(brandId ? { brandId } : {}),
    ...(branchId ? { branchId } : {}),
  });
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-b border-[var(--line)] p-3 sm:px-4">
        <div className="flex min-w-[min(100%,260px)] flex-1 items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            aria-label="Kembali ke daftar member"
            className="-ml-1.5 grid size-11 shrink-0 place-items-center rounded-[12px] cursor-pointer hover:bg-[var(--in)] lg:hidden"
          >
            <ArrowLeft size={20} />
          </button>
          <Avatar member={member} large />
          <div className="min-w-0 flex-1">
            <h2 className="break-words text-[17px] font-bold leading-snug tracking-[-0.02em]">
              {member.name}
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
              <span className="mr-1 font-mono text-[12.5px] text-[var(--mut)]">{member.code}</span>
              <LevelMemberBadge level={member.level} />
              <StatusPill variant={member.isActive ? "success" : "neutral"}>
                {member.isActive ? "Aktif" : "Nonaktif"}
              </StatusPill>
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 max-sm:w-full sm:flex sm:flex-wrap">{actions}</div>
      </div>

      {/* pb-20: isi terakhir tetap bisa digulir ke atas tombol target yang melayang */}
      <div className="ghost-scroll @container min-h-0 flex-1 animate-in p-3 fade-in duration-200 motion-reduce:animate-none sm:p-4 lg:overflow-y-auto lg:overscroll-contain lg:pb-20">
        <dl className="grid grid-cols-3 gap-2 sm:gap-3">
          {(
            [
              ["Saldo poin", member.balance.toLocaleString("id-ID")],
              ["Transaksi", member.transactionCount.toLocaleString("id-ID")],
              ["Terakhir datang", lastVisit(member)],
            ] as const
          ).map(([label, value], i) => (
            <div
              key={label}
              className={`flex min-w-0 flex-col justify-between gap-1.5 rounded-[14px] p-3 ${
                i === 0 ? "bg-[var(--mint)]" : "bg-[var(--bg)]"
              }`}
            >
              <dt className="text-[12.5px] leading-tight text-[var(--mut)]">{label}</dt>
              <dd
                className={`font-bold leading-tight tracking-[-0.015em] tabular-nums ${
                  i === 2 ? "text-[14px]" : "text-[22px]"
                } ${i === 0 ? "text-[var(--brand)]" : ""}`}
              >
                {value}
              </dd>
            </div>
          ))}
        </dl>

        <div className="mt-2 grid gap-x-8 gap-y-3 @3xl:grid-cols-2">
          <dl className="divide-y divide-[var(--line)]">
            <DetailRow label="No. HP">{formatPhoneDisplay(member.phone)}</DetailRow>
            <DetailRow label="Email Google">{member.email ?? "—"}</DetailRow>
            <DetailRow label="Kategori">
              {member.segment ? SEGMENT_LABEL[member.segment] : "—"}
            </DetailRow>
            <DetailRow label="Pesan WhatsApp">
              {member.waOptIn ? "Bersedia" : "Tidak bersedia"}
            </DetailRow>
            <DetailRow label="Terdaftar">
              {formatTanggal(member.createdAt)} ({member.source === "SM" ? "di outlet" : "mandiri"})
            </DetailRow>
            <DetailRow label="Outlet">{member.branch?.name ?? "—"}</DetailRow>
          </dl>
          <section>
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-[14px] font-bold">Riwayat poin terakhir</h3>
              <Link
                href={`/admin/riwayat?${historyParams}`}
                className="py-2 text-[13px] font-semibold text-[var(--brand)] hover:underline"
              >
                Lihat semua
              </Link>
            </div>
            <RecentLedger key={version} code={member.code} brandId={brandId} branchId={branchId} />
          </section>
        </div>
      </div>
    </>
  );
}

function RecentLedger({
  code,
  brandId,
  branchId,
}: {
  code: string;
  brandId?: string;
  branchId?: string;
}) {
  const recent = useServerData(
    getLedgerList,
    { search: code, brandId, branchId, limit: 5 },
    "Gagal memuat riwayat poin"
  );
  if (recent.loading) return <ListSkeleton rows={3} />;
  if (!recent.data?.items.length) {
    return (
      <p className="py-3 text-[13px] text-[var(--mut)]">Belum ada riwayat poin di outlet ini.</p>
    );
  }
  return (
    <ul className="divide-y divide-[var(--line)]">
      {recent.data.items.map((it) => (
        <li key={it.id} className="flex items-center justify-between gap-3 py-2.5">
          <div className="min-w-0">
            <span className="block truncate font-semibold">
              {it.redemption?.reward.name ?? LEDGER_LABEL[it.type]}
            </span>
            <span className="text-[12px] text-[var(--mut)]">
              {formatTanggalWaktu(it.createdAt)}
            </span>
          </div>
          <b
            className={`tabular-nums ${
              it.points >= 0 ? "text-[var(--brand)]" : "text-[var(--bad)]"
            }`}
          >
            {it.points > 0 ? "+" : ""}
            {it.points.toLocaleString("id-ID")}
          </b>
        </li>
      ))}
    </ul>
  );
}

/** Kerangka dua panel selama sesi dimuat. */
function MemberSkeleton() {
  return (
    <div data-fill-screen className={splitClass}>
      <div className={`${panelClass} px-3`}>
        <ListSkeleton rows={8} />
      </div>
      <div className={`${panelClass} max-lg:hidden`} />
    </div>
  );
}

const LEDGER_LABEL = {
  EARN: "Belanja",
  BONUS: "Bonus daftar",
  REDEEM: "Tukar",
  ADJUST: "Koreksi",
} as const;

/** Pilihan di sini baru berlaku setelah tombol "Tampilkan" ditekan. */
function MemberFilterPanel({
  open,
  onClose,
  value,
  canFilterLevel,
  base,
  onApply,
}: {
  open: boolean;
  onClose: () => void;
  value: MemberFilter;
  canFilterLevel: boolean;
  base: { search: string; brandId?: string; branchId?: string };
  onApply: (next: MemberFilter) => void;
}) {
  const [draft, setDraft] = useState(value);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setDraft(value);
  }
  const [count, setCount] = useState<{ key: string; total: number } | null>(null);
  const key = JSON.stringify({ ...toParams(draft), ...base, limit: 1 });

  useEffect(() => {
    if (!open) return;
    let active = true;
    const timer = setTimeout(() => {
      getMembersList(JSON.parse(key))
        .then((res) => active && setCount({ key, total: res.totalCount }))
        .catch(() => {}); // jumlah hanya info; tombol tetap bisa dipakai
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, key]);

  return (
    <FilterOverlay
      open={open}
      onClose={onClose}
      onReset={() => setDraft(NO_FILTER)}
      onApply={() => onApply(draft)}
      total={count?.key === key ? count.total : null}
    >
      <div className="-mt-6">
        {canFilterLevel ? (
          <CheckGroup
            legend="Level"
            options={LEVEL_OPTIONS}
            value={draft.levels}
            onChange={(levels) => setDraft({ ...draft, levels })}
          />
        ) : (
          <div className="mt-6">
            <h3 className="text-[14px] font-bold">Level</h3>
            <p className="mt-1 text-[13px] text-[var(--mut)]">
              Pilih satu Brand dulu. Batas poin tiap level berbeda per Brand.
            </p>
          </div>
        )}
        <CheckGroup
          legend="Kunjungan"
          options={VISIT_OPTIONS}
          value={draft.visits}
          onChange={(visits) => setDraft({ ...draft, visits })}
        />
        <CheckGroup
          legend="Status"
          options={STATUS_OPTIONS}
          value={draft.statuses}
          onChange={(statuses) => setDraft({ ...draft, statuses })}
        />
      </div>
    </FilterOverlay>
  );
}

function AdminMemberContent() {
  const { data: session, status } = useSession();
  const searchParams = useSearchParams();
  const role = session?.user?.role;
  const isSM = role === "SM";

  const initialSearch = searchParams.get("search")?.trim() ?? "";
  const gm = useGmScope();

  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<MemberItem | null>(null);
  const [reloadSignal, setReloadSignal] = useState(0);
  const [detailOpen, setDetailOpen] = useState(false);

  if (status === "loading" && !role) {
    return (
      <div>
        <PageHeader title="Data member" subtitle="Memuat sesi..." />
        <MemberSkeleton />
      </div>
    );
  }

  if (gm?.showCards) return <GmScopeCards title="Data member" kind="member" />;

  // GM: semua outlet sekaligus, lihat saja + cetak kartu QR
  if (gm) {
    return (
      <div>
        <PageHeader title="Data member" subtitle="Lihat saja" />
        <MemberTableSection
          key={`${gm.brandId}-${gm.branchId}-${initialSearch}`}
          isSM={false}
          brandId={gm.brandId}
          branchId={gm.branchId}
          initialSearch={initialSearch}
        />
      </div>
    );
  }

  // SM: tetap langsung melihat data outletnya sendiri dengan hak kelola penuh
  return (
    <div>
      <PageHeader
        title="Data member"
        subtitle="Member yang terdaftar di outlet ini"
        actions={
          isSM ? (
            <button
              type="button"
              onClick={() => {
                setEditingMember(null);
                setFormModalOpen(true);
              }}
              className={`${btnPrimary} max-sm:w-full ${detailOpen ? "max-lg:hidden" : ""}`}
            >
              <UserPlus size={17} />
              Tambah member
            </button>
          ) : undefined
        }
      />

      <MemberTableSection
        key={initialSearch}
        isSM={isSM}
        userBranchId={session?.user?.branchId}
        initialSearch={initialSearch}
        externalReloadSignal={reloadSignal}
        onDetailChange={setDetailOpen}
        onEditMember={(member) => {
          setEditingMember(member);
          setFormModalOpen(true);
        }}
      />

      {formModalOpen && (
        <MemberFormModal
          initialData={editingMember}
          onClose={() => {
            setFormModalOpen(false);
            setEditingMember(null);
          }}
          onSuccess={() => setReloadSignal((n) => n + 1)}
        />
      )}
    </div>
  );
}

export default function AdminMemberPage() {
  return (
    <Suspense
      fallback={
        <div>
          <PageHeader title="Data member" subtitle="Memuat data member..." />
          <MemberSkeleton />
        </div>
      }
    >
      <AdminMemberContent />
    </Suspense>
  );
}
