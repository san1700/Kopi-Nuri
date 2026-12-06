"use client";

import { useState, useEffect, useCallback, useTransition } from "react";
import { PackageCheck, Save, Loader2, RefreshCw } from "lucide-react";
import { getOutletMerchStocks, updateOutletMerchStock } from "@/app/actions/reward";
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
  isActive: boolean;
  outletStock: number;
  hasOverride: boolean;
}

export default function AdminStokMerchPage() {
  const [role, setRole] = useState<string>("SM");
  const [branchId, setBranchId] = useState<string>("");
  const [branchName, setBranchName] = useState<string>("");
  const [brandName, setBrandName] = useState<string>("");
  const [branches, setBranches] = useState<
    Array<{ id: string; name: string; isActive: boolean }>
  >([]);
  const [items, setItems] = useState<MerchStockItem[]>([]);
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
        setBranchName(res.branch.name);
        setBrandName(res.branch.brandName);
        setBranches(res.branches);
        setItems(res.items);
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

  return (
    <div>
      <PageHeader
        title={`Stok merchandise — ${branchName || "Outlet"}`}
        subtitle={
          role === "GM"
            ? `Pantau stok merchandise per outlet (${brandName || "Brand"}). Pengelolaan stok dilakukan oleh Store Manager outlet.`
            : `Kelola ketersediaan stok merchandise fisik outlet Anda (${brandName || "Brand"}).`
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {role === "GM" && branches.length > 0 && (
              <select
                aria-label="Pilih Outlet"
                value={branchId}
                onChange={(e) => loadData(e.target.value)}
                className="border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] rounded-[12px] px-3 py-2 text-[13.5px] font-semibold"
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
              onClick={() => loadData(role === "GM" ? branchId : undefined)}
              disabled={loading}
              className="inline-flex items-center gap-2 border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px] font-semibold cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
              Segarkan
            </button>
          </div>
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
      ) : items.length === 0 ? (
        <div
          className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-6"
          style={{ boxShadow: "var(--sh)" }}
        >
          <EmptyState
            icon={<PackageCheck size={24} />}
            title="Belum ada item merchandise untuk brand ini"
            description="GM dapat menambahkan item reward bertipe MERCH di menu Katalog Reward."
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((it) => (
            <div
              key={it.rewardId}
              className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-5 flex flex-col justify-between gap-4"
              style={{ boxShadow: "var(--sh)" }}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="w-9 h-9 rounded-[11px] bg-[var(--in)] border border-[var(--line)] text-[var(--brand)] grid place-items-center">
                    <PackageCheck size={18} />
                  </span>
                  <StatusPill variant={it.isActive ? "success" : "neutral"}>
                    {it.isActive ? "Aktif di Katalog" : "Nonaktif"}
                  </StatusPill>
                </div>
                <h3 className="font-bold text-[15px] text-[var(--ink)] mt-3">{it.name}</h3>
                {it.description && (
                  <p className="text-[12.5px] text-[var(--mut)] mt-1">{it.description}</p>
                )}
                <b className="block text-[18px] font-extrabold text-[var(--brand)] mt-2">
                  {it.pointsCost.toLocaleString("id-ID")} poin
                </b>
              </div>

              {role === "SM" ? (
                <div className="pt-3 border-t border-[var(--line)] flex items-end gap-2">
                  <label className="flex-1 text-[12px] font-semibold text-[var(--mut)]">
                    Stok outlet ini
                    <input
                      type="number"
                      min={0}
                      value={drafts[it.rewardId] ?? String(it.outletStock)}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [it.rewardId]: e.target.value,
                        }))
                      }
                      className="mt-1 w-full border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[10px] px-3 py-2 text-[14px] font-mono font-bold"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleSave(it.rewardId)}
                    className="inline-flex items-center gap-1.5 bg-[var(--btn)] text-white rounded-[10px] px-3.5 py-2.5 text-[13px] font-semibold cursor-pointer disabled:opacity-50"
                  >
                    <Save size={15} />
                    Simpan
                  </button>
                </div>
              ) : (
                <div className="pt-3 border-t border-[var(--line)] flex items-center justify-between">
                  <div>
                    <span className="block text-[11.5px] font-semibold text-[var(--mut)]">
                      Stok outlet ini
                    </span>
                    <span className="font-mono text-[20px] font-extrabold text-[var(--ink)] tabular-nums">
                      {it.outletStock} pcs
                    </span>
                  </div>
                  <StatusPill variant="neutral">Lihat saja</StatusPill>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
