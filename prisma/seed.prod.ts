import { PrismaClient, Role } from "@prisma/client";
import { hash } from "bcryptjs";
import { ensureBrandsOutletsAndSettings } from "./brand-outlet-data";

const prisma = new PrismaClient();

async function main() {
  const smUsername = (process.env.SM_USERNAME || process.env.ADMIN_USERNAME || "admin")
    .trim()
    .toLowerCase();
  const smPassword = process.env.SM_PASSWORD || process.env.ADMIN_PASSWORD;
  const cashierUsername = (process.env.CASHIER_USERNAME || "kasir")
    .trim()
    .toLowerCase();
  const cashierPassword = process.env.CASHIER_PASSWORD;
  const gmUsername = (process.env.GM_USERNAME || "gm").trim().toLowerCase();
  const gmPassword = process.env.GM_PASSWORD;

  if (!smPassword || smPassword.length < 8 || smPassword === "admin123") {
    throw new Error(
      "SM_PASSWORD (atau ADMIN_PASSWORD) wajib diisi di environment (minimal 8 karakter, bukan password default)."
    );
  }

  if (cashierPassword && (cashierPassword.length < 8 || cashierPassword === "kasir123")) {
    throw new Error(
      "CASHIER_PASSWORD minimal 8 karakter dan tidak boleh memakai password default."
    );
  }

  if (gmPassword && gmPassword.length < 8) {
    throw new Error("GM_PASSWORD minimal 8 karakter.");
  }

  // 1. Seed 5 Brand + 16 Outlet + Setting default per brand (idempoten, tidak menimpa setting eksisting)
  const { brandMap, outletMap } = await ensureBrandsOutletsAndSettings(prisma, {
    overwriteSettings: false,
  });
  const kopiNuri = brandMap.get("kopi-nuri-indonesia")!;
  const concatBranch = outletMap.get("kopi-nuri-concat")!;

  // 2. Akun SM Kopi Nuri Concat produksi (idempoten)
  const existingSm = await prisma.user.findUnique({
    where: { username: smUsername },
  });
  if (!existingSm) {
    await prisma.user.create({
      data: {
        name: "SM Kopi Nuri Concat",
        username: smUsername,
        passwordHash: await hash(smPassword, 12),
        role: Role.SM,
        isActive: true,
        brandId: kopiNuri.id,
        branchId: concatBranch.id,
      },
    });
  }

  // 3. Akun CASHIER produksi (opsional)
  if (cashierPassword) {
    const existingCashier = await prisma.user.findUnique({
      where: { username: cashierUsername },
    });
    if (!existingCashier) {
      await prisma.user.create({
        data: {
          name: "Kasir Kopi Nuri Concat",
          username: cashierUsername,
          passwordHash: await hash(cashierPassword, 12),
          role: Role.CASHIER,
          isActive: true,
          brandId: kopiNuri.id,
          branchId: concatBranch.id,
        },
      });
    }
  }

  // 4. Akun GM produksi (opsional jika GM_PASSWORD diisi)
  if (gmPassword) {
    const existingGm = await prisma.user.findUnique({
      where: { username: gmUsername },
    });
    if (!existingGm) {
      await prisma.user.create({
        data: {
          name: "General Manager Bento Group",
          username: gmUsername,
          passwordHash: await hash(gmPassword, 12),
          role: Role.GM,
          isActive: true,
          brandId: null,
          branchId: null,
        },
      });
    }
  }

  // 5. Katalog 18 reward resmi khusus Kopi Nuri Indonesia (brand lain belum di-seed)
  const officialRewards = [
    { name: "Coffee Milk", description: "Minuman reguler — Coffee Milk", pointsCost: 100, stock: null, category: "DRINK" as const, kind: "SINGLE" as const, isBundleOption: false, isRedeemableAlone: true, isActive: true },
    { name: "Mineral Water", description: "Minuman reguler — Mineral Water", pointsCost: 100, stock: null, category: "DRINK" as const, kind: "SINGLE" as const, isBundleOption: true, isRedeemableAlone: true, isActive: true },
    { name: "Tea Original", description: "Minuman reguler — Tea Original", pointsCost: 100, stock: null, category: "DRINK" as const, kind: "SINGLE" as const, isBundleOption: false, isRedeemableAlone: true, isActive: true },
    { name: "Coffee Hazelnut", description: "Minuman reguler — Coffee Hazelnut", pointsCost: 500, stock: null, category: "DRINK" as const, kind: "SINGLE" as const, isBundleOption: true, isRedeemableAlone: true, isActive: true },
    { name: "Coffee Caramel", description: "Minuman reguler — Coffee Caramel", pointsCost: 500, stock: null, category: "DRINK" as const, kind: "SINGLE" as const, isBundleOption: true, isRedeemableAlone: true, isActive: true },
    { name: "Matcha", description: "Minuman reguler — Matcha", pointsCost: 500, stock: null, category: "DRINK" as const, kind: "SINGLE" as const, isBundleOption: true, isRedeemableAlone: true, isActive: true },
    { name: "Mie Goreng", description: "Makanan — Mie Goreng", pointsCost: 500, stock: null, category: "FOOD" as const, kind: "SINGLE" as const, isBundleOption: false, isRedeemableAlone: true, isActive: true },
    { name: "Mie Rebus", description: "Makanan — Mie Rebus", pointsCost: 500, stock: null, category: "FOOD" as const, kind: "SINGLE" as const, isBundleOption: false, isRedeemableAlone: true, isActive: true },
    { name: "Tahu Cabe Garam", description: "Snack — Tahu Cabe Garam", pointsCost: 500, stock: null, category: "SNACK" as const, kind: "SINGLE" as const, isBundleOption: true, isRedeemableAlone: true, isActive: true },
    { name: "Mendoan", description: "Snack — Mendoan (pilihan Paket 1000 Poin)", pointsCost: 1000, stock: null, category: "SNACK" as const, kind: "SINGLE" as const, isBundleOption: true, isRedeemableAlone: false, isActive: true },
    { name: "French Fries", description: "Snack — French Fries (pilihan Paket 1000 Poin)", pointsCost: 1000, stock: null, category: "SNACK" as const, kind: "SINGLE" as const, isBundleOption: true, isRedeemableAlone: false, isActive: true },
    { name: "Pisang Goreng Ori", description: "Snack — Pisang Goreng Ori (pilihan Paket 1000 Poin)", pointsCost: 1000, stock: null, category: "SNACK" as const, kind: "SINGLE" as const, isBundleOption: true, isRedeemableAlone: false, isActive: true },
    { name: "Dimsum", description: "Snack — Dimsum (pilihan Paket 1000 Poin)", pointsCost: 1000, stock: null, category: "SNACK" as const, kind: "SINGLE" as const, isBundleOption: true, isRedeemableAlone: false, isActive: true },
    { name: "Chicken Katsu Black Pepper", description: "Makanan — Chicken Katsu Black Pepper (pilihan Paket 1000 Poin)", pointsCost: 1000, stock: null, category: "FOOD" as const, kind: "SINGLE" as const, isBundleOption: true, isRedeemableAlone: false, isActive: true },
    { name: "Chicken Katsu Matah", description: "Makanan — Chicken Katsu Matah (pilihan Paket 1000 Poin)", pointsCost: 1000, stock: null, category: "FOOD" as const, kind: "SINGLE" as const, isBundleOption: true, isRedeemableAlone: false, isActive: true },
    { name: "Nasi Goreng Nuri", description: "Makanan — Nasi Goreng Nuri (pilihan Paket 1000 Poin)", pointsCost: 1000, stock: null, category: "FOOD" as const, kind: "SINGLE" as const, isBundleOption: true, isRedeemableAlone: false, isActive: true },
    { name: "Paket 1000 Poin", description: "Pilih tepat 1 Minuman + 1 Snack + 1 Makanan", pointsCost: 1000, stock: null, category: null, kind: "BUNDLE" as const, isBundleOption: false, isRedeemableAlone: true, isActive: true },
    { name: "Merchandise Kopi Nuri", description: "Merchandise eksklusif Kopi Nuri", pointsCost: 1000, stock: 0, category: "MERCH" as const, kind: "MERCH" as const, isBundleOption: false, isRedeemableAlone: true, isActive: false },
  ];

  for (const r of officialRewards) {
    const existing = await prisma.reward.findFirst({
      where: { brandId: kopiNuri.id, name: r.name },
    });
    if (existing) {
      await prisma.reward.update({ where: { id: existing.id }, data: { ...r, brandId: kopiNuri.id } });
    } else {
      await prisma.reward.create({ data: { ...r, brandId: kopiNuri.id } });
    }
  }

  console.log("Seed produksi selesai: 5 Brand, 16 Outlet, Staf, Setting, dan Katalog Kopi Nuri siap.");
}

main()
  .catch((err) => {
    console.error("Seed produksi gagal:", err.message);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
