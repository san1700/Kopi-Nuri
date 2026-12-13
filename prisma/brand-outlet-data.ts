import { PrismaClient } from "@prisma/client";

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
    logoUrl: null,
    primaryColor: "#334155",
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
    logoUrl: null,
    primaryColor: "#334155",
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
    logoUrl: null,
    primaryColor: "#334155",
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
    logoUrl: null,
    primaryColor: "#334155",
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
      update: {
        name: b.name,
        logoUrl: b.logoUrl,
        primaryColor: b.primaryColor,
        isActive: b.isActive,
        waProvider: b.waProvider,
        ...(b.waBaseUrl ? { waBaseUrl: b.waBaseUrl } : {}),
      },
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
          data: { brandId: brand.id, name: o.name, isActive: o.isActive },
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
