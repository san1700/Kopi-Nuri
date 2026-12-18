import assert from "node:assert/strict";
import { hash } from "bcryptjs";
import prisma from "../src/lib/prisma";
import {
  REWARD_POINT_TIERS,
  RewardSchema,
  countRewardsByPointTier,
  createRewardForActor,
  filterRewardsByPointTier,
  listRewardsForStaff,
  updateRewardForActor,
} from "../src/lib/reward-catalog";
import { OFFICIAL_KOPI_NURI_REWARDS } from "../prisma/brand-outlet-data";

async function runTests() {
  console.log("=== UJI KATALOG REWARD GM: SEMUA BRAND & PAKET POIN (100/500/1000) ===");

  const suffix = Date.now().toString(36);
  const gmUsername = `test_gm_rew_${suffix}`;
  const smUsername = `test_sm_rew_${suffix}`;

  const createdUserIds: string[] = [];
  const createdRewardIds: string[] = [];

  async function cleanup() {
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
    // 1. Verifikasi konstanta & fungsi murni tier poin (100 / 500 / 1000)
    assert.deepEqual([...REWARD_POINT_TIERS], [100, 500, 1000]);

    const sampleItems = [
      { id: "r1", pointsCost: 100, kind: "SINGLE", isBundleOption: true },
      { id: "r2", pointsCost: 500, kind: "SINGLE", isBundleOption: true },
      { id: "r3", pointsCost: 500, kind: "SINGLE", isBundleOption: false },
      { id: "r4", pointsCost: 1000, kind: "BUNDLE", isBundleOption: false },
      { id: "r5", pointsCost: 1000, kind: "SINGLE", isBundleOption: true },
      { id: "r6", pointsCost: 1000, kind: "MERCH", isBundleOption: false },
    ];

    const counts = countRewardsByPointTier(sampleItems);
    assert.deepEqual(counts, { ALL: 6, "100": 1, "500": 2, "1000": 3 });

    assert.deepEqual(
      filterRewardsByPointTier(sampleItems, "ALL").map((r) => r.id),
      ["r1", "r2", "r3", "r4", "r5", "r6"]
    );
    assert.deepEqual(
      filterRewardsByPointTier(sampleItems, "100").map((r) => r.id),
      ["r1"]
    );
    assert.deepEqual(
      filterRewardsByPointTier(sampleItems, "500").map((r) => r.id),
      ["r2", "r3"]
    );
    assert.deepEqual(
      filterRewardsByPointTier(sampleItems, "1000").map((r) => r.id),
      ["r4", "r5", "r6"]
    );

    // Juga dukung field `pointCost` dari payload Member Portal (getMemberRewardCatalog)
    const memberCatalogSample = [
      { id: "m1", pointCost: 100, kind: "SINGLE", isRedeemableAlone: true },
      { id: "m2", pointCost: 500, kind: "SINGLE", isRedeemableAlone: true },
      { id: "m3", pointCost: 1000, kind: "BUNDLE", isRedeemableAlone: true },
    ];
    assert.deepEqual(countRewardsByPointTier(memberCatalogSample), {
      ALL: 3,
      "100": 1,
      "500": 1,
      "1000": 1,
    });
    assert.deepEqual(
      filterRewardsByPointTier(memberCatalogSample, "1000").map((r) => r.id),
      ["m3"]
    );
    console.log("✔ 1. Konstanta, hitungan, dan filter tier 100 / 500 / 1000 lolos");

    // 2. Validasi Zod RewardSchema menolak nominal selain 100 / 500 / 1000
    for (const invalidCost of [0, -100, 50, 150, 250, 999, 1500]) {
      const parsed = RewardSchema.safeParse({
        name: "Test Invalid Tier",
        pointsCost: invalidCost,
        kind: "SINGLE",
      });
      assert.equal(
        parsed.success,
        false,
        `pointsCost=${invalidCost} wajib ditolak oleh RewardSchema`
      );
    }
    for (const validCost of [100, 500, 1000]) {
      const parsed = RewardSchema.safeParse({
        name: "Test Valid Tier",
        pointsCost: validCost,
        kind: "SINGLE",
      });
      assert.equal(
        parsed.success,
        true,
        `pointsCost=${validCost} wajib diterima oleh RewardSchema`
      );
    }
    for (const invalidBundleCost of [100, 500]) {
      const parsed = RewardSchema.safeParse({
        name: "Test Invalid Bundle Tier",
        pointsCost: invalidBundleCost,
        kind: "BUNDLE",
      });
      assert.equal(
        parsed.success,
        false,
        `BUNDLE dengan pointsCost=${invalidBundleCost} wajib ditolak oleh RewardSchema`
      );
    }
    const validBundleParsed = RewardSchema.safeParse({
      name: "Test Valid Bundle Tier",
      pointsCost: 1000,
      kind: "BUNDLE",
    });
    assert.equal(
      validBundleParsed.success,
      true,
      "BUNDLE dengan pointsCost=1000 wajib diterima oleh RewardSchema"
    );
    console.log("✔ 2. Validasi Zod RewardSchema mengunci pointsCost ke 100 | 500 | 1000 & BUNDLE ke 1000");

    // 3. Verifikasi data seed resmi selaras dengan 100 / 500 / 1000
    assert.ok(OFFICIAL_KOPI_NURI_REWARDS.length >= 18);
    for (const r of OFFICIAL_KOPI_NURI_REWARDS) {
      assert.ok(
        (REWARD_POINT_TIERS as readonly number[]).includes(r.pointsCost),
        `Seed reward "${r.name}" harus bertier 100/500/1000, ditemukan ${r.pointsCost}`
      );
    }
    const seedBundle = OFFICIAL_KOPI_NURI_REWARDS.find((r) => r.kind === "BUNDLE");
    assert.ok(seedBundle && seedBundle.pointsCost === 1000, "Paket 1000 Poin wajib ada di tier 1000");
    console.log("✔ 3. Konsistensi seed OFFICIAL_KOPI_NURI_REWARDS pada tier 100/500/1000 lolos");

    // 4. Persiapkan brand & user GM / SM uji di DB
    const brands = await prisma.brand.findMany({
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
      take: 2,
      include: { branches: { take: 1 } },
    });
    assert.ok(brands.length >= 2, "Minimal 2 brand tersedia di database untuk uji lintas brand");
    const brandA = brands[0];
    const brandB = brands[1];
    const branchA = brandA.branches[0];
    assert.ok(branchA, "Brand utama harus memiliki minimal 1 outlet");

    const passHash = await hash("TestPass!123", 10);
    const gmUser = await prisma.user.create({
      data: {
        name: "Test GM Reward",
        username: gmUsername,
        passwordHash: passHash,
        role: "GM",
        isActive: true,
      },
    });
    createdUserIds.push(gmUser.id);

    const smUser = await prisma.user.create({
      data: {
        name: "Test SM Reward",
        username: smUsername,
        passwordHash: passHash,
        role: "SM",
        isActive: true,
        brandId: brandA.id,
        branchId: branchA.id,
      },
    });
    createdUserIds.push(smUser.id);

    // 5. createRewardForActor menolak non-GM, brandId="ALL", dan pointsCost invalid
    await assert.rejects(
      () =>
        createRewardForActor(smUser.id, {
          brandId: brandA.id,
          name: `Test SM Forbidden ${suffix}`,
          pointsCost: 100,
          kind: "SINGLE",
          category: "DRINK",
          isBundleOption: false,
          isRedeemableAlone: true,
          isActive: true,
        }),
      /GM/i
    );

    await assert.rejects(
      () =>
        createRewardForActor(gmUser.id, {
          brandId: "ALL",
          name: `Test All Brand Forbidden ${suffix}`,
          pointsCost: 100,
          kind: "SINGLE",
          category: "DRINK",
          isBundleOption: false,
          isRedeemableAlone: true,
          isActive: true,
        }),
      /Brand/i
    );

    await assert.rejects(
      () =>
        createRewardForActor(gmUser.id, {
          brandId: brandA.id,
          name: `Test Invalid Tier ${suffix}`,
          pointsCost: 250 as unknown as 100,
          kind: "SINGLE",
          category: "DRINK",
          isBundleOption: false,
          isRedeemableAlone: true,
          isActive: true,
        }),
      /100, 500, atau 1000/i
    );

    await assert.rejects(
      () =>
        createRewardForActor(gmUser.id, {
          brandId: brandA.id,
          name: `Test Invalid Bundle Cost ${suffix}`,
          pointsCost: 500,
          kind: "BUNDLE",
          category: null,
          isBundleOption: false,
          isRedeemableAlone: true,
          isActive: true,
        }),
      /1\.?000/i
    );
    console.log("✔ 4-5. Otorisasi GM & penolakan brandId='ALL' / pointsCost non-tier / BUNDLE != 1000 lolos");

    // 6. Buat reward lintas brand + opsi Paket 1000 (isBundleOption=true, isRedeemableAlone=false)
    const createdA = await createRewardForActor(gmUser.id, {
      brandId: brandA.id,
      name: `Test Reward A 100 ${suffix}`,
      pointsCost: 100,
      kind: "SINGLE",
      category: "DRINK",
      isBundleOption: false,
      isRedeemableAlone: true,
      isActive: true,
    });
    createdRewardIds.push(createdA.id);

    const createdBundleOpt = await createRewardForActor(gmUser.id, {
      brandId: brandA.id,
      name: `Test Opsi Paket 1000 ${suffix}`,
      pointsCost: 1000,
      kind: "SINGLE",
      category: "SNACK",
      isBundleOption: true,
      isRedeemableAlone: false,
      isActive: true,
    });
    createdRewardIds.push(createdBundleOpt.id);

    const createdB = await createRewardForActor(gmUser.id, {
      brandId: brandB.id,
      name: `Test Reward B 500 ${suffix}`,
      pointsCost: 500,
      kind: "SINGLE",
      category: "FOOD",
      isBundleOption: false,
      isRedeemableAlone: true,
      isActive: true,
    });
    createdRewardIds.push(createdB.id);

    assert.equal(createdBundleOpt.isBundleOption, true);
    assert.equal(createdBundleOpt.isRedeemableAlone, false);
    assert.equal(createdBundleOpt.pointsCost, 1000);

    // Update ke 500 tetap mempertahankan isBundleOption=true
    const updatedBundleOpt = await updateRewardForActor(gmUser.id, createdBundleOpt.id, {
      brandId: brandA.id,
      name: `Test Opsi Paket 1000 Updated ${suffix}`,
      pointsCost: 500,
      kind: "SINGLE",
      category: "SNACK",
      isBundleOption: true,
      isRedeemableAlone: false,
      isActive: true,
    });
    assert.equal(updatedBundleOpt.pointsCost, 500);
    assert.equal(updatedBundleOpt.isBundleOption, true);
    assert.equal(updatedBundleOpt.isRedeemableAlone, false);
    console.log("✔ 6. Create/Update reward + kelangsungan isBundleOption Paket 1000 lolos");

    // 7. Uji filter "ALL" (Semua Brand) untuk GM vs scoping untuk SM
    const gmAllBrands = await listRewardsForStaff(
      { role: "GM", brandId: null, branchId: null },
      { onlyActive: false, requestedBrandId: "ALL" }
    );
    const foundAInAll = gmAllBrands.find((r) => r.id === createdA.id);
    const foundBInAll = gmAllBrands.find((r) => r.id === createdB.id);
    assert.ok(foundAInAll && foundAInAll.brand?.name === brandA.name);
    assert.ok(foundBInAll && foundBInAll.brand?.name === brandB.name);

    const gmTier500 = await listRewardsForStaff(
      { role: "GM", brandId: null, branchId: null },
      { onlyActive: false, requestedBrandId: "ALL", pointTier: "500" }
    );
    assert.ok(gmTier500.some((r) => r.id === createdB.id));
    assert.ok(gmTier500.some((r) => r.id === createdBundleOpt.id));
    assert.ok(!gmTier500.some((r) => r.id === createdA.id));

    const gmOnlyBrandB = await listRewardsForStaff(
      { role: "GM", brandId: null, branchId: null },
      { onlyActive: false, requestedBrandId: brandB.id }
    );
    assert.ok(gmOnlyBrandB.some((r) => r.id === createdB.id));
    assert.ok(!gmOnlyBrandB.some((r) => r.id === createdA.id));

    // SM meminta "ALL" tetap terkunci ke brandA
    const smList = await listRewardsForStaff(
      { role: "SM", brandId: brandA.id, branchId: branchA.id },
      { onlyActive: false, requestedBrandId: "ALL" }
    );
    assert.ok(smList.some((r) => r.id === createdA.id));
    assert.ok(!smList.some((r) => r.id === createdB.id));
    console.log("✔ 7. Filter 'ALL' (Semua Brand) + tier poin + scope SM lolos");

    console.log("\nSEMUA PENGUJIAN KATALOG REWARD TIER POIN & SEMUA BRAND LULUS ✅");
  } finally {
    await cleanup();
    await prisma.$disconnect();
  }
}

runTests().catch((err) => {
  console.error("❌ Uji gagal:", err);
  process.exit(1);
});
