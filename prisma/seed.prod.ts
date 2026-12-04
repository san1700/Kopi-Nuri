import { PrismaClient, Role } from "@prisma/client";
import { hash } from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const adminUsername = (process.env.ADMIN_USERNAME || "admin").trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD;
  const cashierUsername = (process.env.CASHIER_USERNAME || "kasir").trim().toLowerCase();
  const cashierPassword = process.env.CASHIER_PASSWORD;

  if (!adminPassword || adminPassword.length < 8 || adminPassword === "admin123") {
    throw new Error(
      "ADMIN_PASSWORD wajib diisi di environment (minimal 8 karakter, bukan password default)."
    );
  }

  if (cashierPassword && (cashierPassword.length < 8 || cashierPassword === "kasir123")) {
    throw new Error(
      "CASHIER_PASSWORD minimal 8 karakter dan tidak boleh memakai password default."
    );
  }

  // 1. Cabang utama (idempoten)
  let branch = await prisma.branch.findFirst({
    where: { name: "Kopi Nuri Pusat" },
  });
  if (!branch) {
    branch = await prisma.branch.create({
      data: {
        name: "Kopi Nuri Pusat",
        address: "Jl. Kopi Nuri No. 1",
      },
    });
  }

  // 2. Akun ADMIN produksi (idempoten, tidak menimpa password jika sudah ada)
  const existingAdmin = await prisma.user.findUnique({
    where: { username: adminUsername },
  });
  if (!existingAdmin) {
    await prisma.user.create({
      data: {
        name: "Admin Kopi Nuri",
        username: adminUsername,
        passwordHash: await hash(adminPassword, 12),
        role: Role.ADMIN,
        isActive: true,
        branchId: branch.id,
      },
    });
  }

  // 3. Akun CASHIER produksi (opsional jika CASHIER_PASSWORD diisi)
  if (cashierPassword) {
    const existingCashier = await prisma.user.findUnique({
      where: { username: cashierUsername },
    });
    if (!existingCashier) {
      await prisma.user.create({
        data: {
          name: "Kasir Kopi Nuri",
          username: cashierUsername,
          passwordHash: await hash(cashierPassword, 12),
          role: Role.CASHIER,
          isActive: true,
          branchId: branch.id,
        },
      });
    }
  }

  // 4. Setting aturan bisnis Kopi Nuri (idempoten, hanya buat jika belum ada)
  const defaultSettings = [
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
  ];

  for (const s of defaultSettings) {
    await prisma.setting.upsert({
      where: { key: s.key },
      update: {},
      create: { key: s.key, value: s.value },
    });
  }

  // Katalog 18 reward resmi (idempoten berdasarkan name)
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
    const existing = await prisma.reward.findFirst({ where: { name: r.name } });
    if (existing) {
      await prisma.reward.update({ where: { id: existing.id }, data: r });
    } else {
      await prisma.reward.create({ data: r });
    }
  }

  console.log("Seed produksi selesai: Cabang, Akun Staf, Setting, dan Katalog Reward siap.");
}

main()
  .catch((err) => {
    console.error("Seed produksi gagal:", err.message);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());

