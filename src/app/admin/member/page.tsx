"use client";

import { Suspense, useState, useEffect, useCallback } from "react";
import { useSession } from "next-auth/react";
import { useSearchParams } from "next/navigation";
import {
  Users,
  UserPlus,
  QrCode,
  Edit,
  Power,
  ChevronLeft,
  ChevronRight,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { getMembersList, toggleMemberActive } from "@/app/actions/member";
import { MemberCardModal } from "@/components/member-card-modal";
import { MemberFormModal } from "@/components/member-form-modal";
import { GmDrilldownView } from "@/components/admin/gm-drilldown-view";
import { formatTanggal } from "@/lib/format";
import { formatPhoneDisplay } from "@/lib/phone";
import { MemberLevel } from "@/lib/points";
import { toast } from "sonner";
import {
  PageHeader,
  DataTable,
  StatusPill,
  EmptyState,
} from "@/components/ui/kopi-ui";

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

function levelVariant(level: MemberLevel) {
  if (level === "Platinum") return "success" as const;
  if (level === "Gold") return "warn" as const;
  return "neutral" as const;
}

function segmentLabel(seg: MemberItem["segment"]) {
  if (seg === "MAHASISWA") return "Mahasiswa";
  if (seg === "PELAJAR") return "Pelajar";
  if (seg === "PEKERJA") return "Pekerja";
  if (seg === "UMUM") return "Umum";
  return null;
}

function MemberTableSection({
  isSM,
  userBranchId,
  brandId,
  branchId,
  initialSearch = "",
  onTotalCountChange,
  externalReloadSignal,
  onEditMember,
}: {
  isSM: boolean;
  userBranchId?: string | null;
  brandId?: string;
  branchId?: string;
  initialSearch?: string;
  onTotalCountChange?: (count: number) => void;
  externalReloadSignal?: number;
  onEditMember?: (member: MemberItem) => void;
}) {
  const [members, setMembers] = useState<MemberItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(initialSearch);
  const [debouncedSearch, setDebouncedSearch] = useState(initialSearch);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [selectedForCard, setSelectedForCard] = useState<MemberItem | null>(
    null
  );
  const [togglingId, setTogglingId] = useState<string | null>(null);

  useEffect(() => {
    if (search === debouncedSearch) return;
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [search, debouncedSearch]);

  const loadData = useCallback(() => {
    let isMounted = true;
    getMembersList({
      search: debouncedSearch,
      page,
      limit: 10,
      brandId,
      branchId,
    })
      .then((res) => {
        if (isMounted) {
          setMembers(res.members as MemberItem[]);
          setTotalPages(res.totalPages);
          onTotalCountChange?.(res.totalCount);
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (isMounted) {
          const msg =
            err instanceof Error ? err.message : "Gagal memuat data member";
          toast.error(msg);
          setLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [debouncedSearch, page, brandId, branchId, onTotalCountChange]);

  useEffect(() => {
    return loadData();
  }, [loadData, externalReloadSignal]);

  async function handleToggleActive(member: MemberItem) {
    const actionName = member.isActive ? "menonaktifkan" : "mengaktifkan";
    if (
      !confirm(
        `Apakah Anda yakin ingin ${actionName} member ${member.name} (${member.code})?`
      )
    ) {
      return;
    }

    setTogglingId(member.id);
    try {
      const res = await toggleMemberActive(member.id);
      toast.success(
        `Member ${member.name} berhasil ${res.isActive ? "diaktifkan" : "dinonaktifkan"}`
      );
      loadData();
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Gagal mengubah status member";
      toast.error(msg);
    } finally {
      setTogglingId(null);
    }
  }

  return (
    <>
      {/* Pencarian & Segarkan */}
      <div
        className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 sm:px-5 sm:py-4 min-w-0"
        style={{ boxShadow: "var(--sh)" }}
      >
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama, kode (MBR-…), atau nomor HP"
            className="w-full sm:flex-1 sm:min-w-[200px] min-w-0 border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 min-h-[44px] sm:min-h-0 text-[14px] focus:outline-none focus:border-[var(--brand)]"
          />
          <button
            type="button"
            onClick={() => loadData()}
            disabled={loading}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 min-h-[44px] sm:min-h-0 text-[14px] font-semibold cursor-pointer disabled:opacity-50"
            style={{ boxShadow: "var(--sh)" }}
          >
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
            Segarkan
          </button>
        </div>
      </div>

      {/* Daftar Member (Kartu Mobile < 640px, Tabel Penuh >= 640px) */}
      <div
        className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 sm:px-5 sm:py-[18px] mt-3.5 sm:mt-4 min-w-0"
        style={{ boxShadow: "var(--sh)" }}
      >
        {loading ? (
          <div className="py-12 text-center text-[var(--mut)]">
            <Loader2
              size={24}
              className="animate-spin mx-auto mb-2 text-[var(--brand)]"
            />
            Memuat data member...
          </div>
        ) : (
          <>
            {/* Tampilan Kartu Mobile (< 640px) */}
            <div className="sm:hidden">
              {members.length === 0 ? (
                <EmptyState
                  icon={<Users size={24} />}
                  title="Belum ada member"
                  description={
                    isSM
                      ? "Klik “Tambah member baru” untuk mendaftarkan yang pertama."
                      : "Belum ada data member terdaftar di outlet ini."
                  }
                />
              ) : (
                <div className="space-y-3">
                  {members.map((m) => {
                    const seg = segmentLabel(m.segment);
                    const canManageBranch =
                      isSM && (!userBranchId || m.branch?.id === userBranchId);
                    return (
                      <div
                        key={m.id}
                        className="rounded-[16px] border border-[var(--line)] bg-[var(--in)]/45 p-3.5 space-y-3 min-w-0"
                      >
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono font-bold text-[12.5px] text-[var(--brand)]">
                                {m.code}
                              </span>
                              {seg && (
                                <StatusPill variant="neutral">{seg}</StatusPill>
                              )}
                            </div>
                            <h3 className="font-bold text-[15px] text-[var(--ink)] mt-1 leading-snug break-words">
                              {m.name}
                            </h3>
                            <div className="text-[12.5px] text-[var(--mut)] mt-0.5">
                              {formatPhoneDisplay(m.phone)}
                            </div>
                          </div>
                          <div className="shrink-0 flex flex-col items-end gap-1">
                            <StatusPill
                              variant={m.isActive ? "success" : "neutral"}
                            >
                              {m.isActive ? "Aktif" : "Nonaktif"}
                            </StatusPill>
                            <StatusPill variant={levelVariant(m.level)}>
                              {m.level}
                            </StatusPill>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5 pt-2.5 border-t border-[var(--line)]">
                          <div className="min-w-0">
                            <div className="text-[11px] text-[var(--mut)]">
                              Saldo Poin
                            </div>
                            <div className="text-[15px] font-bold text-[var(--ink)] tabular-nums">
                              {m.balance.toLocaleString("id-ID")} poin
                            </div>
                          </div>
                          <div className="min-w-0">
                            <div className="text-[11px] text-[var(--mut)]">
                              Terdaftar ({m.source === "SM" ? "Kasir" : "Mandiri"})
                            </div>
                            <div className="text-[12.5px] font-medium text-[var(--ink)]">
                              {formatTanggal(m.createdAt)}
                            </div>
                          </div>
                        </div>

                        <div className="pt-2.5 border-t border-[var(--line)] flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedForCard(m)}
                            className="flex-1 min-w-[110px] min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--card)] text-[var(--brand)] px-3 py-2 text-[12.5px] font-semibold cursor-pointer"
                          >
                            <QrCode size={15} />
                            Kartu QR
                          </button>
                          {canManageBranch ? (
                            <>
                              <button
                                type="button"
                                onClick={() => onEditMember?.(m)}
                                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] px-3 py-2 text-[12.5px] font-semibold cursor-pointer"
                              >
                                <Edit size={15} />
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleActive(m)}
                                disabled={togglingId === m.id}
                                className={`min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--card)] px-3 py-2 text-[12.5px] font-semibold cursor-pointer disabled:opacity-50 ${
                                  m.isActive
                                    ? "text-[var(--bad)]"
                                    : "text-[var(--brand)]"
                                }`}
                              >
                                <Power size={15} />
                                {m.isActive ? "Nonaktifkan" : "Aktifkan"}
                              </button>
                            </>
                          ) : isSM && m.branch?.name ? (
                            <span className="text-[11.5px] font-medium text-[var(--mut)]">
                              Outlet: {m.branch.name}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Tampilan Tabel Penuh (>= 640px) */}
            <div className="hidden sm:block">
              <DataTable
                columns={[
                  "Kode",
                  "Nama & kontak",
                  "Kategori",
                  "Saldo poin",
                  "Level",
                  "Sumber",
                  "Status",
                  "Terdaftar",
                  "Aksi",
                ]}
                isEmpty={members.length === 0}
                empty={
                  <EmptyState
                    icon={<Users size={24} />}
                    title="Belum ada member"
                    description={
                      isSM
                        ? "Klik “Tambah member baru” untuk mendaftarkan yang pertama."
                        : "Belum ada data member terdaftar di outlet ini."
                    }
                  />
                }
              >
                {members.map((m) => (
                  <tr
                    key={m.id}
                    className="hover:bg-[var(--bg)]/50 transition-colors"
                  >
                    <td className="px-3.5 py-3 font-mono font-bold text-[13px] text-[var(--brand)] whitespace-nowrap">
                      {m.code}
                    </td>
                    <td className="px-3.5 py-3">
                      <b className="text-[var(--ink)]">{m.name}</b>
                      <div className="text-[12.5px] text-[var(--mut)]">
                        {formatPhoneDisplay(m.phone)}
                      </div>
                    </td>
                    <td className="px-3.5 py-3 whitespace-nowrap">
                      {segmentLabel(m.segment) ? (
                        <StatusPill variant="neutral">
                          {segmentLabel(m.segment)}
                        </StatusPill>
                      ) : (
                        <span className="text-[13px] text-[var(--mut)]">—</span>
                      )}
                    </td>
                    <td className="px-3.5 py-3 font-bold text-[var(--ink)] whitespace-nowrap">
                      {m.balance.toLocaleString("id-ID")}
                    </td>
                    <td className="px-3.5 py-3">
                      <StatusPill variant={levelVariant(m.level)}>
                        {m.level}
                      </StatusPill>
                    </td>
                    <td className="px-3.5 py-3 text-[13px] text-[var(--mut)] whitespace-nowrap">
                      {m.source === "SM" ? "Kasir" : "Mandiri"}
                    </td>
                    <td className="px-3.5 py-3">
                      <StatusPill variant={m.isActive ? "success" : "neutral"}>
                        {m.isActive ? "Aktif" : "Nonaktif"}
                      </StatusPill>
                    </td>
                    <td className="px-3.5 py-3 text-[13px] text-[var(--mut)] whitespace-nowrap">
                      {formatTanggal(m.createdAt)}
                    </td>
                    <td className="px-3.5 py-3">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setSelectedForCard(m)}
                          className="p-2 rounded-[10px] text-[var(--mut)] hover:text-[var(--brand)] hover:bg-[var(--mint)] transition-colors cursor-pointer"
                          title="Lihat & Cetak Kartu QR"
                        >
                          <QrCode size={16} />
                        </button>
                        {isSM &&
                        (!userBranchId || m.branch?.id === userBranchId) ? (
                          <>
                            <button
                              type="button"
                              onClick={() => onEditMember?.(m)}
                              className="p-2 rounded-[10px] text-[var(--mut)] hover:text-[var(--ink)] hover:bg-[var(--bg)] transition-colors cursor-pointer"
                              title="Edit Data Member"
                            >
                              <Edit size={16} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleActive(m)}
                              disabled={togglingId === m.id}
                              className={`p-2 rounded-[10px] transition-colors cursor-pointer ${
                                m.isActive
                                  ? "text-[var(--mut)] hover:text-[var(--bad)] hover:bg-[var(--badbg)]"
                                  : "text-[var(--bad)] hover:text-[var(--brand)] hover:bg-[var(--mint)]"
                              }`}
                              title={
                                m.isActive
                                  ? "Nonaktifkan Member"
                                  : "Aktifkan Member"
                              }
                            >
                              <Power size={16} />
                            </button>
                          </>
                        ) : isSM && m.branch?.name ? (
                          <span
                            className="ml-1 text-[11px] font-medium text-[var(--mut)]"
                            title={`Terdaftar di ${m.branch.name}`}
                          >
                            ({m.branch.name})
                          </span>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </DataTable>
            </div>
          </>
        )}

        {/* Paginasi */}
        <div className="pt-4 mt-2 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-[var(--mut)]">
          <span>
            Menampilkan halaman <b className="text-[var(--ink)]">{page}</b> dari{" "}
            <b className="text-[var(--ink)]">{totalPages || 1}</b>
          </span>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1 || loading}
              className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-2.5 sm:p-2 inline-flex items-center justify-center border border-[var(--line)] rounded-[10px] bg-[var(--card)] text-[var(--ink)] disabled:opacity-40 cursor-pointer"
              aria-label="Halaman sebelumnya"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages || loading}
              className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-2.5 sm:p-2 inline-flex items-center justify-center border border-[var(--line)] rounded-[10px] bg-[var(--card)] text-[var(--ink)] disabled:opacity-40 cursor-pointer"
              aria-label="Halaman berikutnya"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </div>

      {selectedForCard && (
        <MemberCardModal
          member={selectedForCard}
          onClose={() => setSelectedForCard(null)}
        />
      )}
    </>
  );
}

function AdminMemberContent() {
  const { data: session, status } = useSession();
  const searchParams = useSearchParams();
  const role = session?.user?.role;
  const isSM = role === "SM";

  const initialSearch = searchParams.get("search")?.trim() ?? "";
  const rawBrandId = searchParams.get("brandId")?.trim() ?? "";
  const rawBranchId = searchParams.get("branchId")?.trim() ?? "";
  const initialBrandId = rawBrandId && rawBrandId !== "ALL" ? rawBrandId : null;
  const initialBranchId =
    rawBranchId && rawBranchId !== "ALL" ? rawBranchId : null;

  const [totalCount, setTotalCount] = useState(0);
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<MemberItem | null>(null);
  const [reloadSignal, setReloadSignal] = useState(0);

  if (status === "loading" && !role) {
    return (
      <div>
        <PageHeader title="Data member" subtitle="Memuat sesi..." />
        <div
          className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] py-14 text-center text-[var(--mut)]"
          style={{ boxShadow: "var(--sh)" }}
        >
          <Loader2
            size={24}
            className="animate-spin mx-auto mb-2 text-[var(--brand)]"
          />
          Memuat data member...
        </div>
      </div>
    );
  }

  // GM: 3-level drill-down Kartu Brand -> Kartu Outlet -> Total Member + Top 10 + Tabel Member (read-only + cetak QR)
  if (role === "GM") {
    return (
      <GmDrilldownView
        key={`${initialBrandId ?? ""}-${initialBranchId ?? ""}-${initialSearch}`}
        mode="member"
        pageTitle="Data member"
        initialBrandId={initialBrandId}
        initialBranchId={initialBranchId}
        renderOutletContent={({ brandId, branchId, isInitialDrilldown }) => {
          const effectiveSearch = isInitialDrilldown ? initialSearch : "";
          return (
            <MemberTableSection
              key={`${brandId}-${branchId}-${effectiveSearch}`}
              isSM={false}
              brandId={brandId}
              branchId={branchId}
              initialSearch={effectiveSearch}
            />
          );
        }}
      />
    );
  }

  // SM: tetap langsung melihat data outletnya sendiri dengan hak kelola penuh
  return (
    <div>
      <PageHeader
        title="Data member"
        subtitle={`${totalCount} member terdaftar di outlet`}
        actions={
          isSM ? (
            <button
              type="button"
              onClick={() => {
                setEditingMember(null);
                setFormModalOpen(true);
              }}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-[var(--btn)] text-white rounded-[12px] px-4 py-2.5 min-h-[44px] sm:min-h-0 text-[14px] font-semibold cursor-pointer hover:opacity-95 transition-opacity"
            >
              <UserPlus size={17} />
              Tambah member baru
            </button>
          ) : undefined
        }
      />

      <MemberTableSection
        key={initialSearch}
        isSM={isSM}
        userBranchId={session?.user?.branchId}
        initialSearch={initialSearch}
        onTotalCountChange={setTotalCount}
        externalReloadSignal={reloadSignal}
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
          <div
            className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] py-14 text-center text-[var(--mut)]"
            style={{ boxShadow: "var(--sh)" }}
          >
            <Loader2
              size={24}
              className="animate-spin mx-auto mb-2 text-[var(--brand)]"
            />
            Memuat data member...
          </div>
        </div>
      }
    >
      <AdminMemberContent />
    </Suspense>
  );
}
