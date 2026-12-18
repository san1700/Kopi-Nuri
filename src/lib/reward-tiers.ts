import { MerchType, RewardCategory, RewardKind } from "@prisma/client";
import { z } from "zod";

export const REWARD_POINT_TIERS = [100, 500, 1000] as const;

export type RewardPointTier = (typeof REWARD_POINT_TIERS)[number];
export type RewardTierFilter = "ALL" | "100" | "500" | "1000";

export const MERCH_TYPES = ["KAOS", "TOPI", "TUMBLER"] as const;

export const BUNDLE_SLOT_LABELS: Record<string, string> = {
  DRINK: "Minuman",
  SNACK: "Snack",
  FOOD: "Makanan",
  MERCH: "Merchandise",
};

export const MERCH_TYPE_LABELS: Record<MerchType, string> = {
  KAOS: "Kaos",
  TOPI: "Topi",
  TUMBLER: "Tumbler",
};

export const MERCH_TYPE_SECTIONS: ReadonlyArray<{
  type: MerchType;
  label: string;
}> = MERCH_TYPES.map((type) => ({
  type,
  label: MERCH_TYPE_LABELS[type],
}));

export function formatMerchTypeLabel(
  merchType?: MerchType | null
): string | null {
  if (!merchType) return null;
  return MERCH_TYPE_LABELS[merchType] ?? null;
}

export interface MerchTypeAwareItem {
  merchType?: MerchType | null;
}

export interface MerchTypeGroup<T extends MerchTypeAwareItem> {
  type: MerchType;
  label: string;
  items: T[];
}

export function groupMerchItemsByType<T extends MerchTypeAwareItem>(
  items: readonly T[]
): {
  groups: MerchTypeGroup<T>[];
  uncategorized: T[];
} {
  const buckets = new Map<MerchType, T[]>(
    MERCH_TYPES.map((type) => [type, []])
  );
  const uncategorized: T[] = [];

  for (const item of items) {
    if (item.merchType && buckets.has(item.merchType)) {
      buckets.get(item.merchType)!.push(item);
    } else {
      uncategorized.push(item);
    }
  }

  return {
    groups: MERCH_TYPE_SECTIONS.map((sec) => ({
      type: sec.type,
      label: sec.label,
      items: buckets.get(sec.type) ?? [],
    })),
    uncategorized,
  };
}

export function isValidRewardPointTier(value: number): value is RewardPointTier {
  return (REWARD_POINT_TIERS as readonly number[]).includes(value);
}

export const RewardSchema = z
  .object({
    brandId: z.string().min(1, "Brand wajib dipilih").optional(),
    name: z.string().trim().min(2, "Nama reward minimal 2 karakter"),
    description: z.string().trim().optional(),
    pointsCost: z
      .number()
      .int("Biaya poin harus berupa bilangan bulat")
      .refine(isValidRewardPointTier, {
        message: "Paket poin wajib 100, 500, atau 1000 poin",
      }),
    stock: z
      .number()
      .int()
      .min(0, "Stok tidak boleh negatif")
      .nullable()
      .optional(),
    category: z.nativeEnum(RewardCategory).nullable().optional(),
    kind: z.nativeEnum(RewardKind).default("SINGLE"),
    merchType: z.nativeEnum(MerchType).nullable().optional(),
    isBundleOption: z.boolean().default(false),
    isRedeemableAlone: z.boolean().default(true),
    isActive: z.boolean().default(true),
  })
  .superRefine((val, ctx) => {
    const isMerch = val.kind === "MERCH" || val.category === "MERCH";
    if (isMerch && !val.merchType) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["merchType"],
        message: "Jenis merchandise wajib dipilih (Kaos, Topi, atau Tumbler)",
      });
    }
    if (val.kind === "BUNDLE" && val.pointsCost !== 1000) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["pointsCost"],
        message: "Paket 1000 selalu bernilai 1.000 poin",
      });
    }
  });

export type RewardFormData = z.infer<typeof RewardSchema>;

export interface PointTierAwareReward {
  pointsCost?: number;
  pointCost?: number;
}

export function getRewardPointCost(item: PointTierAwareReward): number {
  return item.pointsCost ?? item.pointCost ?? 0;
}

export function matchesRewardPointTier(
  item: PointTierAwareReward,
  tier: RewardTierFilter
): boolean {
  if (tier === "ALL") return true;
  return getRewardPointCost(item) === Number(tier);
}

export function filterRewardsByPointTier<T extends PointTierAwareReward>(
  rewards: readonly T[],
  tier: RewardTierFilter
): T[] {
  if (tier === "ALL") return [...rewards];
  const targetCost = Number(tier);
  return rewards.filter((item) => getRewardPointCost(item) === targetCost);
}

export function countRewardsByPointTier<T extends PointTierAwareReward>(
  rewards: readonly T[]
): Record<RewardTierFilter, number> {
  const counts: Record<RewardTierFilter, number> = {
    ALL: rewards.length,
    "100": 0,
    "500": 0,
    "1000": 0,
  };

  for (const item of rewards) {
    const cost = getRewardPointCost(item);
    if (cost === 100) counts["100"] += 1;
    else if (cost === 500) counts["500"] += 1;
    else if (cost === 1000) counts["1000"] += 1;
  }

  return counts;
}
