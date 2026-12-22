"use client";

import { useState } from "react";
import { X, Gift, Save, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { MerchType, RewardCategory, RewardKind } from "@prisma/client";
import { createReward, updateReward, RewardFormData } from "@/app/actions/reward";
import {
  MERCH_TYPE_SECTIONS,
  REWARD_POINT_TIERS,
  RewardPointTier,
  isValidRewardPointTier,
} from "@/lib/reward-tiers";

interface BrandOption {
  id: string;
  slug: string;
  name: string;
  isActive: boolean;
}

interface RewardFormModalProps {
  brandId?: string;
  brands?: BrandOption[];
  initialData?: {
    id: string;
    brandId?: string;
    name: string;
    description?: string | null;
    pointsCost: number;
    stock?: number | null;
    category?: RewardCategory | null;
    kind?: RewardKind;
    merchType?: MerchType | null;
    isBundleOption?: boolean;
    isRedeemableAlone?: boolean;
    isActive: boolean;
  } | null;
  onClose: () => void;
  onSuccess: () => void;
}

export function RewardFormModal({
  brandId,
  brands = [],
  initialData,
  onClose,
  onSuccess,
}: RewardFormModalProps) {
  const isEditing = !!initialData?.id;
  const fallbackBrandId =
    brands.find((b) => b.isActive)?.id ?? brands[0]?.id ?? "";
  const resolvedInitialBrandId =
    initialData?.brandId ??
    (brandId && brandId !== "ALL" ? brandId : fallbackBrandId);

  const [selectedBrandId, setSelectedBrandId] = useState<string>(
    resolvedInitialBrandId
  );
  const [name, setName] = useState(initialData?.name || "");
  const [description, setDescription] = useState(initialData?.description || "");
  const [pointsCost, setPointsCost] = useState<RewardPointTier>(() => {
    if (initialData?.kind === "BUNDLE") return 1000;
    const initialCost = initialData?.pointsCost;
    return initialCost && isValidRewardPointTier(initialCost)
      ? initialCost
      : 100;
  });
  const [kind, setKind] = useState<RewardKind>(initialData?.kind ?? "SINGLE");
  const [category, setCategory] = useState<RewardCategory | "">(
    initialData?.category ?? "DRINK"
  );
  const [merchType, setMerchType] = useState<MerchType | "">(
    initialData?.merchType ??
      (initialData?.kind === "MERCH" || initialData?.category === "MERCH"
        ? "KAOS"
        : "")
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

  const showBrandSelect =
    !isEditing && brands.length > 0 && (!brandId || brandId === "ALL");

  const isMerch = kind === "MERCH" || category === "MERCH";

  function handleKindChange(nextKind: RewardKind) {
    setKind(nextKind);
    if (nextKind === "MERCH") {
      setCategory("MERCH");
      if (!merchType) {
        setMerchType("KAOS");
      }
      setHasStockLimit(true);
      setIsBundleOption(false);
      setIsRedeemableAlone(true);
    } else if (nextKind === "BUNDLE") {
      setCategory("");
      setMerchType("");
      setHasStockLimit(false);
      setIsBundleOption(false);
      setIsRedeemableAlone(true);
      setPointsCost(1000);
    } else if (category === "MERCH" || !category) {
      setCategory("DRINK");
      setMerchType("");
    }
  }

  function handleCategoryChange(nextCategory: RewardCategory | "") {
    setCategory(nextCategory);
    if (nextCategory === "MERCH") {
      if (!merchType) {
        setMerchType("KAOS");
      }
    } else if (kind !== "MERCH") {
      setMerchType("");
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    if (!selectedBrandId || selectedBrandId === "ALL") {
      setError("Pilih brand spesifik untuk reward ini");
      setLoading(false);
      return;
    }

    if (!isValidRewardPointTier(pointsCost)) {
      setError("Paket poin wajib 100, 500, atau 1000 poin");
      setLoading(false);
      return;
    }

    if (kind === "BUNDLE" && pointsCost !== 1000) {
      setError("Paket 1000 selalu bernilai 1.000 poin");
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

    if (isMerch && !merchType) {
      setError("Jenis merchandise wajib dipilih (Kaos, Topi, atau Tumbler)");
      setLoading(false);
      return;
    }

    try {
      const data: RewardFormData = {
        brandId: selectedBrandId,
        name: name.trim(),
        description: description.trim() || undefined,
        pointsCost,
        stock,
        kind,
        category: kind === "BUNDLE" ? null : category || null,
        merchType: isMerch ? (merchType as MerchType) : null,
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 min-[380px]:p-4 bg-black/60 backdrop-blur-xs">
      <div
        className="bg-[var(--card)] rounded-[20px] max-w-md w-full border border-[var(--line)] max-h-[92dvh] overflow-y-auto"
        style={{ boxShadow: "var(--sh)" }}
      >
        {/* Header Modal */}
        <div className="flex items-center justify-between gap-2 px-4 min-[380px]:px-6 py-3.5 border-b border-[var(--line)] sticky top-0 bg-[var(--card)] z-10">
          <div className="flex items-center gap-2 min-w-0">
            <Gift className="text-[var(--brand)] shrink-0" size={20} />
            <h2 className="font-bold text-[var(--ink)] truncate">
              {isEditing ? "Edit Katalog Reward" : "Tambah Reward Baru"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup form reward"
            className="w-10 h-10 min-w-[40px] min-h-[40px] flex items-center justify-center text-[var(--mut)] hover:text-[var(--ink)] hover:bg-[var(--in)] rounded-lg cursor-pointer shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-4 min-[380px]:p-6 space-y-4">
          {error && (
            <div className="p-3 text-xs text-[var(--bad)] bg-[var(--badbg)] rounded-lg border border-[var(--bad)]/20">
              {error}
            </div>
          )}

          {showBrandSelect && (
            <div>
              <label className="block text-xs font-semibold text-[var(--mut)] uppercase tracking-wider mb-1">
                Brand <span className="text-[var(--bad)]">*</span>
              </label>
              <select
                value={selectedBrandId}
                onChange={(e) => setSelectedBrandId(e.target.value)}
                required
                className="w-full px-3 py-2.5 rounded-[12px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] text-sm"
              >
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                    {b.isActive ? "" : " (Nonaktif)"}
                  </option>
                ))}
              </select>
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                onChange={(e) =>
                  handleCategoryChange(e.target.value as RewardCategory | "")
                }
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

          {isMerch && (
            <div>
              <label
                htmlFor="reward-merch-type"
                className="block text-xs font-semibold text-[var(--mut)] uppercase tracking-wider mb-1"
              >
                Jenis Merchandise <span className="text-[var(--bad)]">*</span>
              </label>
              <select
                id="reward-merch-type"
                value={merchType}
                onChange={(e) => setMerchType(e.target.value as MerchType | "")}
                required
                className="w-full px-3 py-2.5 rounded-[12px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] text-sm"
              >
                <option value="">Pilih jenis merchandise</option>
                {MERCH_TYPE_SECTIONS.map((sec) => (
                  <option key={sec.type} value={sec.type}>
                    {sec.label}
                  </option>
                ))}
              </select>
            </div>
          )}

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
            <label className="block text-xs font-semibold text-[var(--mut)] uppercase tracking-wider mb-1.5">
              Paket Biaya Poin <span className="text-[var(--bad)]">*</span>
            </label>
            <div className="grid grid-cols-1 min-[360px]:grid-cols-3 gap-2" role="radiogroup" aria-label="Paket Biaya Poin">
              {REWARD_POINT_TIERS.map((tier) => {
                const active = pointsCost === tier;
                const locked = kind === "BUNDLE";
                return (
                  <button
                    key={tier}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    disabled={locked}
                    onClick={() => setPointsCost(tier)}
                    className={`py-2.5 px-3 rounded-[12px] border text-sm font-bold tabular-nums transition-colors ${
                      active
                        ? "bg-[var(--btn)] text-white border-[var(--btn)]"
                        : "bg-[var(--in)] text-[var(--ink)] border-[var(--line)] hover:border-[var(--brand)]"
                    } ${locked ? "opacity-60 cursor-not-allowed" : "cursor-pointer"}`}
                  >
                    {tier} Poin
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-[var(--mut)] mt-1">
              {kind === "BUNDLE"
                ? "Paket 1000 selalu bernilai 1.000 poin"
                : "Nominal poin dikunci ke paket standar: 100, 500, atau 1000 poin."}
            </p>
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
                  Opsi pilihan isi Paket 1000 Poin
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
                Batasi stok reward{" "}
                {kind === "MERCH" ? "(wajib untuk Merchandise)" : "(kuota terbatas)"}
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
                  className="w-full min-[360px]:w-32 px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] text-sm font-mono"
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
          <div className="flex flex-wrap justify-end gap-2 pt-4 border-t border-[var(--line)]">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="min-h-[42px] px-4 py-2 text-sm text-[var(--mut)] hover:text-[var(--ink)] rounded-[12px] border border-[var(--line)] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={loading}
              className="min-h-[42px] flex items-center gap-2 px-5 py-2 bg-[var(--btn)] text-white text-sm font-semibold rounded-[12px] cursor-pointer disabled:opacity-50"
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
