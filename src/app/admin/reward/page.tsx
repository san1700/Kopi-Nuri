"use client";

import { useState, useEffect, useCallback } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import {
  Gift,
  Plus,
  Edit,
  Power,
  Trash2,
  RefreshCw,
  ShieldAlert,
  Store,
} from "lucide-react";
import { MerchType, RewardCategory, RewardKind } from "@prisma/client";
import {
  getRewardsList,
  getBrandsForCatalog,
  toggleRewardActive,
  deleteReward,
} from "@/app/actions/reward";
import {
  RewardTierFilter,
  countRewardsByPointTier,
  filterRewardsByPointTier,
  formatMerchTypeLabel,
} from "@/lib/reward-tiers";
import { RewardFormModal } from "@/components/reward-form-modal";
import { ConfirmDialog, useLast } from "@/components/ui/overlay";
import { CardGridSkeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import {
  PageHeader,
  StatusPill,
  EmptyState,
  FilterChips,
} from "@/components/ui/kopi-ui";

interface BrandCatalogOption {
  id: string;
  slug: string;
  name: string;
  isActive: boolean;
}

interface RewardItem {
  id: string;
  brandId: string;
  brand?: { id: string; name: string; slug: string };
  name: string;
  description: string | null;
  pointsCost: number;
  stock: number | null;
  category: RewardCategory | null;
  kind: RewardKind;
  merchType: MerchType | null;
  isBundleOption: boolean;
  isRedeemableAlone: boolean;
  isActive: boolean;
  createdAt: Date | string;
  redemptionCount: number;
}

function formatCategoryBadge(r: RewardItem): string {
  if (r.kind === "BUNDLE") return "Paket 1000";
  if (r.kind === "MERCH" || r.category === "MERCH") {
    const merchLabel = formatMerchTypeLabel(r.merchType);
    return merchLabel ? `Merchandise · ${merchLabel}` : "Merchandise";
  }
  if (r.category === "DRINK") return "Minuman";
  if (r.category === "FOOD") return "Makanan";
  if (r.category === "SNACK") return "Snack";
  return "Tunggal";
}

export default function AdminRewardPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const isGM = session?.user?.role === "GM";

  const [brands, setBrands] = useState<BrandCatalogOption[]>([]);
  const [selectedBrandId, setSelectedBrandId] = useState<string>("ALL");
  const [rewards, setRewards] = useState<RewardItem[]>([]);
  const [filter, setFilter] = useState<RewardTierFilter>("ALL");
  const [loading, setLoading] = useState(true);
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingReward, setEditingReward] = useState<RewardItem | null>(null);
  const [actionId, setActionId] = useState<string | null>(null);

  useEffect(() => {
    if (status === "authenticated" && !isGM) {
      router.replace("/admin");
    }
  }, [status, isGM, router]);

  useEffect(() => {
    if (!isGM) return;
    let mounted = true;
    getBrandsForCatalog()
      .then((list) => {
        if (!mounted) return;
        setBrands(list);
      })
      .catch((err: unknown) => {
        if (mounted) {
          toast.error(err instanceof Error ? err.message : "Gagal memuat daftar brand");
        }
      });
    return () => {
      mounted = false;
    };
  }, [isGM]);

  const loadData = useCallback(() => {
    if (!isGM || !selectedBrandId) return () => {};
    let isMounted = true;
    getRewardsList(false, selectedBrandId)
      .then((data) => {
        if (isMounted) {
          setRewards(data as RewardItem[]);
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (isMounted) {
          const msg = err instanceof Error ? err.message : "Gagal memuat katalog reward";
          toast.error(msg);
          setLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [isGM, selectedBrandId]);

  useEffect(() => {
    return loadData();
  }, [loadData]);

  const [deleteTarget, setDeleteTarget] = useState<RewardItem | null>(null);
  const lastDelete = useLast(deleteTarget);

  async function handleToggle(reward: RewardItem) {
    setActionId(reward.id);
    try {
      const res = await toggleRewardActive(reward.id);
      toast.success(
        `Reward "${reward.name}" berhasil ${res.isActive ? "diaktifkan" : "dinonaktifkan"}`
      );
      loadData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Gagal mengubah status reward");
    } finally {
      setActionId(null);
    }
  }

  async function handleDelete(reward: RewardItem) {
    setActionId(reward.id);
    try {
      await deleteReward(reward.id);
      toast.success(`Reward "${reward.name}" berhasil dihapus`);
      setDeleteTarget(null);
      loadData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Gagal menghapus reward");
    } finally {
      setActionId(null);
    }
  }

  const tierCounts = countRewardsByPointTier(rewards);
  const filteredRewards = filterRewardsByPointTier(rewards, filter);

  if (status === "authenticated" && !isGM) {
    return (
      <div
        className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-10 text-center text-[var(--mut)]"
        style={{ boxShadow: "var(--sh)" }}
      >
        <ShieldAlert size={28} className="mx-auto mb-2 text-[var(--warn)]" />
        Halaman Katalog Reward hanya dapat diakses oleh General Manager (GM).
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Katalog reward & voucher"
        subtitle="Kelola reward lintas brand dengan paket 100, 500 & 1000 poin"
        actions={
          <>
            <select
              value={selectedBrandId}
              onChange={(e) => {
                setLoading(true);
                setSelectedBrandId(e.target.value);
              }}
              aria-label="Pilih Brand"
              className="w-full sm:w-auto max-w-full min-w-0 min-h-[44px] sm:min-h-0 border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px] font-semibold cursor-pointer"
              style={{ boxShadow: "var(--sh)" }}
            >
              <option value="ALL">Semua Brand</option>
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                  {b.isActive ? "" : " (Nonaktif)"}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                loadData();
              }}
              disabled={loading}
              className="flex-1 sm:flex-none min-w-[115px] inline-flex items-center justify-center gap-2 border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 min-h-[44px] sm:min-h-0 text-[14px] font-semibold cursor-pointer disabled:opacity-50"
              style={{ boxShadow: "var(--sh)" }}
            >
              <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
              Segarkan
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingReward(null);
                setFormModalOpen(true);
              }}
              disabled={brands.length === 0}
              className="flex-1 sm:flex-none min-w-[160px] inline-flex items-center justify-center gap-2 bg-[var(--btn)] text-white rounded-[12px] px-4 py-2.5 min-h-[44px] sm:min-h-0 text-[14px] font-semibold cursor-pointer hover:opacity-95 disabled:opacity-50"
            >
              <Plus size={17} />
              Tambah reward baru
            </button>
          </>
        }
      />

      <div className="mb-4">
        <FilterChips
          value={filter}
          onChange={setFilter}
          options={[
            { label: `Semua (${tierCounts.ALL})`, value: "ALL" },
            { label: `100 Poin (${tierCounts["100"]})`, value: "100" },
            { label: `500 Poin (${tierCounts["500"]})`, value: "500" },
            { label: `1000 Poin (${tierCounts["1000"]})`, value: "1000" },
          ]}
        />
      </div>

      {loading ? (
        <CardGridSkeleton />
      ) : filteredRewards.length === 0 ? (
        <div
          className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-6"
          style={{ boxShadow: "var(--sh)" }}
        >
          <EmptyState
            icon={<Gift size={24} />}
            title="Tidak ada reward pada paket poin ini"
            description="Ubah filter paket poin / brand atau tambahkan reward baru."
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredRewards.map((r) => (
            <div
              key={r.id}
              className={`bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 sm:px-5 sm:py-[18px] flex flex-col justify-between gap-4 min-w-0 transition-opacity ${
                r.isActive ? "" : "opacity-70"
              }`}
              style={{ boxShadow: "var(--sh)" }}
            >
              <div className="min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="w-9 h-9 rounded-[11px] bg-[var(--in)] border border-[var(--line)] text-[var(--brand)] grid place-items-center shrink-0">
                    <Gift size={18} />
                  </span>
                  <div className="flex items-center gap-1 flex-wrap justify-end">
                    <StatusPill variant={r.isActive ? "success" : "neutral"}>
                      {r.isActive ? "Aktif" : "Nonaktif"}
                    </StatusPill>
                  </div>
                </div>

                {selectedBrandId === "ALL" && r.brand?.name && (
                  <div className="mt-2.5">
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-[var(--brand)]/10 text-[var(--brand)] border border-[var(--brand)]/20">
                      <Store size={11} />
                      {r.brand.name}
                    </span>
                  </div>
                )}

                <div className="flex flex-wrap gap-1 mt-2">
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-[var(--in)] border border-[var(--line)] text-[var(--mut)]">
                    {formatCategoryBadge(r)}
                  </span>
                  {r.isBundleOption && (
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-[var(--mint)] text-[var(--brand)]">
                      Opsi Paket 1000
                    </span>
                  )}
                  {!r.isRedeemableAlone && (
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 border border-amber-500/20">
                      Khusus Paket
                    </span>
                  )}
                </div>

                <h3 className="font-bold text-[16px] tracking-[-0.015em] text-[var(--ink)] mt-3 leading-snug break-words">
                  {r.name}
                </h3>
                {r.description && (
                  <p className="text-[12.5px] font-normal text-[var(--mut)] mt-1 line-clamp-2">
                    {r.description}
                  </p>
                )}

                <b className="block text-[21px] font-bold tracking-[-0.02em] text-[var(--brand)] mt-2.5 tabular-nums">
                  {r.pointsCost.toLocaleString("id-ID")} poin
                </b>

                <div className="text-[12.5px] text-[var(--mut)] mt-1 flex flex-wrap items-center gap-1.5">
                  <span>
                    {r.stock !== null
                      ? r.stock > 0
                        ? `Stok ${r.stock}`
                        : "Stok habis"
                      : "Stok tak terbatas"}
                  </span>
                  <span>·</span>
                  <span>Ditukar {r.redemptionCount}x</span>
                </div>
              </div>

              <div className="pt-3 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => handleToggle(r)}
                  disabled={actionId === r.id}
                  className={`min-h-[40px] sm:min-h-0 inline-flex items-center gap-1.5 text-[12.5px] font-semibold px-3 py-2 sm:px-2.5 sm:py-1.5 rounded-[10px] cursor-pointer transition-colors ${
                    r.isActive
                      ? "text-[var(--mut)] hover:text-[var(--bad)] hover:bg-[var(--badbg)]"
                      : "text-[var(--brand)] hover:bg-[var(--mint)]"
                  }`}
                >
                  <Power size={14} />
                  {r.isActive ? "Nonaktifkan" : "Aktifkan"}
                </button>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingReward(r);
                      setFormModalOpen(true);
                    }}
                    className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-2.5 sm:p-2 inline-flex items-center justify-center rounded-[10px] text-[var(--mut)] hover:text-[var(--ink)] hover:bg-[var(--bg)] cursor-pointer"
                    title="Edit Reward"
                    aria-label={`Edit ${r.name}`}
                  >
                    <Edit size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(r)}
                    disabled={actionId === r.id}
                    className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-2.5 sm:p-2 inline-flex items-center justify-center rounded-[10px] text-[var(--mut)] hover:text-[var(--bad)] hover:bg-[var(--badbg)] cursor-pointer"
                    title="Hapus Reward"
                    aria-label={`Hapus ${r.name}`}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && handleDelete(deleteTarget)}
        busy={deleteTarget !== null && actionId === deleteTarget.id}
        danger
        title={`Hapus ${lastDelete?.name}?`}
        description="Reward hilang dari katalog dan tidak bisa dikembalikan."
        confirmLabel="Ya, hapus"
      />

      {formModalOpen && (
        <RewardFormModal
          brandId={selectedBrandId}
          brands={brands}
          initialData={editingReward}
          onClose={() => {
            setFormModalOpen(false);
            setEditingReward(null);
          }}
          onSuccess={loadData}
        />
      )}
    </div>
  );
}
