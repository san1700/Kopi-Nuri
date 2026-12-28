import { MerchType, PrismaClient, RewardCategory, RewardKind } from "@prisma/client";

export interface OfficialRewardSeedItem {
  name: string;
  description: string;
  pointsCost: 100 | 500 | 1000;
  stock: number | null;
  category: RewardCategory | null;
  kind: RewardKind;
  merchType?: MerchType | null;
  isBundleOption: boolean;
  isRedeemableAlone: boolean;
  isActive: boolean;
}

export const OFFICIAL_KOPI_NURI_REWARDS: readonly OfficialRewardSeedItem[] = [
  // 100 poin SINGLE DRINK
  { name: "Coffee Milk", description: "Minuman reguler — Coffee Milk", pointsCost: 100, stock: null, category: "DRINK", kind: "SINGLE", isBundleOption: false, isRedeemableAlone: true, isActive: true },
  { name: "Mineral Water", description: "Minuman reguler — Mineral Water", pointsCost: 100, stock: null, category: "DRINK", kind: "SINGLE", isBundleOption: true, isRedeemableAlone: true, isActive: true },
  { name: "Tea Original", description: "Minuman reguler — Tea Original", pointsCost: 100, stock: null, category: "DRINK", kind: "SINGLE", isBundleOption: false, isRedeemableAlone: true, isActive: true },
  // 500 poin SINGLE
  { name: "Coffee Hazelnut", description: "Minuman reguler — Coffee Hazelnut", pointsCost: 500, stock: null, category: "DRINK", kind: "SINGLE", isBundleOption: true, isRedeemableAlone: true, isActive: true },
  { name: "Coffee Caramel", description: "Minuman reguler — Coffee Caramel", pointsCost: 500, stock: null, category: "DRINK", kind: "SINGLE", isBundleOption: true, isRedeemableAlone: true, isActive: true },
  { name: "Matcha", description: "Minuman reguler — Matcha", pointsCost: 500, stock: null, category: "DRINK", kind: "SINGLE", isBundleOption: true, isRedeemableAlone: true, isActive: true },
  { name: "Mie Goreng", description: "Makanan — Mie Goreng", pointsCost: 500, stock: null, category: "FOOD", kind: "SINGLE", isBundleOption: false, isRedeemableAlone: true, isActive: true },
  { name: "Mie Rebus", description: "Makanan — Mie Rebus", pointsCost: 500, stock: null, category: "FOOD", kind: "SINGLE", isBundleOption: false, isRedeemableAlone: true, isActive: true },
  { name: "Tahu Cabe Garam", description: "Snack — Tahu Cabe Garam", pointsCost: 500, stock: null, category: "SNACK", kind: "SINGLE", isBundleOption: true, isRedeemableAlone: true, isActive: true },
  // 1000 poin opsi Paket 1000 Poin (isBundleOption = true, isRedeemableAlone = false)
  { name: "Mendoan", description: "Snack — Mendoan (pilihan Paket 1000 Poin)", pointsCost: 1000, stock: null, category: "SNACK", kind: "SINGLE", isBundleOption: true, isRedeemableAlone: false, isActive: true },
  { name: "French Fries", description: "Snack — French Fries (pilihan Paket 1000 Poin)", pointsCost: 1000, stock: null, category: "SNACK", kind: "SINGLE", isBundleOption: true, isRedeemableAlone: false, isActive: true },
  { name: "Pisang Goreng Ori", description: "Snack — Pisang Goreng Ori (pilihan Paket 1000 Poin)", pointsCost: 1000, stock: null, category: "SNACK", kind: "SINGLE", isBundleOption: true, isRedeemableAlone: false, isActive: true },
  { name: "Dimsum", description: "Snack — Dimsum (pilihan Paket 1000 Poin)", pointsCost: 1000, stock: null, category: "SNACK", kind: "SINGLE", isBundleOption: true, isRedeemableAlone: false, isActive: true },
  { name: "Chicken Katsu Black Pepper", description: "Makanan — Chicken Katsu Black Pepper (pilihan Paket 1000 Poin)", pointsCost: 1000, stock: null, category: "FOOD", kind: "SINGLE", isBundleOption: true, isRedeemableAlone: false, isActive: true },
  { name: "Chicken Katsu Matah", description: "Makanan — Chicken Katsu Matah (pilihan Paket 1000 Poin)", pointsCost: 1000, stock: null, category: "FOOD", kind: "SINGLE", isBundleOption: true, isRedeemableAlone: false, isActive: true },
  { name: "Nasi Goreng Nuri", description: "Makanan — Nasi Goreng Nuri (pilihan Paket 1000 Poin)", pointsCost: 1000, stock: null, category: "FOOD", kind: "SINGLE", isBundleOption: true, isRedeemableAlone: false, isActive: true },
  // 1000 poin BUNDLE & MERCH (Kaos, Topi, Tumbler)
  { name: "Paket 1000 Poin", description: "Pilih tepat 1 Minuman + 1 Snack + 1 Makanan", pointsCost: 1000, stock: null, category: null, kind: "BUNDLE", isBundleOption: false, isRedeemableAlone: true, isActive: true },
  { name: "Kaos Kopi Nuri", description: "Merchandise resmi — Kaos Kopi Nuri", pointsCost: 1000, stock: 0, category: "MERCH", kind: "MERCH", merchType: "KAOS", isBundleOption: false, isRedeemableAlone: true, isActive: true },
  { name: "Topi Kopi Nuri", description: "Merchandise resmi — Topi Kopi Nuri", pointsCost: 500, stock: 0, category: "MERCH", kind: "MERCH", merchType: "TOPI", isBundleOption: false, isRedeemableAlone: true, isActive: true },
  { name: "Tumbler Kopi Nuri", description: "Merchandise resmi — Tumbler Kopi Nuri", pointsCost: 1000, stock: 0, category: "MERCH", kind: "MERCH", merchType: "TUMBLER", isBundleOption: false, isRedeemableAlone: true, isActive: true },
];

export async function ensureOfficialKopiNuriRewards(
  prisma: PrismaClient,
  brandId: string
) {
  for (const r of OFFICIAL_KOPI_NURI_REWARDS) {
    const payload = {
      ...r,
      merchType: r.merchType ?? null,
      brandId,
    };
    const existing = await prisma.reward.findFirst({
      where: { brandId, name: r.name },
      select: { id: true },
    });
    if (existing) {
      await prisma.reward.update({
        where: { id: existing.id },
        data: payload,
      });
    } else {
      await prisma.reward.create({ data: payload });
    }
  }
}

export const OFFICIAL_BRANDS = [
  {
    id: "brand-kopi-nuri",
    slug: "kopi-nuri-indonesia",
    name: "Kopi Nuri Indonesia",
    logoUrl: "/logo.png",
    primaryColor: "#1F5C2E",
    isActive: true,
    waProvider: "gateway",
    waBaseUrl: "https://eatoreh-api.alifauzan.my.id/api/v1",
    waTemplateComeback: "comeback_template",
    waDryRun: true,
    outlets: [
      { id: "branch-pusat", slug: "kopi-nuri-concat", name: "Kopi Nuri Concat", isActive: true },
      { id: "branch-kopi-nuri-seturan", slug: "kopi-nuri-seturan", name: "Kopi Nuri Seturan", isActive: false },
      { id: "branch-kopi-nuri-isi", slug: "kopi-nuri-isi", name: "Kopi Nuri Isi", isActive: false },
      { id: "branch-kopi-nuri-sukoharjo", slug: "kopi-nuri-sukoharjo", name: "Kopi Nuri Sukoharjo", isActive: false },
      { id: "branch-kopi-nuri-ums", slug: "kopi-nuri-ums", name: "Kopi Nuri UMS", isActive: false },
      { id: "branch-kopi-nuri-semarang", slug: "kopi-nuri-semarang", name: "Kopi Nuri Semarang", isActive: false },
      { id: "branch-kopi-nuri-malang", slug: "kopi-nuri-malang", name: "Kopi Nuri Malang", isActive: false },
    ],
  },
  {
    id: "brand-bento-kopi",
    slug: "bento-kopi-indonesia",
    name: "Bento Kopi Indonesia",
    logoUrl: "/logos/bento-kopi.png",
    primaryColor: "#0B6B38",
    isActive: false,
    waProvider: "gateway",
    waBaseUrl: null,
    waTemplateComeback: "comeback_template",
    waDryRun: true,
    outlets: [
      { id: "branch-bento-kopi-nologaten", slug: "bento-kopi-nologaten", name: "Bento Kopi Nologaten", isActive: false },
      { id: "branch-bento-kopi-jakal", slug: "bento-kopi-jakal", name: "Bento Kopi Jakal", isActive: false },
      { id: "branch-bento-kopi-sorowajan", slug: "bento-kopi-sorowajan", name: "Bento Kopi Sorowajan", isActive: false },
      { id: "branch-bento-kopi-umy", slug: "bento-kopi-umy", name: "Bento Kopi UMY", isActive: false },
      { id: "branch-bento-kopi-godean", slug: "bento-kopi-godean", name: "Bento Kopi Godean", isActive: false },
      { id: "branch-bento-kopi-bantul", slug: "bento-kopi-bantul", name: "Bento Kopi Bantul", isActive: false },
    ],
  },
  {
    id: "brand-bento-kopi-plus",
    slug: "bento-kopi-plus",
    name: "Bento Kopi Plus",
    logoUrl: "/logos/bento-kopi-plus.png",
    primaryColor: "#0B6B38",
    isActive: false,
    waProvider: "gateway",
    waBaseUrl: null,
    waTemplateComeback: "comeback_template",
    waDryRun: true,
    outlets: [
      { id: "branch-bento-plus-klojen", slug: "bento-kopi-plus-klojen-malang", name: "Bento Kopi Plus Klojen Malang", isActive: false },
    ],
  },
  {
    id: "brand-koat-kopi",
    slug: "koat-kopi",
    name: "Koat Kopi",
    logoUrl: "/logos/koat-kopi.png",
    primaryColor: "#0052C2",
    isActive: false,
    waProvider: "gateway",
    waBaseUrl: null,
    waTemplateComeback: "comeback_template",
    waDryRun: true,
    outlets: [
      { id: "branch-koat-kopi-uin-malang", slug: "koat-kopi-uin-malang", name: "Koat Kopi UIN Malang", isActive: false },
    ],
  },
  {
    id: "brand-koat-coffee",
    slug: "koat-coffee",
    name: "Koat Coffee",
    logoUrl: "/logos/koat-coffee.png",
    primaryColor: "#FF5A00",
    isActive: false,
    waProvider: "gateway",
    waBaseUrl: null,
    waTemplateComeback: "comeback_template",
    waDryRun: true,
    outlets: [
      { id: "branch-koat-coffee-sawojajar", slug: "koat-coffee-sawojajar", name: "Koat Coffee Sawojajar", isActive: false },
    ],
  },
] as const;

export const DEFAULT_BRAND_SETTINGS = [
  { key: "earn_rupiah_unit", value: "10000" },
  { key: "earn_points_per_unit", value: "5" },
  { key: "signup_bonus", value: "10" },
  { key: "redeem_min_points", value: "100" },
  { key: "redeem_daily_limit", value: "0" },
  { key: "level_silver_min", value: "0" },
  { key: "level_gold_min", value: "500" },
  { key: "level_platinum_min", value: "1500" },
  { key: "wa_inactive_days", value: "3" },
  { key: "wa_cooldown_days", value: "7" },
  { key: "wa_enable_comeback", value: "true" },
  { key: "wa_enable_welcome", value: "false" },
  { key: "wa_enable_transaction", value: "false" },
  { key: "wa_enable_redemption", value: "false" },
] as const;

export async function ensureBrandsOutletsAndSettings(
  prisma: PrismaClient,
  options: { overwriteSettings?: boolean } = {}
) {
  const brandMap = new Map<string, { id: string; slug: string; name: string }>();
  const outletMap = new Map<string, { id: string; slug: string; name: string; brandId: string }>();

  for (const b of OFFICIAL_BRANDS) {
    const brand = await prisma.brand.upsert({
      where: { slug: b.slug },
      // Tanpa overwriteSettings, nama dan status yang sudah diubah GM tidak ditimpa
      update: options.overwriteSettings
        ? {
            name: b.name,
            logoUrl: b.logoUrl,
            primaryColor: b.primaryColor,
            isActive: b.isActive,
            waProvider: b.waProvider,
            ...(b.waBaseUrl ? { waBaseUrl: b.waBaseUrl } : {}),
          }
        : {},
      create: {
        id: b.id,
        slug: b.slug,
        name: b.name,
        logoUrl: b.logoUrl,
        primaryColor: b.primaryColor,
        isActive: b.isActive,
        waProvider: b.waProvider,
        waBaseUrl: b.waBaseUrl,
        waTemplateComeback: b.waTemplateComeback,
        waDryRun: b.waDryRun,
      },
    });
    brandMap.set(brand.slug, brand);

    for (const o of b.outlets) {
      // Cek by slug atau fallback by id ("branch-pusat" lama)
      const existingBySlug = await prisma.branch.findUnique({ where: { slug: o.slug } });
      const existingById = !existingBySlug
        ? await prisma.branch.findUnique({ where: { id: o.id } })
        : null;

      let branch;
      if (existingBySlug) {
        branch = await prisma.branch.update({
          where: { id: existingBySlug.id },
          data: options.overwriteSettings
            ? { brandId: brand.id, name: o.name, isActive: o.isActive }
            : {},
        });
      } else if (existingById) {
        branch = await prisma.branch.update({
          where: { id: existingById.id },
          data: { brandId: brand.id, slug: o.slug, name: o.name, isActive: o.isActive },
        });
      } else {
        branch = await prisma.branch.create({
          data: {
            id: o.id,
            brandId: brand.id,
            slug: o.slug,
            name: o.name,
            isActive: o.isActive,
          },
        });
      }
      outletMap.set(branch.slug, branch);
    }

    for (const s of DEFAULT_BRAND_SETTINGS) {
      await prisma.setting.upsert({
        where: { brandId_key: { brandId: brand.id, key: s.key } },
        update: options.overwriteSettings ? { value: s.value } : {},
        create: { brandId: brand.id, key: s.key, value: s.value },
      });
    }
  }

  return { brandMap, outletMap };
}
