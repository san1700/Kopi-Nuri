"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { MerchType, RewardCategory, RewardKind } from "@prisma/client";
import { createReward, updateReward, RewardFormData } from "@/app/actions/reward";
import { inputClass } from "@/components/ui/data-tools";
import { Overlay, btnPrimary, btnSecondary, useMountedOverlay } from "@/components/ui/overlay";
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
  const overlay = useMountedOverlay(onClose);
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
      overlay.onClose();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Gagal menyimpan reward";
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Overlay
      {...overlay}
      wide
      busy={loading}
      title={isEditing ? "Ubah reward" : "Tambah reward"}
      footer={
        <>
          <button
            type="button"
            className={btnSecondary}
            disabled={loading}
            onClick={overlay.onClose}
          >
            Batal
          </button>
          <button type="submit" form="form-reward" className={btnPrimary} disabled={loading}>
            {loading && <Loader2 size={16} className="animate-spin" />}
            {isEditing ? "Simpan perubahan" : "Tambah reward"}
          </button>
        </>
      }
    >
        <form id="form-reward" onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="rounded-[12px] bg-[var(--badbg)] px-3.5 py-2.5 text-[13px] font-semibold text-[var(--bad)]">
              {error}
            </div>
          )}

          {showBrandSelect && (
            <div>
              <label className="block mb-1.5 text-[13px] font-medium">
                Brand <span className="text-[var(--bad)]">*</span>
              </label>
              <select
                value={selectedBrandId}
                onChange={(e) => setSelectedBrandId(e.target.value)}
                required
                className={inputClass}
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
            <label className="block mb-1.5 text-[13px] font-medium">
              Nama Produk / Reward <span className="text-[var(--bad)]">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Coffee Milk (Reguler)"
              required
              autoFocus
              className={inputClass}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block mb-1.5 text-[13px] font-medium">
                Jenis Reward
              </label>
              <select
                value={kind}
                onChange={(e) => handleKindChange(e.target.value as RewardKind)}
                className={inputClass}
              >
                <option value="SINGLE">Satuan</option>
                <option value="BUNDLE">Paket</option>
                <option value="MERCH">Merchandise</option>
              </select>
            </div>

            <div>
              <label className="block mb-1.5 text-[13px] font-medium">
                Kategori
              </label>
              <select
                value={kind === "BUNDLE" ? "" : category}
                disabled={kind === "BUNDLE"}
                onChange={(e) =>
                  handleCategoryChange(e.target.value as RewardCategory | "")
                }
                className={inputClass}
              >
                {kind === "BUNDLE" ? (
                  <option value="">Paket (3 Slot)</option>
                ) : (
                  <>
                    <option value="DRINK">Minuman</option>
                    <option value="FOOD">Makanan</option>
                    <option value="SNACK">Snack</option>
                    <option value="MERCH">Merchandise</option>
                  </>
                )}
              </select>
            </div>
          </div>

          {isMerch && (
            <div>
              <label
                htmlFor="reward-merch-type"
                className="block mb-1.5 text-[13px] font-medium"
              >
                Jenis Merchandise <span className="text-[var(--bad)]">*</span>
              </label>
              <select
                id="reward-merch-type"
                value={merchType}
                onChange={(e) => setMerchType(e.target.value as MerchType | "")}
                required
                className={inputClass}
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
            <label className="block mb-1.5 text-[13px] font-medium">
              Deskripsi Singkat
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Contoh: Minuman reguler pilihan"
              rows={2}
              className={`${inputClass} resize-none py-2.5`}
            />
          </div>

          <div>
            <label className="block mb-1.5 text-[13px] font-medium">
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
            <p className="text-[12.5px] text-[var(--mut)] mt-1">
              {kind === "BUNDLE"
                ? "Paket 1000 selalu bernilai 1.000 poin"
                : "Nominal poin dikunci ke paket standar: 100, 500, atau 1000 poin."}
            </p>
          </div>

          {kind === "SINGLE" && (
            <div className="pt-2 border-t border-[var(--line)] space-y-2.5">
              <label className="flex min-h-[32px] items-center gap-3 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isRedeemableAlone}
                  onChange={(e) => setIsRedeemableAlone(e.target.checked)}
                  className="size-[18px] accent-[var(--brand)]"
                />
                <span className="text-[13.5px] text-[var(--ink)]">
                  Bisa ditukar satuan
                </span>
              </label>
              <label className="flex min-h-[32px] items-center gap-3 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isBundleOption}
                  onChange={(e) => setIsBundleOption(e.target.checked)}
                  className="size-[18px] accent-[var(--brand)]"
                />
                <span className="text-[13.5px] text-[var(--ink)]">
                  Opsi pilihan isi Paket 1000 Poin
                </span>
              </label>
            </div>
          )}

          {/* Pengaturan Stok */}
          <div className="pt-2 border-t border-[var(--line)] space-y-3">
            <label className="flex min-h-[32px] items-center gap-3 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={hasStockLimit}
                disabled={kind === "MERCH"}
                onChange={(e) => setHasStockLimit(e.target.checked)}
                className="size-[18px] accent-[var(--brand)]"
              />
              <span className="text-[13.5px] text-[var(--ink)]">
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
                  className={`${inputClass} min-[360px]:w-32 tabular-nums`}
                />
              </div>
            )}
          </div>

          {/* Status Aktif */}
          <div>
            <label className="flex min-h-[32px] items-center gap-3 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="size-[18px] accent-[var(--brand)]"
              />
              <span className="text-[13.5px] text-[var(--ink)]">
                Status Aktif (tampil di kasir &amp; portal member)
              </span>
            </label>
          </div>
        </form>
    </Overlay>
  );
}
