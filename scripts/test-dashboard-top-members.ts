import assert from "node:assert/strict";
import prisma from "../src/lib/prisma";
import { fetchAdminDashboardData } from "../src/lib/dashboard-service";
import type { AuthenticatedStaff } from "../src/lib/staff-scope";
import { SETTING_KEYS } from "../src/lib/settings";
import {
  getMemberInitials,
  computeLeaderboardProportionPct,
  buildMemberDrilldownHref,
} from "../src/components/admin/top-members-card";

async function runTests() {
  console.log("=== UJI TOP 5 MEMBER LEADERBOARD (TICKET 02) ===");

  // --- Slice 1: Pure presentation helpers ---
  assert.equal(getMemberInitials("Budi Santoso"), "BS");
  assert.equal(getMemberInitials("Siti Nurhaliza Putri"), "SN");
  assert.equal(getMemberInitials("Ayu"), "AY");
  assert.equal(getMemberInitials("  rizky   pratama  "), "RP");
  assert.equal(getMemberInitials("A"), "A");
  assert.equal(getMemberInitials(""), "MB");
  assert.equal(getMemberInitials("   "), "MB");

  assert.equal(computeLeaderboardProportionPct(1500, 1500), 100);
  assert.equal(computeLeaderboardProportionPct(750, 1500), 50);
  assert.equal(computeLeaderboardProportionPct(500, 1500), 33);
  assert.equal(computeLeaderboardProportionPct(0, 1500), 0);
  assert.equal(computeLeaderboardProportionPct(200, 0), 0);
  assert.equal(computeLeaderboardProportionPct(-50, 500), 0);
  assert.equal(computeLeaderboardProportionPct(2000, 1500), 100);

  assert.equal(
    buildMemberDrilldownHref({
      code: "MBR-000042",
      brandId: "brand_nuri",
      branchId: "branch_concat",
    }),
    "/admin/member?brandId=brand_nuri&branchId=branch_concat&search=MBR-000042"
  );
  assert.equal(
    buildMemberDrilldownHref({
      code: "MBR-000001",
      brandId: "",
      branchId: "",
    }),
    "/admin/member?search=MBR-000001"
  );

  console.log("✔ Slice 1: Pure helpers (initials, proportion bar %, drilldown href) lolos");

  // --- Slice 2: DB-backed fetchAdminDashboardData topMembers ---
  const suffix = Date.now().toString(36);
  const createdBrandIds: string[] = [];
  const createdBranchIds: string[] = [];
  const createdUserIds: string[] = [];
  const createdMemberIds: string[] = [];
  const createdTransactionIds: string[] = [];
  const createdRedemptionIds: string[] = [];
  const createdRewardIds: string[] = [];

  try {
    const brandA = await prisma.brand.create({
      data: {
        slug: `test-tm-a-${suffix}`,
        name: `Test Brand TopM A ${suffix}`,
        isActive: true,
      },
    });
    const brandB = await prisma.brand.create({
      data: {
        slug: `test-tm-b-${suffix}`,
        name: `Test Brand TopM B ${suffix}`,
        isActive: true,
      },
    });
    createdBrandIds.push(brandA.id, brandB.id);

    // Custom Brand B thresholds to verify Brand-scoped Level Member calculation
    await prisma.setting.createMany({
      data: [
        { brandId: brandA.id, key: SETTING_KEYS.LEVEL_GOLD_MIN, value: "500" },
        { brandId: brandA.id, key: SETTING_KEYS.LEVEL_PLATINUM_MIN, value: "1500" },
        { brandId: brandB.id, key: SETTING_KEYS.LEVEL_GOLD_MIN, value: "200" },
        { brandId: brandB.id, key: SETTING_KEYS.LEVEL_PLATINUM_MIN, value: "500" },
      ],
    });

    const branchA1 = await prisma.branch.create({
      data: {
        brandId: brandA.id,
        slug: `test-tm-a1-${suffix}`,
        name: `Outlet TM A1 ${suffix}`,
        isActive: true,
      },
    });
    const branchA2 = await prisma.branch.create({
      data: {
        brandId: brandA.id,
        slug: `test-tm-a2-${suffix}`,
        name: `Outlet TM A2 ${suffix}`,
        isActive: true,
      },
    });
    const branchB1 = await prisma.branch.create({
      data: {
        brandId: brandB.id,
        slug: `test-tm-b1-${suffix}`,
        name: `Outlet TM B1 ${suffix}`,
        isActive: true,
      },
    });
    createdBranchIds.push(branchA1.id, branchA2.id, branchB1.id);

    const [gmUser, smA1User, cashierA1, cashierA2, cashierB1] = await Promise.all([
      prisma.user.create({
        data: {
          name: "Test GM TopM",
          username: `test_gm_tm_${suffix}`,
          passwordHash: "hash",
          role: "GM",
        },
      }),
      prisma.user.create({
        data: {
          name: "Test SM TopM",
          username: `test_sm_tm_${suffix}`,
          passwordHash: "hash",
          role: "SM",
          brandId: brandA.id,
          branchId: branchA1.id,
        },
      }),
      prisma.user.create({
        data: {
          name: "Test Cashier A1",
          username: `test_c_tm1_${suffix}`,
          passwordHash: "hash",
          role: "CASHIER",
          brandId: brandA.id,
          branchId: branchA1.id,
        },
      }),
      prisma.user.create({
        data: {
          name: "Test Cashier A2",
          username: `test_c_tm2_${suffix}`,
          passwordHash: "hash",
          role: "CASHIER",
          brandId: brandA.id,
          branchId: branchA2.id,
        },
      }),
      prisma.user.create({
        data: {
          name: "Test Cashier B1",
          username: `test_c_tmb1_${suffix}`,
          passwordHash: "hash",
          role: "CASHIER",
          brandId: brandB.id,
          branchId: branchB1.id,
        },
      }),
    ]);
    createdUserIds.push(
      gmUser.id,
      smA1User.id,
      cashierA1.id,
      cashierA2.id,
      cashierB1.id
    );

    const rewardA = await prisma.reward.create({
      data: {
        brandId: brandA.id,
        name: `Reward Uji TM ${suffix}`,
        pointsCost: 500,
        kind: "SINGLE",
        category: "DRINK",
      },
    });
    createdRewardIds.push(rewardA.id);

    const makeMember = async (opts: {
      tag: string;
      brandId: string;
      branchId: string;
      name: string;
      isActive?: boolean;
      createdAt?: Date;
    }) => {
      const m = await prisma.member.create({
        data: {
          brandId: opts.brandId,
          branchId: opts.branchId,
          code: `TST-TM-${opts.tag}-${suffix}`,
          name: opts.name,
          phone: `62866${opts.tag}${String(Date.now()).slice(-6)}`,
          isActive: opts.isActive ?? true,
          createdAt: opts.createdAt ?? new Date(),
        },
      });
      createdMemberIds.push(m.id);
      return m;
    };

    // 1. Platinum (1510 earned) tapi saldo rendah (110) setelah redeem 1400
    const mPlat = await makeMember({
      tag: "01",
      brandId: brandA.id,
      branchId: branchA1.id,
      name: "Budi Platinum Hemat",
    });
    // 2. Gold (610 earned) di outlet A2, saldo rendah (110) setelah redeem 500
    const mGold = await makeMember({
      tag: "02",
      brandId: brandA.id,
      branchId: branchA2.id,
      name: "Siti Gold Setia",
    });
    // 3. Silver (460 earned) tapi saldo BESAR (460) — harus di BAWAH Platinum & Gold!
    const mSilver = await makeMember({
      tag: "03",
      brandId: brandA.id,
      branchId: branchA1.id,
      name: "Agus Silver Saldo Besar",
    });
    // 4. Silver (210 earned) + transaksi void 5000 + refund pembatalan 500 (tidak menaikkan totalEarned)
    const mVoidRefund = await makeMember({
      tag: "04",
      brandId: brandA.id,
      branchId: branchA1.id,
      name: "Dewi Void Refund",
    });
    // 5 & 6. Tie-breaker: sama-sama 100 earned, mTieHighBal saldo 100, mTieLowBal saldo 50
    const mTieHighBal = await makeMember({
      tag: "05",
      brandId: brandA.id,
      branchId: branchA1.id,
      name: "Rina Tie Saldo Tinggi",
    });
    const mTieLowBal = await makeMember({
      tag: "06",
      brandId: brandA.id,
      branchId: branchA1.id,
      name: "Tono Tie Saldo Rendah",
    });
    // 7. Member nonaktif dengan 9999 earned -> harus dikecualikan
    const mInactive = await makeMember({
      tag: "07",
      brandId: brandA.id,
      branchId: branchA1.id,
      name: "Nonaktif Sultan",
      isActive: false,
    });
    // 8. Member Brand B dengan 300 earned (Gold menurut threshold Brand B = 200)
    const mBrandB = await makeMember({
      tag: "08",
      brandId: brandB.id,
      branchId: branchB1.id,
      name: "Eka Brand B Gold",
    });

    const createTx = async (
      brandId: string,
      branchId: string,
      memberId: string,
      cashierId: string,
      pointsEarned: number,
      isVoided = false
    ) => {
      const tx = await prisma.transaction.create({
        data: {
          brandId,
          branchId,
          memberId,
          cashierId,
          shift: "PAGI",
          amount: pointsEarned * 2000,
          pointsEarned,
          isVoided,
        },
      });
      createdTransactionIds.push(tx.id);
      return tx;
    };

    const txPlat = await createTx(brandA.id, branchA1.id, mPlat.id, cashierA1.id, 1500);
    const txGold = await createTx(brandA.id, branchA2.id, mGold.id, cashierA2.id, 600);
    const txSilver = await createTx(brandA.id, branchA1.id, mSilver.id, cashierA1.id, 400);
    const txVoidValid = await createTx(brandA.id, branchA1.id, mVoidRefund.id, cashierA1.id, 200);
    const txVoidExcluded = await createTx(brandA.id, branchA1.id, mVoidRefund.id, cashierA1.id, 5000, true);
    const txTieHigh = await createTx(brandA.id, branchA1.id, mTieHighBal.id, cashierA1.id, 90);
    const txTieLow = await createTx(brandA.id, branchA1.id, mTieLowBal.id, cashierA1.id, 90);
    const txInactive = await createTx(brandA.id, branchA1.id, mInactive.id, cashierA1.id, 9999);
    const txBrandB = await createTx(brandB.id, branchB1.id, mBrandB.id, cashierB1.id, 290);

    const redPlat = await prisma.redemption.create({
      data: {
        brandId: brandA.id,
        branchId: branchA1.id,
        memberId: mPlat.id,
        rewardId: rewardA.id,
        pointsSpent: 1400,
        voucherCode: `TST-TM-R1-${suffix}`,
        status: "USED",
      },
    });
    const redGold = await prisma.redemption.create({
      data: {
        brandId: brandA.id,
        branchId: branchA2.id,
        memberId: mGold.id,
        rewardId: rewardA.id,
        pointsSpent: 500,
        voucherCode: `TST-TM-R2-${suffix}`,
        status: "USED",
      },
    });
    const redTieLow = await prisma.redemption.create({
      data: {
        brandId: brandA.id,
        branchId: branchA1.id,
        memberId: mTieLowBal.id,
        rewardId: rewardA.id,
        pointsSpent: 50,
        voucherCode: `TST-TM-R3-${suffix}`,
        status: "USED",
      },
    });
    createdRedemptionIds.push(redPlat.id, redGold.id, redTieLow.id);

    await prisma.pointLedger.createMany({
      data: [
        // mPlat: 10 + 1500 - 1400 => totalEarned 1510, balance 110
        { brandId: brandA.id, branchId: branchA1.id, memberId: mPlat.id, points: 10, type: "BONUS" },
        { brandId: brandA.id, branchId: branchA1.id, memberId: mPlat.id, points: 1500, type: "EARN", transactionId: txPlat.id },
        { brandId: brandA.id, branchId: branchA1.id, memberId: mPlat.id, points: -1400, type: "REDEEM", redemptionId: redPlat.id },

        // mGold: 10 + 600 - 500 => totalEarned 610, balance 110
        { brandId: brandA.id, branchId: branchA2.id, memberId: mGold.id, points: 10, type: "BONUS" },
        { brandId: brandA.id, branchId: branchA2.id, memberId: mGold.id, points: 600, type: "EARN", transactionId: txGold.id },
        { brandId: brandA.id, branchId: branchA2.id, memberId: mGold.id, points: -500, type: "REDEEM", redemptionId: redGold.id },

        // mSilver: 10 + 400 + 50 => totalEarned 460, balance 460
        { brandId: brandA.id, branchId: branchA1.id, memberId: mSilver.id, points: 10, type: "BONUS" },
        { brandId: brandA.id, branchId: branchA1.id, memberId: mSilver.id, points: 400, type: "EARN", transactionId: txSilver.id },
        { brandId: brandA.id, branchId: branchA1.id, memberId: mSilver.id, points: 50, type: "ADJUST" },

        // mVoidRefund: 10 + 200 (valid) + 5000 (voided) + 500 (refund note) => totalEarned 210
        { brandId: brandA.id, branchId: branchA1.id, memberId: mVoidRefund.id, points: 10, type: "BONUS" },
        { brandId: brandA.id, branchId: branchA1.id, memberId: mVoidRefund.id, points: 200, type: "EARN", transactionId: txVoidValid.id },
        { brandId: brandA.id, branchId: branchA1.id, memberId: mVoidRefund.id, points: 5000, type: "EARN", transactionId: txVoidExcluded.id },
        { brandId: brandA.id, branchId: branchA1.id, memberId: mVoidRefund.id, points: 500, type: "ADJUST", note: `Pembatalan penukaran KN-TM-${suffix}: uji` },

        // mTieHighBal: 10 + 90 => totalEarned 100, balance 100
        { brandId: brandA.id, branchId: branchA1.id, memberId: mTieHighBal.id, points: 10, type: "BONUS" },
        { brandId: brandA.id, branchId: branchA1.id, memberId: mTieHighBal.id, points: 90, type: "EARN", transactionId: txTieHigh.id },

        // mTieLowBal: 10 + 90 - 50 => totalEarned 100, balance 50
        { brandId: brandA.id, branchId: branchA1.id, memberId: mTieLowBal.id, points: 10, type: "BONUS" },
        { brandId: brandA.id, branchId: branchA1.id, memberId: mTieLowBal.id, points: 90, type: "EARN", transactionId: txTieLow.id },
        { brandId: brandA.id, branchId: branchA1.id, memberId: mTieLowBal.id, points: -50, type: "REDEEM", redemptionId: redTieLow.id },

        // mInactive: 10 + 9999
        { brandId: brandA.id, branchId: branchA1.id, memberId: mInactive.id, points: 10, type: "BONUS" },
        { brandId: brandA.id, branchId: branchA1.id, memberId: mInactive.id, points: 9999, type: "EARN", transactionId: txInactive.id },

        // mBrandB: 10 + 290 => totalEarned 300 (Gold in Brand B!)
        { brandId: brandB.id, branchId: branchB1.id, memberId: mBrandB.id, points: 10, type: "BONUS" },
        { brandId: brandB.id, branchId: branchB1.id, memberId: mBrandB.id, points: 290, type: "EARN", transactionId: txBrandB.id },
      ],
    });

    const gmActor: AuthenticatedStaff = {
      id: gmUser.id,
      name: gmUser.name,
      role: "GM",
      brandId: null,
      branchId: null,
      brandName: null,
      branchName: null,
    };

    const smA1Actor: AuthenticatedStaff = {
      id: smA1User.id,
      name: smA1User.name,
      role: "SM",
      brandId: brandA.id,
      branchId: branchA1.id,
      brandName: brandA.name,
      branchName: branchA1.name,
    };

    // 1. GM scoped to Brand A (lintas outlet A1 & A2)
    const dashBrandA = await fetchAdminDashboardData(gmActor, {
      brandId: brandA.id,
      period: "HARIAN", // Perolehan Poin tetap keseluruhan (all-time)
    });

    assert.equal(dashBrandA.topMembers.length, 5, "Top 5 Brand A harus berisi 5 member aktif");
    assert.deepEqual(
      dashBrandA.topMembers.map((m) => m.id),
      [mPlat.id, mGold.id, mSilver.id, mVoidRefund.id, mTieHighBal.id],
      "Urutan harus berdasarkan Perolehan Poin (totalEarned) menurun, bukan Saldo Poin"
    );

    assert.equal(dashBrandA.topMembers[0].totalEarned, 1510);
    assert.equal(dashBrandA.topMembers[0].balance, 110);
    assert.equal(dashBrandA.topMembers[0].level, "Platinum");
    assert.equal(dashBrandA.topMembers[0].brandId, brandA.id);
    assert.equal(dashBrandA.topMembers[0].brandName, brandA.name);
    assert.equal(dashBrandA.topMembers[0].branchId, branchA1.id);
    assert.equal(dashBrandA.topMembers[0].branchName, branchA1.name);

    assert.equal(dashBrandA.topMembers[1].totalEarned, 610);
    assert.equal(dashBrandA.topMembers[1].balance, 110);
    assert.equal(dashBrandA.topMembers[1].level, "Gold");
    assert.equal(dashBrandA.topMembers[1].branchId, branchA2.id);
    assert.equal(dashBrandA.topMembers[1].branchName, branchA2.name);

    assert.equal(dashBrandA.topMembers[2].totalEarned, 460);
    assert.equal(dashBrandA.topMembers[2].balance, 460);
    assert.equal(dashBrandA.topMembers[2].level, "Silver");

    assert.equal(dashBrandA.topMembers[3].totalEarned, 210);
    assert.equal(dashBrandA.topMembers[4].totalEarned, 100);
    assert.equal(dashBrandA.topMembers[4].balance, 100);

    // 2. GM scoped to Outlet A1 saja -> mGold (A2) hilang, mTieLowBal (A1) naik ke #5
    const dashBranchA1 = await fetchAdminDashboardData(gmActor, {
      brandId: brandA.id,
      branchId: branchA1.id,
    });
    assert.deepEqual(
      dashBranchA1.topMembers.map((m) => m.id),
      [mPlat.id, mSilver.id, mVoidRefund.id, mTieHighBal.id, mTieLowBal.id]
    );

    // 3. SM Outlet A1 -> sama dengan scope outlet A1
    const dashSmA1 = await fetchAdminDashboardData(smA1Actor, {});
    assert.deepEqual(
      dashSmA1.topMembers.map((m) => m.id),
      [mPlat.id, mSilver.id, mVoidRefund.id, mTieHighBal.id, mTieLowBal.id]
    );

    // 4. Brand B -> isolasi & threshold Gold = 200 khusus Brand B
    const dashBrandB = await fetchAdminDashboardData(gmActor, {
      brandId: brandB.id,
    });
    assert.equal(dashBrandB.topMembers.length, 1);
    assert.equal(dashBrandB.topMembers[0].id, mBrandB.id);
    assert.equal(dashBrandB.topMembers[0].totalEarned, 300);
    assert.equal(dashBrandB.topMembers[0].level, "Gold");
    assert.equal(dashBrandB.topMembers[0].brandName, brandB.name);

    console.log("✔ Slice 2: fetchAdminDashboardData topMembers (Perolehan Poin, tie-break, Brand/Outlet isolation) lolos");
  } finally {
    if (createdMemberIds.length > 0) {
      await prisma.pointLedger.deleteMany({
        where: { memberId: { in: createdMemberIds } },
      });
    }
    if (createdRedemptionIds.length > 0) {
      await prisma.redemption.deleteMany({
        where: { id: { in: createdRedemptionIds } },
      });
    }
    if (createdTransactionIds.length > 0) {
      await prisma.transaction.deleteMany({
        where: { id: { in: createdTransactionIds } },
      });
    }
    if (createdRewardIds.length > 0) {
      await prisma.reward.deleteMany({
        where: { id: { in: createdRewardIds } },
      });
    }
    if (createdMemberIds.length > 0) {
      await prisma.member.deleteMany({
        where: { id: { in: createdMemberIds } },
      });
    }
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    if (createdBranchIds.length > 0) {
      await prisma.branch.deleteMany({
        where: { id: { in: createdBranchIds } },
      });
    }
    if (createdBrandIds.length > 0) {
      await prisma.setting.deleteMany({
        where: { brandId: { in: createdBrandIds } },
      });
      await prisma.brand.deleteMany({
        where: { id: { in: createdBrandIds } },
      });
    }
    await prisma.$disconnect();
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
