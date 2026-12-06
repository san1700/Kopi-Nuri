import prisma from "../src/lib/prisma";
import { executeRedeemReward, executeCancelRedemption } from "../src/lib/redemption";

async function syncOfficialRewards(brandId: string) {
  await prisma.setting.upsert({
    where: { brandId_key: { brandId, key: "redeem_daily_limit" } },
    update: { value: "0" },
    create: { brandId, key: "redeem_daily_limit", value: "0" },
  });

  const official = [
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

  // Nonaktifkan item lama di luar daftar resmi untuk brand ini
  await prisma.reward.updateMany({
    where: { brandId, name: { notIn: official.map((r) => r.name) } },
    data: { isActive: false },
  });

  for (const r of official) {
    const data = {
      brandId,
      name: r.name,
      description: r.description,
      pointsCost: r.pointsCost,
      stock: r.stock,
      category: r.category,
      kind: r.kind,
      isBundleOption: r.isBundleOption,
      isRedeemableAlone: r.isRedeemableAlone,
      isActive: r.isActive,
    };
    const existing = await prisma.reward.findFirst({ where: { brandId, name: r.name } });
    if (existing) {
      await prisma.reward.update({ where: { id: existing.id }, data });
    } else {
      await prisma.reward.create({ data });
    }
  }
}

async function cleanupTest(brandId: string, code: string, cleanMerch = true) {
  const m = await prisma.member.findUnique({ where: { brandId_code: { brandId, code } } });
  if (m) {
    const reds = await prisma.redemption.findMany({ where: { memberId: m.id }, select: { id: true } });
    const redIds = reds.map((r) => r.id);
    if (redIds.length > 0) {
      await prisma.redemptionItem.deleteMany({ where: { redemptionId: { in: redIds } } });
    }
    await prisma.pointLedger.deleteMany({ where: { memberId: m.id } });
    await prisma.redemption.deleteMany({ where: { memberId: m.id } });
    await prisma.member.delete({ where: { id: m.id } });
  }
  if (cleanMerch) {
    await prisma.reward.deleteMany({ where: { brandId, name: "TEST Merch Stok 1" } });
  }
}

async function main() {
  console.log("=== SINKRONISASI DATA REWARD & UJI COBA REWARD BUNDLE ===");
  const branch = await prisma.branch.findFirst({
    where: { isActive: true },
    select: { id: true, brandId: true },
  });
  if (!branch) throw new Error("Branch aktif tidak ditemukan");
  const brandId = branch.brandId;

  await syncOfficialRewards(brandId);
  console.log("✅ 18 data reward resmi & Setting redeem_daily_limit tersinkron di Neon.");

  const testCode = "TEST-BND01";
  await cleanupTest(brandId, testCode);

  const adminUser = await prisma.user.findFirst({
    where: { role: "SM", branchId: branch.id },
  });
  if (!adminUser) throw new Error("User SM tidak ditemukan");

  const bundleReward = await prisma.reward.findFirst({ where: { brandId, name: "Paket 1000 Poin", kind: "BUNDLE" } });
  const drinkOpt = await prisma.reward.findFirst({ where: { brandId, name: "Coffee Hazelnut", isBundleOption: true } });
  const snackOpt = await prisma.reward.findFirst({ where: { brandId, name: "Mendoan", isBundleOption: true } });
  const foodOpt = await prisma.reward.findFirst({ where: { brandId, name: "Nasi Goreng Nuri", isBundleOption: true } });
  if (!bundleReward || !drinkOpt || !snackOpt || !foodOpt) {
    throw new Error("Data bundle atau opsi bundle tidak lengkap");
  }

  // Buat member uji dengan 999 poin
  const member = await prisma.member.create({
    data: {
      brandId,
      branchId: branch.id,
      code: testCode,
      name: "Uji Bundle Member",
      phone: "6281999888777",
      pinHash: "hash",
      isActive: true,
    },
  });
  await prisma.pointLedger.create({
    data: { brandId, branchId: branch.id, memberId: member.id, points: 999, type: "BONUS", note: "Modal uji 999" },
  });

  // 1. Uji saldo 999 menolak paket
  let test1Pass = false;
  try {
    await executeRedeemReward({
      memberId: member.id,
      rewardId: bundleReward.id,
      actorId: adminUser.id,
      shift: "PAGI",
      bundleSelections: [
        { slot: "DRINK", rewardId: drinkOpt.id },
        { slot: "SNACK", rewardId: snackOpt.id },
        { slot: "FOOD", rewardId: foodOpt.id },
      ],
    });
  } catch (e: unknown) {
    test1Pass = e instanceof Error && e.message.includes("kurang 1 poin");
    console.log("1. Saldo 999 menolak paket:", test1Pass ? "✅ LULUS" : "❌ GAGAL", `(${(e as Error).message})`);
  }
  if (!test1Pass) throw new Error("Uji 1 gagal");

  // Tambah +1 poin agar saldo = 1000
  await prisma.pointLedger.create({
    data: { brandId, branchId: branch.id, memberId: member.id, points: 1, type: "ADJUST", createdById: adminUser.id, note: "Tambah 1 jadi 1000" },
  });

  // 2. Uji paket dengan 2 slot ditolak
  let test2Pass = false;
  try {
    await executeRedeemReward({
      memberId: member.id,
      rewardId: bundleReward.id,
      actorId: adminUser.id,
      shift: "PAGI",
      bundleSelections: [
        { slot: "DRINK", rewardId: drinkOpt.id },
        { slot: "SNACK", rewardId: snackOpt.id },
      ],
    });
  } catch (e: unknown) {
    test2Pass = e instanceof Error && e.message.includes("tepat 3 item");
    console.log("2. Paket dengan 2 slot ditolak:", test2Pass ? "✅ LULUS" : "❌ GAGAL", `(${(e as Error).message})`);
  }
  if (!test2Pass) throw new Error("Uji 2 gagal");

  // 3. Uji paket valid memotong tepat 1000 dan menyimpan 3 RedemptionItem
  const res3 = await executeRedeemReward({
    memberId: member.id,
    rewardId: bundleReward.id,
    actorId: adminUser.id,
    shift: "SIANG",
    bundleSelections: [
      { slot: "DRINK", rewardId: drinkOpt.id },
      { slot: "SNACK", rewardId: snackOpt.id },
      { slot: "FOOD", rewardId: foodOpt.id },
    ],
  });
  const savedItemsCount = await prisma.redemptionItem.count({
    where: { redemptionId: res3.redemption.id },
  });
  const test3Pass = res3.newBalance === 0 && savedItemsCount === 3 && res3.redemption.status === "USED";
  console.log(
    "3. Paket valid memotong tepat 1000 & simpan 3 RedemptionItem:",
    test3Pass ? "✅ LULUS" : "❌ GAGAL",
    `(saldo akhir=${res3.newBalance}, items=${savedItemsCount}, status=${res3.redemption.status})`
  );
  if (!test3Pass) throw new Error("Uji 3 gagal");

  // 4. Uji dua tab kasir menukar bersamaan tidak membuat saldo minus
  // Modal ulang saldo = 1000 (1000 lagi untuk 1x paket, cukup untuk 1 kali penukaran, tapi batas harian kita set 2 jadi batas harian belum habis!)
  await prisma.pointLedger.create({
    data: { brandId, branchId: branch.id, memberId: member.id, points: 1000, type: "ADJUST", createdById: adminUser.id, note: "Modal uji concurrency 1000" },
  });
  const singleDrink = await prisma.reward.findFirst({ where: { brandId, name: "Coffee Hazelnut" } }); // 500 pts
  const singleFood = await prisma.reward.findFirst({ where: { brandId, name: "Mie Goreng" } }); // 500 pts
  // Naikkan sementara agar tidak kena limit harian saat menguji saldo 1000 vs 2x 1000
  const prevLimit = await prisma.setting.findUnique({ where: { brandId_key: { brandId, key: "redeem_daily_limit" } } });
  await prisma.setting.update({ where: { brandId_key: { brandId, key: "redeem_daily_limit" } }, data: { value: "5" } });

  const [c1, c2] = await Promise.allSettled([
    executeRedeemReward({
      memberId: member.id,
      rewardId: bundleReward.id,
      actorId: adminUser.id,
      shift: "SIANG",
      bundleSelections: [
        { slot: "DRINK", rewardId: drinkOpt.id },
        { slot: "SNACK", rewardId: snackOpt.id },
        { slot: "FOOD", rewardId: foodOpt.id },
      ],
    }),
    executeRedeemReward({
      memberId: member.id,
      rewardId: bundleReward.id,
      actorId: adminUser.id,
      shift: "SIANG",
      bundleSelections: [
        { slot: "DRINK", rewardId: drinkOpt.id },
        { slot: "SNACK", rewardId: snackOpt.id },
        { slot: "FOOD", rewardId: foodOpt.id },
      ],
    }),
  ]);
  const balAfterRace = await prisma.pointLedger.aggregate({
    where: { memberId: member.id },
    _sum: { points: true },
  });
  const fulfilledCount = [c1, c2].filter((r) => r.status === "fulfilled").length;
  const rejectedCount = [c1, c2].filter((r) => r.status === "rejected").length;
  const finalRaceBalance = balAfterRace._sum.points ?? -999;
  const test4Pass = fulfilledCount === 1 && rejectedCount === 1 && finalRaceBalance === 0;
  console.log(
    "4. Dua tab kasir menukar bersamaan tidak bikin minus:",
    test4Pass ? "✅ LULUS" : "❌ GAGAL",
    `(sukses=${fulfilledCount}, ditolak=${rejectedCount}, saldo akhir=${finalRaceBalance})`
  );
  if (!test4Pass) throw new Error("Uji 4 gagal");

  // 5. Merchandise stok 1 hanya bisa ditukar sekali
  await prisma.pointLedger.create({
    data: { brandId, branchId: branch.id, memberId: member.id, points: 2500, type: "ADJUST", createdById: adminUser.id, note: "Modal uji merch" },
  });
  const testMerch = await prisma.reward.create({
    data: {
      brandId,
      name: "TEST Merch Stok 1",
      pointsCost: 1000,
      stock: 1,
      category: "MERCH",
      kind: "MERCH",
      isBundleOption: false,
      isActive: true,
    },
  });
  const [m1, m2] = await Promise.allSettled([
    executeRedeemReward({ memberId: member.id, rewardId: testMerch.id, actorId: adminUser.id, shift: "MALAM" }),
    executeRedeemReward({ memberId: member.id, rewardId: testMerch.id, actorId: adminUser.id, shift: "MALAM" }),
  ]);
  const merchAfter = await prisma.reward.findUnique({ where: { id: testMerch.id } });
  const merchSuccess = [m1, m2].filter((r) => r.status === "fulfilled").length;
  const merchReject = [m1, m2].filter((r) => r.status === "rejected").length;
  const test5Pass = merchSuccess === 1 && merchReject === 1 && merchAfter?.stock === 0;
  console.log(
    "5. Merchandise stok 1 hanya bisa ditukar sekali:",
    test5Pass ? "✅ LULUS" : "❌ GAGAL",
    `(sukses=${merchSuccess}, ditolak=${merchReject}, sisa stok=${merchAfter?.stock})`
  );
  if (!test5Pass) throw new Error("Uji 5 gagal");

  // Bonus check: Uji pembatalan admin mengembalikan stok & saldo
  const merchRedeemId = m1.status === "fulfilled" ? m1.value.redemption.id : (m2 as PromiseFulfilledResult<{ redemption: { id: string } }>).value.redemption.id;
  await executeCancelRedemption({
    redemptionId: merchRedeemId,
    actorId: adminUser.id,
    reason: "Uji pembatalan admin",
  });
  const merchRestored = await prisma.reward.findUnique({ where: { id: testMerch.id } });
  const redCancelled = await prisma.redemption.findUnique({ where: { id: merchRedeemId } });
  console.log(
    "6. Pembatalan admin mengembalikan stok & tandai CANCELLED:",
    merchRestored?.stock === 1 && redCancelled?.status === "CANCELLED" ? "✅ LULUS" : "❌ GAGAL"
  );

  // 7. Uji penukaran SINGLE langsung untuk item khusus paket (Dimsum) dengan saldo 1000+ -> harus DITOLAK
  const dimsumReward = await prisma.reward.findFirst({ where: { name: "Dimsum" } });
  if (!dimsumReward) throw new Error("Reward Dimsum tidak ditemukan");

  let test7Pass = false;
  let test7Detail = "";
  try {
    const dimsumRes = await executeRedeemReward({
      memberId: member.id,
      rewardId: dimsumReward.id,
      actorId: adminUser.id,
      shift: "MALAM",
    });
    test7Detail = `BERHASIL TERBIT VOUCHER ${dimsumRes.redemption.voucherCode} (saldo akhir=${dimsumRes.newBalance})`;
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    test7Pass = msg === "Item ini hanya bisa ditukar sebagai bagian dari Paket 1000 Poin";
    test7Detail = msg;
  }
  console.log(
    "7. Penukaran SINGLE langsung untuk Dimsum ditolak:",
    test7Pass ? "✅ LULUS" : "❌ GAGAL",
    `(${test7Detail})`
  );
  if (!test7Pass) throw new Error(`Uji 7 gagal: ${test7Detail}`);

  // 8. Uji Mineral Water SINGLE 100 poin -> harus BERHASIL
  const mineralWaterReward = await prisma.reward.findFirst({ where: { name: "Mineral Water" } });
  if (!mineralWaterReward) throw new Error("Reward Mineral Water tidak ditemukan");

  const res8 = await executeRedeemReward({
    memberId: member.id,
    rewardId: mineralWaterReward.id,
    actorId: adminUser.id,
    shift: "MALAM",
  });
  const test8Pass = res8.newBalance === 2400 && res8.redemption.status === "USED";
  console.log(
    "8. Penukaran SINGLE Mineral Water 100 poin berhasil:",
    test8Pass ? "✅ LULUS" : "❌ GAGAL",
    `(voucher=${res8.redemption.voucherCode}, saldo akhir=${res8.newBalance})`
  );
  if (!test8Pass) throw new Error("Uji 8 gagal");

  // 9. Uji Mineral Water sebagai slot DRINK paket + Dimsum sebagai slot SNACK paket -> harus BERHASIL
  const res9 = await executeRedeemReward({
    memberId: member.id,
    rewardId: bundleReward.id,
    actorId: adminUser.id,
    shift: "MALAM",
    bundleSelections: [
      { slot: "DRINK", rewardId: mineralWaterReward.id },
      { slot: "SNACK", rewardId: dimsumReward.id },
      { slot: "FOOD", rewardId: foodOpt.id },
    ],
  });
  const res9Items = await prisma.redemptionItem.findMany({
    where: { redemptionId: res9.redemption.id },
    include: { reward: { select: { name: true } } },
  });
  const hasDrinkMW = res9Items.some((i) => i.slot === "DRINK" && i.reward.name === "Mineral Water");
  const hasSnackDimsum = res9Items.some((i) => i.slot === "SNACK" && i.reward.name === "Dimsum");
  const test9Pass = res9.newBalance === 1400 && res9Items.length === 3 && hasDrinkMW && hasSnackDimsum;
  console.log(
    "9. Paket 1000 Poin dengan Mineral Water (DRINK) + Dimsum (SNACK) berhasil:",
    test9Pass ? "✅ LULUS" : "❌ GAGAL",
    `(voucher=${res9.redemption.voucherCode}, saldo akhir=${res9.newBalance}, items=${res9Items.map((i) => `${i.slot}:${i.reward.name}`).join(", ")})`
  );
  if (!test9Pass) throw new Error("Uji 9 gagal");

  // 10. Uji batas penukaran harian (0 = tanpa batas vs 2 = tolak penukaran ke-3)
  await cleanupTest(brandId, "TEST-LIM01", false);
  await cleanupTest(brandId, "TEST-LIM02", false);

  // 10a. Batas 0 -> 3 penukaran beruntun berhasil
  await prisma.setting.update({ where: { brandId_key: { brandId, key: "redeem_daily_limit" } }, data: { value: "0" } });
  const lim0Member = await prisma.member.create({
    data: {
      brandId,
      branchId: branch.id,
      code: "TEST-LIM01",
      name: "Uji Tanpa Batas",
      phone: "6281999888001",
      pinHash: "hash",
      isActive: true,
    },
  });
  await prisma.pointLedger.create({
    data: { brandId, branchId: branch.id, memberId: lim0Member.id, points: 1000, type: "BONUS", note: "Modal uji limit 0" },
  });
  const lim0r1 = await executeRedeemReward({ memberId: lim0Member.id, rewardId: mineralWaterReward.id, actorId: adminUser.id, shift: "PAGI" });
  const lim0r2 = await executeRedeemReward({ memberId: lim0Member.id, rewardId: mineralWaterReward.id, actorId: adminUser.id, shift: "PAGI" });
  const lim0r3 = await executeRedeemReward({ memberId: lim0Member.id, rewardId: mineralWaterReward.id, actorId: adminUser.id, shift: "PAGI" });
  const test10aPass = lim0r1.newBalance === 900 && lim0r2.newBalance === 800 && lim0r3.newBalance === 700;
  console.log(
    "10a. Batas 0: 3 penukaran beruntun berhasil:",
    test10aPass ? "✅ LULUS" : "❌ GAGAL",
    `(saldo akhir=${lim0r3.newBalance})`
  );
  if (!test10aPass) throw new Error("Uji 10a gagal");

  // 10b. Batas 2 -> penukaran ke-3 ditolak
  await prisma.setting.update({ where: { brandId_key: { brandId, key: "redeem_daily_limit" } }, data: { value: "2" } });
  const lim2Member = await prisma.member.create({
    data: {
      brandId,
      branchId: branch.id,
      code: "TEST-LIM02",
      name: "Uji Batas 2",
      phone: "6281999888002",
      pinHash: "hash",
      isActive: true,
    },
  });
  await prisma.pointLedger.create({
    data: { brandId, branchId: branch.id, memberId: lim2Member.id, points: 1000, type: "BONUS", note: "Modal uji limit 2" },
  });
  await executeRedeemReward({ memberId: lim2Member.id, rewardId: mineralWaterReward.id, actorId: adminUser.id, shift: "PAGI" });
  await executeRedeemReward({ memberId: lim2Member.id, rewardId: mineralWaterReward.id, actorId: adminUser.id, shift: "PAGI" });
  let test10bPass = false;
  let test10bDetail = "";
  try {
    await executeRedeemReward({ memberId: lim2Member.id, rewardId: mineralWaterReward.id, actorId: adminUser.id, shift: "PAGI" });
    test10bDetail = "Penukaran ke-3 tidak ditolak";
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    test10bPass = msg.includes("Batas penukaran harian tercapai (2/2");
    test10bDetail = msg;
  }
  console.log(
    "10b. Batas 2: penukaran ke-3 ditolak:",
    test10bPass ? "✅ LULUS" : "❌ GAGAL",
    `(${test10bDetail})`
  );
  if (!test10bPass) throw new Error(`Uji 10b gagal: ${test10bDetail}`);

  // Restore setting (default '0') & bersihkan semua data uji
  await prisma.setting.update({
    where: { brandId_key: { brandId, key: "redeem_daily_limit" } },
    data: { value: prevLimit ? prevLimit.value : "0" },
  });
  await cleanupTest(brandId, testCode);
  await cleanupTest(brandId, "TEST-LIM01", false);
  await cleanupTest(brandId, "TEST-LIM02", false);
  void singleDrink;
  void singleFood;
  console.log("=== SEMUA PENGUJIAN SELESAI & LULUS 100% 🎉 ===");
}

main()
  .catch((err) => {
    console.error("TEST FAILED:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
