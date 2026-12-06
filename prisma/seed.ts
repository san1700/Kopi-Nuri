import { PrismaClient } from "@prisma/client";
import { hash } from "bcryptjs";
import { ensureBrandsOutletsAndSettings } from "./brand-outlet-data";

const prisma = new PrismaClient();

async function main() {
  console.log("🌱 Seeding database...");

  // 1. Brands (5), Outlets (16, pilot aktif = Kopi Nuri Concat), & Settings per Brand
  const { brandMap, outletMap } = await ensureBrandsOutletsAndSettings(prisma, {
    overwriteSettings: true,
  });
  const kopiNuri = brandMap.get("kopi-nuri-indonesia")!;
  const branch = outletMap.get("kopi-nuri-concat")!;
  console.log("✅ Brands & Outlets seeded (pilot aktif:", branch.name + ")");

  // 2. Users (GM + SM Concat + CASHIER Concat)
  const gmHash = await hash("gm123456", 12);
  const adminHash = await hash("admin123", 12);
  const cashierHash = await hash("kasir123", 12);

  await prisma.user.upsert({
    where: { username: "gm" },
    update: {},
    create: {
      name: "General Manager Bento Group",
      username: "gm",
      passwordHash: gmHash,
      role: "GM",
      brandId: null,
      branchId: null,
    },
  });

  const sm = await prisma.user.upsert({
    where: { username: "admin" },
    update: { role: "SM", brandId: kopiNuri.id, branchId: branch.id },
    create: {
      name: "SM Kopi Nuri Concat",
      username: "admin",
      passwordHash: adminHash,
      role: "SM",
      brandId: kopiNuri.id,
      branchId: branch.id,
    },
  });

  const cashier = await prisma.user.upsert({
    where: { username: "kasir" },
    update: { brandId: kopiNuri.id, branchId: branch.id },
    create: {
      name: "Kasir 1",
      username: "kasir",
      passwordHash: cashierHash,
      role: "CASHIER",
      brandId: kopiNuri.id,
      branchId: branch.id,
    },
  });
  console.log("✅ Users: gm (GM), admin (SM), kasir (CASHIER)");
  console.log("✅ Settings seeded for all 5 brands");

  // 4. Rewards (Single 100/500, Pilihan Paket isBundleOption, Paket 1000 Poin, Merchandise)
  const rewards = [
    // 100 poin SINGLE DRINK
    {
      name: "Coffee Milk",
      description: "Minuman reguler — Coffee Milk",
      pointsCost: 100,
      stock: null,
      category: "DRINK" as const,
      kind: "SINGLE" as const,
      isBundleOption: false,
      isRedeemableAlone: true,
      isActive: true,
    },
    {
      name: "Mineral Water",
      description: "Minuman reguler — Mineral Water",
      pointsCost: 100,
      stock: null,
      category: "DRINK" as const,
      kind: "SINGLE" as const,
      isBundleOption: true,
      isRedeemableAlone: true,
      isActive: true,
    },
    {
      name: "Tea Original",
      description: "Minuman reguler — Tea Original",
      pointsCost: 100,
      stock: null,
      category: "DRINK" as const,
      kind: "SINGLE" as const,
      isBundleOption: false,
      isRedeemableAlone: true,
      isActive: true,
    },
    // 500 poin SINGLE (juga termasuk pilihan paket untuk Coffee Hazelnut, Coffee Caramel, Matcha, Tahu Cabe Garam)
    {
      name: "Coffee Hazelnut",
      description: "Minuman reguler — Coffee Hazelnut",
      pointsCost: 500,
      stock: null,
      category: "DRINK" as const,
      kind: "SINGLE" as const,
      isBundleOption: true,
      isRedeemableAlone: true,
      isActive: true,
    },
    {
      name: "Coffee Caramel",
      description: "Minuman reguler — Coffee Caramel",
      pointsCost: 500,
      stock: null,
      category: "DRINK" as const,
      kind: "SINGLE" as const,
      isBundleOption: true,
      isRedeemableAlone: true,
      isActive: true,
    },
    {
      name: "Matcha",
      description: "Minuman reguler — Matcha",
      pointsCost: 500,
      stock: null,
      category: "DRINK" as const,
      kind: "SINGLE" as const,
      isBundleOption: true,
      isRedeemableAlone: true,
      isActive: true,
    },
    {
      name: "Mie Goreng",
      description: "Makanan — Mie Goreng",
      pointsCost: 500,
      stock: null,
      category: "FOOD" as const,
      kind: "SINGLE" as const,
      isBundleOption: false,
      isRedeemableAlone: true,
      isActive: true,
    },
    {
      name: "Mie Rebus",
      description: "Makanan — Mie Rebus",
      pointsCost: 500,
      stock: null,
      category: "FOOD" as const,
      kind: "SINGLE" as const,
      isBundleOption: false,
      isRedeemableAlone: true,
      isActive: true,
    },
    {
      name: "Tahu Cabe Garam",
      description: "Snack — Tahu Cabe Garam",
      pointsCost: 500,
      stock: null,
      category: "SNACK" as const,
      kind: "SINGLE" as const,
      isBundleOption: true,
      isRedeemableAlone: true,
      isActive: true,
    },
    // Pilihan paket khusus SNACK & FOOD (isBundleOption = true, isRedeemableAlone = false)
    {
      name: "Mendoan",
      description: "Snack — Mendoan (pilihan Paket 1000 Poin)",
      pointsCost: 1000,
      stock: null,
      category: "SNACK" as const,
      kind: "SINGLE" as const,
      isBundleOption: true,
      isRedeemableAlone: false,
      isActive: true,
    },
    {
      name: "French Fries",
      description: "Snack — French Fries (pilihan Paket 1000 Poin)",
      pointsCost: 1000,
      stock: null,
      category: "SNACK" as const,
      kind: "SINGLE" as const,
      isBundleOption: true,
      isRedeemableAlone: false,
      isActive: true,
    },
    {
      name: "Pisang Goreng Ori",
      description: "Snack — Pisang Goreng Ori (pilihan Paket 1000 Poin)",
      pointsCost: 1000,
      stock: null,
      category: "SNACK" as const,
      kind: "SINGLE" as const,
      isBundleOption: true,
      isRedeemableAlone: false,
      isActive: true,
    },
    {
      name: "Dimsum",
      description: "Snack — Dimsum (pilihan Paket 1000 Poin)",
      pointsCost: 1000,
      stock: null,
      category: "SNACK" as const,
      kind: "SINGLE" as const,
      isBundleOption: true,
      isRedeemableAlone: false,
      isActive: true,
    },
    {
      name: "Chicken Katsu Black Pepper",
      description: "Makanan — Chicken Katsu Black Pepper (pilihan Paket 1000 Poin)",
      pointsCost: 1000,
      stock: null,
      category: "FOOD" as const,
      kind: "SINGLE" as const,
      isBundleOption: true,
      isRedeemableAlone: false,
      isActive: true,
    },
    {
      name: "Chicken Katsu Matah",
      description: "Makanan — Chicken Katsu Matah (pilihan Paket 1000 Poin)",
      pointsCost: 1000,
      stock: null,
      category: "FOOD" as const,
      kind: "SINGLE" as const,
      isBundleOption: true,
      isRedeemableAlone: false,
      isActive: true,
    },
    {
      name: "Nasi Goreng Nuri",
      description: "Makanan — Nasi Goreng Nuri (pilihan Paket 1000 Poin)",
      pointsCost: 1000,
      stock: null,
      category: "FOOD" as const,
      kind: "SINGLE" as const,
      isBundleOption: true,
      isRedeemableAlone: false,
      isActive: true,
    },
    // BUNDLE
    {
      name: "Paket 1000 Poin",
      description: "Pilih tepat 1 Minuman + 1 Snack + 1 Makanan",
      pointsCost: 1000,
      stock: null,
      category: null,
      kind: "BUNDLE" as const,
      isBundleOption: false,
      isRedeemableAlone: true,
      isActive: true,
    },
    // MERCH placeholder (stok 0, nonaktif sampai klien memberi daftar)
    {
      name: "Merchandise Kopi Nuri",
      description: "Merchandise eksklusif Kopi Nuri",
      pointsCost: 1000,
      stock: 0,
      category: "MERCH" as const,
      kind: "MERCH" as const,
      isBundleOption: false,
      isRedeemableAlone: true,
      isActive: false,
    },
  ];

  for (const r of rewards) {
    const existing = await prisma.reward.findFirst({
      where: { brandId: kopiNuri.id, name: r.name },
    });
    if (existing) {
      await prisma.reward.update({
        where: { id: existing.id },
        data: { ...r, brandId: kopiNuri.id },
      });
    } else {
      await prisma.reward.create({ data: { ...r, brandId: kopiNuri.id } });
    }
  }
  console.log("✅ Rewards (Kopi Nuri):", rewards.length, "items");

  // 5. Members + Transaksi + Ledger
  const memberData = [
    { name: "Budi Santoso", phone: "6281234567001" },
    { name: "Siti Rahayu", phone: "6281234567002" },
    { name: "Ahmad Fauzi", phone: "6281234567003" },
    { name: "Dewi Lestari", phone: "6281234567004" },
    { name: "Eko Prasetyo", phone: "6281234567005" },
    { name: "Fitri Handayani", phone: "6281234567006" },
    { name: "Gunawan Wibowo", phone: "6281234567007" },
    { name: "Hana Permata", phone: "6281234567008" },
    { name: "Irfan Hakim", phone: "6281234567009" },
    { name: "Joko Widodo", phone: "6281234567010" },
    { name: "Kartika Sari", phone: "6281234567011" },
    { name: "Lukman Hakim", phone: "6281234567012" },
    { name: "Maya Anggraini", phone: "6281234567013" },
    { name: "Nadia Putri", phone: "6281234567014" },
    { name: "Oscar Pratama", phone: "6281234567015" },
  ];

  // Aturan poin dari settings
  const earnUnit = 10000;
  const earnPointsPerUnit = 5;
  const signupBonus = 10;

  const shifts: ("PAGI" | "SIANG" | "MALAM")[] = ["PAGI", "SIANG", "MALAM"];

  for (let i = 0; i < memberData.length; i++) {
    const md = memberData[i];
    const code = `MBR-${String(i + 1).padStart(6, "0")}`;

    // Upsert member per brand
    const member = await prisma.member.upsert({
      where: { brandId_code: { brandId: kopiNuri.id, code } },
      update: {},
      create: {
        brandId: kopiNuri.id,
        branchId: branch.id,
        code,
        name: md.name,
        phone: md.phone,
        source: "SM",
        waOptIn: i % 3 === 0, // Beberapa opt-in WA
        waOptInAt: i % 3 === 0 ? new Date() : null,
      },
    });

    // Cek apakah bonus signup sudah ada
    const existingBonus = await prisma.pointLedger.findFirst({
      where: { memberId: member.id, type: "BONUS" },
    });

    if (!existingBonus) {
      // Bonus signup: 10 poin
      await prisma.pointLedger.create({
        data: {
          brandId: kopiNuri.id,
          branchId: branch.id,
          memberId: member.id,
          points: signupBonus,
          type: "BONUS",
          note: "Bonus pendaftaran member baru",
          createdById: sm.id,
        },
      });
    }

    // Buat beberapa transaksi per member (variasi jumlah)
    const existingTx = await prisma.transaction.findFirst({
      where: { memberId: member.id },
    });

    if (!existingTx) {
      // Transaksi bervariasi per member
      const txAmounts = getTxAmounts(i);

      for (let t = 0; t < txAmounts.length; t++) {
        const amount = txAmounts[t];
        const pointsEarned =
          Math.floor(amount / earnUnit) * earnPointsPerUnit;
        const shift = shifts[t % shifts.length];
        const txDate = new Date();
        txDate.setDate(txDate.getDate() - (txAmounts.length - t) * 2);

        const tx = await prisma.transaction.create({
          data: {
            brandId: kopiNuri.id,
            memberId: member.id,
            cashierId: t % 2 === 0 ? sm.id : cashier.id,
            branchId: branch.id,
            shift,
            amount,
            pointsEarned,
            idempotencyKey: `seed-${code}-tx-${t}`,
            createdAt: txDate,
          },
        });

        // Ledger EARN
        if (pointsEarned > 0) {
          await prisma.pointLedger.create({
            data: {
              brandId: kopiNuri.id,
              branchId: branch.id,
              memberId: member.id,
              points: pointsEarned,
              type: "EARN",
              note: `Transaksi ${formatRp(amount)}`,
              transactionId: tx.id,
              createdById: t % 2 === 0 ? sm.id : cashier.id,
              createdAt: txDate,
            },
          });
        }
      }

      // Update lastVisitAt
      await prisma.member.update({
        where: { id: member.id },
        data: { lastVisitAt: new Date() },
      });
    }
  }

  console.log("✅ Members:", memberData.length, "with transactions & ledger");
  console.log("🌱 Seeding selesai!");
}

function getTxAmounts(memberIndex: number): number[] {
  // Variasi transaksi untuk membuat data beragam
  const patterns = [
    [25000, 50000, 85000, 120000, 45000], // Member aktif
    [30000, 15000, 70000],                 // Member moderat
    [200000, 150000, 300000, 250000, 180000, 95000], // Member high-value
    [9000, 25000],                         // Member jarang
    [45000, 55000, 35000, 65000],          // Member reguler
    [100000, 200000, 150000, 80000, 120000, 90000, 110000], // Member sangat aktif
    [20000, 40000, 60000],                 // Member baru
    [75000, 85000, 95000, 65000, 55000],   // Member konsisten
    [500000, 300000, 200000],              // Member VIP
    [15000, 25000, 10000],                 // Member hemat
    [50000, 70000, 90000, 110000],         // Member growing
    [35000, 45000],                        // Member baru
    [180000, 220000, 160000, 140000, 200000], // Member loyal
    [30000, 20000, 40000],                 // Member casual
    [60000, 80000, 100000, 120000, 140000, 60000], // Member trending up
  ];
  return patterns[memberIndex % patterns.length];
}

function formatRp(amount: number): string {
  return `Rp ${amount.toLocaleString("id-ID")}`;
}

main()
  .catch((e) => {
    console.error("❌ Seed error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

