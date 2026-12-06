"use client";

import { useState } from "react";
import { X, Gift, Save, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { RewardCategory, RewardKind } from "@prisma/client";
import { createReward, updateReward, RewardFormData } from "@/app/actions/reward";

interface RewardFormModalProps {
  brandId?: string;
  initialData?: {
    id: string;
    brandId?: string;
    name: string;
    description?: string | null;
    pointsCost: number;
    stock?: number | null;
    category?: RewardCategory | null;
    kind?: RewardKind;
    isBundleOption?: boolean;
    isRedeemableAlone?: boolean;
    isActive: boolean;
  } | null;
  onClose: () => void;
  onSuccess: () => void;
}

export function RewardFormModal({
  brandId,
  initialData,
  onClose,
  onSuccess,
}: RewardFormModalProps) {
  const isEditing = !!initialData?.id;
  const [name, setName] = useState(initialData?.name || "");
  const [description, setDescription] = useState(initialData?.description || "");
  const [pointsCostStr, setPointsCostStr] = useState(
    initialData?.pointsCost ? String(initialData.pointsCost) : "100"
  );
  const [kind, setKind] = useState<RewardKind>(initialData?.kind ?? "SINGLE");
  const [category, setCategory] = useState<RewardCategory | "">(
    initialData?.category ?? "DRINK"
  );
  const [isBundleOption, setIsBundleOption] = useState<boolean>(
    initialData?.isBundleOption ?? false
  );
  const [isRedeemableAlone, setIsRedeemableAlone] = useState<boolean>(
    initialData?.isRedeemableAlone ?? true
  );
  const [hasStockLimit, setHasStockLimit] = useState(
    initialData?.stock !== null && initialData?.stock !== undefined
  );
  const [stockStr, setStockStr] = useState(
    initialData?.stock !== null && initialData?.stock !== undefined
      ? String(initialData.stock)
      : "50"
  );
  const [isActive, setIsActive] = useState(initialData?.isActive ?? true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleKindChange(nextKind: RewardKind) {
    setKind(nextKind);
    if (nextKind === "MERCH") {
      setCategory("MERCH");
      setHasStockLimit(true);
      setIsBundleOption(false);
      setIsRedeemableAlone(true);
    } else if (nextKind === "BUNDLE") {
      setCategory("");
      setHasStockLimit(false);
      setIsBundleOption(false);
      setIsRedeemableAlone(true);
    } else if (category === "MERCH" || !category) {
      setCategory("DRINK");
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const pointsCost = parseInt(pointsCostStr.replace(/\D/g, ""), 10) || 0;
    if (pointsCost <= 0) {
      setError("Biaya poin harus lebih dari 0");
      setLoading(false);
      return;
    }

    const stock = hasStockLimit
      ? parseInt(stockStr.replace(/\D/g, ""), 10) || 0
      : null;

    if (kind === "MERCH" && stock === null) {
      setError("Reward Merchandise wajib memiliki batas stok");
      setLoading(false);
      return;
    }

    try {
      const data: RewardFormData = {
        brandId: initialData?.brandId ?? brandId,
        name: name.trim(),
        description: description.trim() || undefined,
        pointsCost,
        stock,
        kind,
        category: kind === "BUNDLE" ? null : category || null,
        isBundleOption: kind === "SINGLE" ? isBundleOption : false,
        isRedeemableAlone: kind === "SINGLE" ? isRedeemableAlone : true,
        isActive,
      };

      if (isEditing && initialData?.id) {
        await updateReward(initialData.id, data);
        toast.success(`Reward "${name}" berhasil diperbarui`);
      } else {
        await createReward(data);
        toast.success(`Reward baru "${name}" berhasil ditambahkan`);
      }

      onSuccess();
      onClose();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Gagal menyimpan reward";
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div
        className="bg-[var(--card)] rounded-[20px] max-w-md w-full overflow-hidden border border-[var(--line)] max-h-[92vh] overflow-y-auto"
        style={{ boxShadow: "var(--sh)" }}
      >
        {/* Header Modal */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--line)]">
          <div className="flex items-center gap-2">
            <Gift className="text-[var(--brand)]" size={20} />
            <h2 className="font-bold text-[var(--ink)]">
              {isEditing ? "Edit Katalog Reward" : "Tambah Reward Baru"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[var(--mut)] hover:text-[var(--ink)] rounded-lg cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 text-xs text-[var(--bad)] bg-[var(--badbg)] rounded-lg border border-[var(--bad)]/20">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[var(--mut)] uppercase tracking-wider mb-1">
              Nama Produk / Reward <span className="text-[var(--bad)]">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Coffee Milk (Reguler)"
              required
              autoFocus
              className="w-full px-3.5 py-2.5 rounded-[12px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] text-sm focus:outline-none focus:border-[var(--brand)]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[var(--mut)] uppercase tracking-wider mb-1">
                Jenis Reward
              </label>
              <select
                value={kind}
                onChange={(e) => handleKindChange(e.target.value as RewardKind)}
                className="w-full px-3 py-2.5 rounded-[12px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] text-sm"
              >
                <option value="SINGLE">Tunggal (SINGLE)</option>
                <option value="BUNDLE">Paket (BUNDLE)</option>
                <option value="MERCH">Merchandise (MERCH)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--mut)] uppercase tracking-wider mb-1">
                Kategori
              </label>
              <select
                value={kind === "BUNDLE" ? "" : category}
                disabled={kind === "BUNDLE"}
                onChange={(e) => setCategory(e.target.value as RewardCategory | "")}
                className="w-full px-3 py-2.5 rounded-[12px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] text-sm disabled:opacity-50"
              >
                {kind === "BUNDLE" ? (
                  <option value="">Paket (3 Slot)</option>
                ) : (
                  <>
                    <option value="DRINK">Minuman (DRINK)</option>
                    <option value="FOOD">Makanan (FOOD)</option>
                    <option value="SNACK">Snack (SNACK)</option>
                    <option value="MERCH">Merchandise (MERCH)</option>
                  </>
                )}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--mut)] uppercase tracking-wider mb-1">
              Deskripsi Singkat
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Contoh: Minuman reguler pilihan"
              rows={2}
              className="w-full px-3.5 py-2 rounded-[12px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] text-sm resize-none focus:outline-none focus:border-[var(--brand)]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--mut)] uppercase tracking-wider mb-1">
              Biaya Poin Penukaran <span className="text-[var(--bad)]">*</span>
            </label>
            <div className="relative">
              <input
                type="text"
                inputMode="numeric"
                value={pointsCostStr}
                onChange={(e) => setPointsCostStr(e.target.value.replace(/\D/g, ""))}
                placeholder="100"
                required
                className="w-full pl-3.5 pr-14 py-2.5 rounded-[12px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] text-sm font-mono font-bold focus:outline-none focus:border-[var(--brand)]"
              />
              <span className="absolute right-3.5 top-2.5 text-xs font-semibold text-[var(--mut)]">
                Poin
              </span>
            </div>
          </div>

          {kind === "SINGLE" && (
            <div className="pt-2 border-t border-[var(--line)] space-y-2.5">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isRedeemableAlone}
                  onChange={(e) => setIsRedeemableAlone(e.target.checked)}
                  className="h-4 w-4 rounded-sm accent-[var(--btn)]"
                />
                <span className="text-xs font-medium text-[var(--ink)]">
                  Bisa ditukar satuan
                </span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isBundleOption}
                  onChange={(e) => setIsBundleOption(e.target.checked)}
                  className="h-4 w-4 rounded-sm accent-[var(--btn)]"
                />
                <span className="text-xs font-medium text-[var(--ink)]">
                  Boleh dipilih sebagai isi Paket 1000 Poin (`isBundleOption`)
                </span>
              </label>
            </div>
          )}

          {/* Pengaturan Stok */}
          <div className="pt-2 border-t border-[var(--line)] space-y-3">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={hasStockLimit}
                disabled={kind === "MERCH"}
                onChange={(e) => setHasStockLimit(e.target.checked)}
                className="h-4 w-4 rounded-sm accent-[var(--btn)]"
              />
              <span className="text-xs font-medium text-[var(--ink)]">
                Batasi stok reward {kind === "MERCH" ? "(wajib untuk Merchandise)" : "(kuota terbatas)"}
              </span>
            </label>

            {hasStockLimit && (
              <div>
                <label className="block text-xs text-[var(--mut)] mb-1">
                  Jumlah Stok Tersedia:
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={stockStr}
                  onChange={(e) => setStockStr(e.target.value.replace(/\D/g, ""))}
                  placeholder="50"
                  required
                  className="w-32 px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] text-sm font-mono"
                />
              </div>
            )}
          </div>

          {/* Status Aktif */}
          <div>
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 rounded-sm accent-[var(--btn)]"
              />
              <span className="text-xs font-medium text-[var(--ink)]">
                Status Aktif (tampil di kasir &amp; portal member)
              </span>
            </label>
          </div>

          {/* Tombol Aksi */}
          <div className="flex justify-end gap-2 pt-4 border-t border-[var(--line)]">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="px-4 py-2 text-sm text-[var(--mut)] hover:text-[var(--ink)] rounded-[12px] border border-[var(--line)] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex items-center gap-2 px-5 py-2 bg-[var(--btn)] text-white text-sm font-semibold rounded-[12px] cursor-pointer disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  Menyimpan...
                </>
              ) : (
                <>
                  <Save size={16} />
                  {isEditing ? "Simpan Perubahan" : "Tambah Reward"}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
