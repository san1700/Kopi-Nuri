import assert from "node:assert/strict";
import { hash } from "bcryptjs";
import prisma from "../src/lib/prisma";
import {
  MERCH_TYPES,
  MERCH_TYPE_LABELS,
  MERCH_TYPE_SECTIONS,
  REWARD_POINT_TIERS,
  RewardSchema,
  createRewardForActor,
  formatMerchTypeLabel,
  getOutletMerchStocksForStaff,
  groupMerchItemsByType,
  listRewardsForStaff,
  updateOutletMerchStockForActor,
  updateRewardForActor,
} from "../src/lib/reward-catalog";
import { OFFICIAL_KOPI_NURI_REWARDS } from "../prisma/brand-outlet-data";

async function runTests() {
  console.log("=== UJI 3 JENIS MERCHANDISE (KAOS / TOPI / TUMBLER) ===");

  // 1. Konstanta, label, dan fungsi pengelompokan murni 3 jenis merchandise
  assert.deepEqual([...MERCH_TYPES], ["KAOS", "TOPI", "TUMBLER"]);
  assert.deepEqual(MERCH_TYPE_LABELS, {
    KAOS: "Kaos",
    TOPI: "Topi",
    TUMBLER: "Tumbler",
  });
  assert.deepEqual(
    MERCH_TYPE_SECTIONS.map((s) => [s.type, s.label]),
    [
      ["KAOS", "Kaos"],
      ["TOPI", "Topi"],
      ["TUMBLER", "Tumbler"],
    ]
  );
  assert.equal(formatMerchTypeLabel("KAOS"), "Kaos");
  assert.equal(formatMerchTypeLabel("TOPI"), "Topi");
  assert.equal(formatMerchTypeLabel("TUMBLER"), "Tumbler");
  assert.equal(formatMerchTypeLabel(null), null);

  const grouped = groupMerchItemsByType([
    { rewardId: "k1", name: "Kaos Hitam", merchType: "KAOS" as const },
    { rewardId: "k2", name: "Kaos Putih", merchType: "KAOS" as const },
    { rewardId: "tu1", name: "Tumbler Stainless", merchType: "TUMBLER" as const },
    { rewardId: "legacy", name: "Merch Lama", merchType: null },
  ]);

  assert.equal(grouped.groups.length, 3);
  assert.equal(grouped.groups[0].type, "KAOS");
  assert.equal(grouped.groups[0].label, "Kaos");
  assert.deepEqual(
    grouped.groups[0].items.map((i) => i.rewardId),
    ["k1", "k2"]
  );
  // TOPI tetap ada sebagai section dengan items kosong
  assert.equal(grouped.groups[1].type, "TOPI");
  assert.equal(grouped.groups[1].label, "Topi");
  assert.equal(grouped.groups[1].items.length, 0);
  assert.equal(grouped.groups[2].type, "TUMBLER");
  assert.equal(grouped.groups[2].label, "Tumbler");
  assert.deepEqual(
    grouped.groups[2].items.map((i) => i.rewardId),
    ["tu1"]
  );
  assert.deepEqual(
    grouped.uncategorized.map((i) => i.rewardId),
    ["legacy"]
  );
  console.log("✔ 1. Pengelompokan 3 jenis merchandise (Kaos, Topi, Tumbler) & multi-varian lolos");

  // 2. Validasi Zod RewardSchema wajib merchType saat kind/category MERCH
  const missingOnMerchKind = RewardSchema.safeParse({
    name: "Kaos Test",
    pointsCost: 1000,
    kind: "MERCH",
    category: "MERCH",
    stock: 10,
  });
  assert.equal(
    missingOnMerchKind.success,
    false,
    "kind=MERCH tanpa merchType wajib ditolak"
  );

  const missingOnMerchCategory = RewardSchema.safeParse({
    name: "Topi Test",
    pointsCost: 500,
    kind: "SINGLE",
    category: "MERCH",
  });
  assert.equal(
    missingOnMerchCategory.success,
    false,
    "category=MERCH tanpa merchType wajib ditolak"
  );

  for (const merchType of ["KAOS", "TOPI", "TUMBLER"] as const) {
    const validMerch = RewardSchema.safeParse({
      name: `Merch ${merchType}`,
      pointsCost: 1000,
      kind: "MERCH",
      category: "MERCH",
      merchType,
      stock: 5,
    });
    assert.equal(
      validMerch.success,
      true,
      `merchType=${merchType} wajib diterima`
    );
  }

  const validNonMerch = RewardSchema.safeParse({
    name: "Kopi Susu",
    pointsCost: 100,
    kind: "SINGLE",
    category: "DRINK",
  });
  assert.equal(validNonMerch.success, true);
  console.log("✔ 2. Validasi RewardSchema merchType lolos");

  // 3. Seed OFFICIAL_KOPI_NURI_REWARDS mencakup KAOS, TOPI, dan TUMBLER dengan tier 100/500/1000
  const seedMerch = OFFICIAL_KOPI_NURI_REWARDS.filter((r) => r.kind === "MERCH");
  assert.ok(seedMerch.length >= 3, "Minimal ada 3 item merchandise resmi di seed");
  for (const mt of MERCH_TYPES) {
    const found = seedMerch.find((r) => r.merchType === mt);
    assert.ok(found, `Seed OFFICIAL_KOPI_NURI_REWARDS wajib memiliki merchType=${mt}`);
  }
  for (const r of seedMerch) {
    assert.ok(
      (REWARD_POINT_TIERS as readonly number[]).includes(r.pointsCost),
      `Seed merch "${r.name}" harus bertier 100/500/1000`
    );
    assert.equal(r.category, "MERCH");
    assert.ok(r.merchType, `Seed merch "${r.name}" wajib punya merchType`);
  }
  console.log("✔ 3. Seed OFFICIAL_KOPI_NURI_REWARDS mencakup KAOS, TOPI, TUMBLER lolos");

  // 4. DB-backed: createRewardForActor, updateRewardForActor, getOutletMerchStocksForStaff, updateOutletMerchStockForActor
  const suffix = Date.now().toString(36);
  const createdUserIds: string[] = [];
  const createdRewardIds: string[] = [];
  const createdStockIds: string[] = [];

  async function cleanup() {
    if (createdStockIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: { targetId: { in: createdStockIds } },
      });
      await prisma.branchRewardStock.deleteMany({
        where: { id: { in: createdStockIds } },
      });
    }
    if (createdRewardIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: { targetId: { in: createdRewardIds } },
      });
      await prisma.branchRewardStock.deleteMany({
        where: { rewardId: { in: createdRewardIds } },
      });
      await prisma.reward.deleteMany({
        where: { id: { in: createdRewardIds } },
      });
    }
    if (createdUserIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: { actorId: { in: createdUserIds } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
  }

  try {
    const brand = await prisma.brand.findUnique({
      where: { slug: "kopi-nuri-indonesia" },
      include: { branches: { orderBy: [{ isActive: "desc" }, { name: "asc" }] } },
    });
    assert.ok(brand && brand.branches.length >= 2, "Brand utama minimal memiliki 2 outlet");
    const branchA = brand.branches[0];
    const branchB = brand.branches[1];

    const passHash = await hash("TestPass!123", 10);
    const gmUser = await prisma.user.create({
      data: {
        name: "Test GM Merch",
        username: `test_gm_merch_${suffix}`,
        passwordHash: passHash,
        role: "GM",
        isActive: true,
      },
    });
    createdUserIds.push(gmUser.id);

    const smUser = await prisma.user.create({
      data: {
        name: "Test SM Merch",
        username: `test_sm_merch_${suffix}`,
        passwordHash: passHash,
        role: "SM",
        isActive: true,
        brandId: brand.id,
        branchId: branchA.id,
      },
    });
    createdUserIds.push(smUser.id);

    // GM membuat multi-varian Kaos + 1 Topi + 1 Tumbler
    const kaos1 = await createRewardForActor(gmUser.id, {
      brandId: brand.id,
      name: `Test Kaos Oversize ${suffix}`,
      pointsCost: 1000,
      stock: 5,
      kind: "MERCH",
      category: "MERCH",
      merchType: "KAOS",
      isBundleOption: false,
      isRedeemableAlone: true,
      isActive: true,
    });
    createdRewardIds.push(kaos1.id);

    const kaos2 = await createRewardForActor(gmUser.id, {
      brandId: brand.id,
      name: `Test Kaos Classic ${suffix}`,
      pointsCost: 500,
      stock: 3,
      kind: "MERCH",
      category: "MERCH",
      merchType: "KAOS",
      isBundleOption: false,
      isRedeemableAlone: true,
      isActive: true,
    });
    createdRewardIds.push(kaos2.id);

    const topi1 = await createRewardForActor(gmUser.id, {
      brandId: brand.id,
      name: `Test Topi Rimba ${suffix}`,
      pointsCost: 500,
      stock: 4,
      kind: "MERCH",
      category: "MERCH",
      merchType: "TOPI",
      isBundleOption: false,
      isRedeemableAlone: true,
      isActive: true,
    });
    createdRewardIds.push(topi1.id);

    const tumbler1 = await createRewardForActor(gmUser.id, {
      brandId: brand.id,
      name: `Test Tumbler Nuri ${suffix}`,
      pointsCost: 1000,
      stock: 2,
      kind: "MERCH",
      category: "MERCH",
      merchType: "TUMBLER",
      isBundleOption: false,
      isRedeemableAlone: true,
      isActive: true,
    });
    createdRewardIds.push(tumbler1.id);

    assert.equal(kaos1.merchType, "KAOS");
    assert.equal(kaos2.merchType, "KAOS");
    assert.equal(topi1.merchType, "TOPI");
    assert.equal(tumbler1.merchType, "TUMBLER");

    // Verifikasi listRewardsForStaff mengembalikan merchType
    const catalogList = await listRewardsForStaff(
      { role: "GM", brandId: null, branchId: null },
      { onlyActive: false, requestedBrandId: brand.id }
    );
    const listedKaos1 = catalogList.find((r) => r.id === kaos1.id);
    assert.equal(listedKaos1?.merchType, "KAOS");

    // Update reward: ubah jenis merch & konversi non-merch membersihkan merchType
    const updatedTopi = await updateRewardForActor(gmUser.id, topi1.id, {
      brandId: brand.id,
      name: `Test Topi Bucket ${suffix}`,
      pointsCost: 1000,
      stock: 6,
      kind: "MERCH",
      category: "MERCH",
      merchType: "TOPI",
      isBundleOption: false,
      isRedeemableAlone: true,
      isActive: true,
    });
    assert.equal(updatedTopi.merchType, "TOPI");

    const tempNonMerch = await createRewardForActor(gmUser.id, {
      brandId: brand.id,
      name: `Test Merch To Drink ${suffix}`,
      pointsCost: 100,
      stock: 1,
      kind: "MERCH",
      category: "MERCH",
      merchType: "TUMBLER",
      isBundleOption: false,
      isRedeemableAlone: true,
      isActive: true,
    });
    createdRewardIds.push(tempNonMerch.id);
    const convertedDrink = await updateRewardForActor(gmUser.id, tempNonMerch.id, {
      brandId: brand.id,
      name: `Test Converted Drink ${suffix}`,
      pointsCost: 100,
      stock: null,
      kind: "SINGLE",
      category: "DRINK",
      merchType: null,
      isBundleOption: false,
      isRedeemableAlone: true,
      isActive: true,
    });
    assert.equal(convertedDrink.merchType, null);
    console.log("✔ 4. Create & update reward dengan merchType lolos");

    // 5. getOutletMerchStocksForStaff mengelompokkan 3 jenis & multi-varian
    const smStocksBefore = await getOutletMerchStocksForStaff({
      role: "SM",
      brandId: brand.id,
      branchId: branchA.id,
    });

    assert.equal(smStocksBefore.groups.length, 3);
    const kaosGroupBefore = smStocksBefore.groups.find((g) => g.type === "KAOS")!;
    const topiGroupBefore = smStocksBefore.groups.find((g) => g.type === "TOPI")!;
    const tumblerGroupBefore = smStocksBefore.groups.find((g) => g.type === "TUMBLER")!;
    assert.ok(kaosGroupBefore.items.some((i) => i.rewardId === kaos1.id));
    assert.ok(kaosGroupBefore.items.some((i) => i.rewardId === kaos2.id));
    assert.ok(topiGroupBefore.items.some((i) => i.rewardId === topi1.id));
    assert.ok(tumblerGroupBefore.items.some((i) => i.rewardId === tumbler1.id));

    // GM ditolak saat mencoba update stok outlet
    await assert.rejects(
      () =>
        updateOutletMerchStockForActor(
          { id: gmUser.id, role: "GM", brandId: null, branchId: null },
          { rewardId: kaos1.id, branchId: branchA.id, stock: 20 }
        ),
      /SM/i
    );

    // SM ditolak saat mencoba update stok outlet lain
    await assert.rejects(
      () =>
        updateOutletMerchStockForActor(
          { id: smUser.id, role: "SM", brandId: brand.id, branchId: branchA.id },
          { rewardId: kaos1.id, branchId: branchB.id, stock: 20 }
        ),
      /outlet lain/i
    );

    // SM berhasil memperbarui stok outlet untuk varian KAOS & TUMBLER
    const resUpd1 = await updateOutletMerchStockForActor(
      { id: smUser.id, role: "SM", brandId: brand.id, branchId: branchA.id },
      { rewardId: kaos1.id, stock: 17 }
    );
    assert.equal(resUpd1.stock, 17);

    const resUpd2 = await updateOutletMerchStockForActor(
      { id: smUser.id, role: "SM", brandId: brand.id, branchId: branchA.id },
      { rewardId: tumbler1.id, stock: 8 }
    );
    assert.equal(resUpd2.stock, 8);

    const savedRows = await prisma.branchRewardStock.findMany({
      where: {
        branchId: branchA.id,
        rewardId: { in: [kaos1.id, tumbler1.id] },
      },
      select: { id: true, rewardId: true, stock: true },
    });
    for (const r of savedRows) createdStockIds.push(r.id);

    const smStocksAfter = await getOutletMerchStocksForStaff({
      role: "SM",
      brandId: brand.id,
      branchId: branchA.id,
    });
    const updatedKaosItem = smStocksAfter.groups
      .find((g) => g.type === "KAOS")!
      .items.find((i) => i.rewardId === kaos1.id);
    const untouchedKaos2 = smStocksAfter.groups
      .find((g) => g.type === "KAOS")!
      .items.find((i) => i.rewardId === kaos2.id);
    const updatedTumblerItem = smStocksAfter.groups
      .find((g) => g.type === "TUMBLER")!
      .items.find((i) => i.rewardId === tumbler1.id);

    assert.equal(updatedKaosItem?.outletStock, 17);
    assert.equal(updatedKaosItem?.hasOverride, true);
    assert.equal(untouchedKaos2?.outletStock, 3);
    assert.equal(updatedTumblerItem?.outletStock, 8);

    // GM memantau outlet B (belum di-override -> fallback ke stok default katalog)
    const gmStocksBranchB = await getOutletMerchStocksForStaff(
      { role: "GM", brandId: null, branchId: null },
      branchB.id
    );
    const branchBKaos1 = gmStocksBranchB.groups
      .find((g) => g.type === "KAOS")!
      .items.find((i) => i.rewardId === kaos1.id);
    assert.equal(branchBKaos1?.outletStock, 5);
    assert.equal(branchBKaos1?.hasOverride, false);

    console.log("✔ 5. getOutletMerchStocksForStaff & updateOutletMerchStockForActor per jenis/outlet lolos");
    console.log("\nSEMUA PENGUJIAN 3 JENIS MERCHANDISE (KAOS/TOPI/TUMBLER) LULUS ✅");
  } finally {
    await cleanup();
    await prisma.$disconnect();
  }
}

runTests().catch((err) => {
  console.error("❌ Uji gagal:", err);
  process.exit(1);
});
