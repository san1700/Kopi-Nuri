"use client";

import { useState, useEffect, useCallback, useTransition, type ReactNode } from "react";
import { MerchType } from "@prisma/client";
import {
  PackageCheck,
  Save,
  Loader2,
  RefreshCw,
  Shirt,
  Tag,
  CupSoda,
} from "lucide-react";
import { getOutletMerchStocks, updateOutletMerchStock } from "@/app/actions/reward";
import {
  MERCH_TYPE_LABELS,
  groupMerchItemsByType,
  type MerchTypeGroup,
} from "@/lib/reward-tiers";
import { toast } from "sonner";
import {
  PageHeader,
  StatusPill,
  EmptyState,
} from "@/components/ui/kopi-ui";

interface MerchStockItem {
  rewardId: string;
  name: string;
  description: string | null;
  pointsCost: number;
  merchType: MerchType | null;
  isActive: boolean;
  outletStock: number;
  hasOverride: boolean;
}

const SECTION_ICONS: Record<MerchType, ReactNode> = {
  KAOS: <Shirt size={18} />,
  TOPI: <Tag size={18} />,
  TUMBLER: <CupSoda size={18} />,
};

interface MerchStockCardProps {
  item: MerchStockItem;
  icon: ReactNode;
  typeLabel?: string;
  role: string;
  draftValue: string;
  isPending: boolean;
  onDraftChange: (rewardId: string, val: string) => void;
  onSave: (rewardId: string) => void;
}

function MerchStockCard({
  item,
  icon,
  typeLabel,
  role,
  draftValue,
  isPending,
  onDraftChange,
  onSave,
}: MerchStockCardProps) {
  return (
    <div
      className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 sm:p-5 flex flex-col justify-between gap-4 min-w-0"
      style={{ boxShadow: "var(--sh)" }}
    >
      <div className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-9 h-9 rounded-[11px] bg-[var(--in)] border border-[var(--line)] text-[var(--brand)] grid place-items-center shrink-0">
              {icon}
            </span>
            {typeLabel && (
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-[var(--in)] border border-[var(--line)] text-[var(--mut)]">
                {typeLabel}
              </span>
            )}
          </div>
          <StatusPill variant={item.isActive ? "success" : "neutral"}>
            {item.isActive ? "Aktif di Katalog" : "Nonaktif"}
          </StatusPill>
        </div>
        <h3 className="font-bold text-[16px] tracking-[-0.015em] text-[var(--ink)] mt-3 break-words">
          {item.name}
        </h3>
        {item.description && (
          <p className="text-[12.5px] font-normal text-[var(--mut)] mt-1">
            {item.description}
          </p>
        )}
        <b className="block text-[21px] font-bold tracking-[-0.02em] text-[var(--brand)] mt-2 tabular-nums">
          {item.pointsCost.toLocaleString("id-ID")} poin
        </b>
      </div>

      {role === "SM" ? (
        <div className="pt-3 border-t border-[var(--line)] flex flex-col min-[360px]:flex-row min-[360px]:items-end gap-2.5 min-w-0">
          <label className="flex-1 min-w-0 text-[12px] font-semibold text-[var(--mut)]">
            Stok outlet ini
            <input
              type="number"
              min={0}
              value={draftValue}
              onChange={(e) => onDraftChange(item.rewardId, e.target.value)}
              className="mt-1 w-full min-w-0 min-h-[44px] sm:min-h-0 border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[10px] px-3 py-2 text-[14px] font-mono font-bold"
            />
          </label>
          <button
            type="button"
            disabled={isPending}
            onClick={() => onSave(item.rewardId)}
            className="w-full min-[360px]:w-auto shrink-0 min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 bg-[var(--btn)] text-white rounded-[10px] px-4 py-2.5 text-[13px] font-semibold cursor-pointer disabled:opacity-50"
          >
            <Save size={15} />
            Simpan
          </button>
        </div>
      ) : (
        <div className="pt-3 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="block text-[11.5px] font-semibold text-[var(--mut)]">
              Stok outlet ini
            </span>
            <span className="font-mono text-[21px] font-bold text-[var(--ink)] tabular-nums">
              {item.outletStock} pcs
            </span>
          </div>
          <StatusPill variant="neutral">Lihat saja</StatusPill>
        </div>
      )}
    </div>
  );
}

export default function AdminStokMerchPage() {
  const [role, setRole] = useState<string>("SM");
  const [branchId, setBranchId] = useState<string>("");
  const [branches, setBranches] = useState<
    Array<{ id: string; name: string; isActive: boolean }>
  >([]);
  const [groups, setGroups] = useState<MerchTypeGroup<MerchStockItem>[]>([]);
  const [uncategorized, setUncategorized] = useState<MerchStockItem[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [isPending, startTransition] = useTransition();

  const loadData = useCallback((targetBranchId?: string) => {
    let mounted = true;
    getOutletMerchStocks(targetBranchId)
      .then((res) => {
        if (!mounted) return;
        setRole(res.role);
        setBranchId(res.branch.id);
        setBranches(res.branches);
        const grouped = res.groups
          ? { groups: res.groups, uncategorized: res.uncategorized ?? [] }
          : groupMerchItemsByType(res.items);
        setGroups(grouped.groups);
        setUncategorized(grouped.uncategorized);

        const initDrafts: Record<string, string> = {};
        for (const it of res.items) {
          initDrafts[it.rewardId] = String(it.outletStock);
        }
        setDrafts(initDrafts);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!mounted) return;
        toast.error(err instanceof Error ? err.message : "Gagal memuat stok merchandise");
        setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    return loadData();
  }, [loadData]);

  function handleDraftChange(rewardId: string, val: string) {
    setDrafts((prev) => ({
      ...prev,
      [rewardId]: val,
    }));
  }

  function handleSave(rewardId: string) {
    const val = parseInt((drafts[rewardId] ?? "0").replace(/\D/g, ""), 10);
    if (isNaN(val) || val < 0) {
      toast.error("Stok harus angka >= 0");
      return;
    }

    startTransition(async () => {
      try {
        await updateOutletMerchStock({
          rewardId,
          branchId: role === "GM" ? branchId : undefined,
          stock: val,
        });
        toast.success("Stok merchandise outlet diperbarui");
        loadData(role === "GM" ? branchId : undefined);
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : "Gagal menyimpan stok");
      }
    });
  }

  const displayGroups =
    groups.length > 0 ? groups : groupMerchItemsByType<MerchStockItem>([]).groups;

  return (
    <div>
      <PageHeader
        title="Stok merchandise"
        subtitle={
          role === "GM"
            ? "Pantau stok Kaos, Topi, dan Tumbler per outlet (lihat saja)"
            : "Kelola ketersediaan stok Kaos, Topi, dan Tumbler outlet"
        }
        actions={
          <>
            {role === "GM" && branches.length > 0 && (
              <select
                aria-label="Pilih Outlet"
                value={branchId}
                onChange={(e) => {
                  setLoading(true);
                  loadData(e.target.value);
                }}
                className="w-full sm:w-auto max-w-full min-w-0 min-h-[44px] sm:min-h-0 border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[13.5px] font-semibold cursor-pointer"
                style={{ boxShadow: "var(--sh)" }}
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} {b.isActive ? "" : "(Nonaktif)"}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                loadData(role === "GM" ? branchId : undefined);
              }}
              disabled={loading}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 min-h-[44px] sm:min-h-0 text-[14px] font-semibold cursor-pointer disabled:opacity-50"
              style={{ boxShadow: "var(--sh)" }}
            >
              <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
              Segarkan
            </button>
          </>
        }
      />

      {loading ? (
        <div
          className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-12 text-center text-[var(--mut)]"
          style={{ boxShadow: "var(--sh)" }}
        >
          <Loader2 size={24} className="animate-spin mx-auto mb-2 text-[var(--brand)]" />
          Memuat daftar merchandise...
        </div>
      ) : (
        <div className="space-y-8">
          {displayGroups.map((group) => (
            <section
              key={group.type}
              aria-labelledby={`merch-group-${group.type.toLowerCase()}`}
              className="space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-[10px] bg-[var(--mint)] text-[var(--brand)] grid place-items-center shrink-0">
                    {SECTION_ICONS[group.type]}
                  </span>
                  <h2
                    id={`merch-group-${group.type.toLowerCase()}`}
                    className="text-[17px] font-bold tracking-[-0.015em] text-[var(--ink)]"
                  >
                    {group.label}
                  </h2>
                </div>
                <StatusPill variant={group.items.length > 0 ? "success" : "neutral"}>
                  {group.items.length} item
                </StatusPill>
              </div>

              {group.items.length === 0 ? (
                <div
                  className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-5"
                  style={{ boxShadow: "var(--sh)" }}
                >
                  <EmptyState
                    icon={SECTION_ICONS[group.type]}
                    title={`Belum ada item ${group.label}`}
                    description={`GM dapat menambahkan varian ${group.label} pada menu Katalog Reward.`}
                  />
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {group.items.map((it) => (
                    <MerchStockCard
                      key={it.rewardId}
                      item={it}
                      icon={SECTION_ICONS[group.type]}
                      typeLabel={MERCH_TYPE_LABELS[group.type]}
                      role={role}
                      draftValue={drafts[it.rewardId] ?? String(it.outletStock)}
                      isPending={isPending}
                      onDraftChange={handleDraftChange}
                      onSave={handleSave}
                    />
                  ))}
                </div>
              )}
            </section>
          ))}

          {uncategorized.length > 0 && (
            <section aria-labelledby="merch-group-lainnya" className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-[10px] bg-[var(--in)] border border-[var(--line)] text-[var(--mut)] grid place-items-center shrink-0">
                    <PackageCheck size={18} />
                  </span>
                  <h2
                    id="merch-group-lainnya"
                    className="text-[17px] font-bold tracking-[-0.015em] text-[var(--ink)]"
                  >
                    Merchandise Lainnya
                  </h2>
                </div>
                <StatusPill variant="neutral">
                  {uncategorized.length} item
                </StatusPill>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {uncategorized.map((it) => (
                  <MerchStockCard
                    key={it.rewardId}
                    item={it}
                    icon={<PackageCheck size={18} />}
                    role={role}
                    draftValue={drafts[it.rewardId] ?? String(it.outletStock)}
                    isPending={isPending}
                    onDraftChange={handleDraftChange}
                    onSave={handleSave}
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
