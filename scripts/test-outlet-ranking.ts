import assert from "node:assert/strict";
import prisma from "../src/lib/prisma";
import {
  computeOutletRankingFromMetrics,
  getOutletMonthlyRanking,
  getOutletsMonthlyRankings,
} from "../src/lib/outlet-ranking";
import { fetchAdminDashboardData } from "../src/lib/dashboard-service";
import type { AuthenticatedStaff } from "../src/lib/staff-scope";

async function runTests() {
  console.log("=== UJI PERINGKAT OUTLET PUTIH / SILVER / GOLD (TICKET 06) ===");

  // Slice 1: Pure boundary & formula verification
  // 0 -> Putih
  const score0 = computeOutletRankingFromMetrics({
    greenDaysCount: 0,
    newMembersCount: 0,
  });
  assert.deepEqual(score0, {
    greenDaysCount: 0,
    repeatDaysTarget: 30,
    repeatDailyMemberTarget: 5,
    repeatScore: 0,
    newMembersCount: 0,
    newMembersTarget: 50,
    newMemberScore: 0,
    totalScore: 0,
    maxTotalScore: 150,
    tier: "Putih",
  });

  // 99 -> Putih (19 * 2.5 = 47.5 -> 48; 34 * 1.5 = 51 -> 48 + 51 = 99)
  const score99 = computeOutletRankingFromMetrics({
    greenDaysCount: 19,
    newMembersCount: 34,
  });
  assert.equal(score99.repeatScore, 48);
  assert.equal(score99.newMemberScore, 51);
  assert.equal(score99.totalScore, 99);
  assert.equal(score99.tier, "Putih");

  // 100 -> Silver (20 * 2.5 = 50; 33 * 1.5 = 49.5 -> 50 => 100)
  const score100 = computeOutletRankingFromMetrics({
    greenDaysCount: 20,
    newMembersCount: 33,
  });
  assert.equal(score100.repeatScore, 50);
  assert.equal(score100.newMemberScore, 50);
  assert.equal(score100.totalScore, 100);
  assert.equal(score100.tier, "Silver");

  // 149 -> Silver (30 * 2.5 = 75; 49 * 1.5 = 73.5 -> 74 => 149)
  const score149 = computeOutletRankingFromMetrics({
    greenDaysCount: 30,
    newMembersCount: 49,
  });
  assert.equal(score149.repeatScore, 75);
  assert.equal(score149.newMemberScore, 74);
  assert.equal(score149.totalScore, 149);
  assert.equal(score149.tier, "Silver");

  // 150 -> Gold (30 * 2.5 = 75; 50 * 1.5 = 75 => 150)
  const score150 = computeOutletRankingFromMetrics({
    greenDaysCount: 30,
    newMembersCount: 50,
  });
  assert.equal(score150.repeatScore, 75);
  assert.equal(score150.newMemberScore, 75);
  assert.equal(score150.totalScore, 150);
  assert.equal(score150.tier, "Gold");

  // Cap at 75 per indicator even when inputs exceed target
  const scoreCapped = computeOutletRankingFromMetrics({
    greenDaysCount: 40,
    newMembersCount: 120,
  });
  assert.equal(scoreCapped.repeatScore, 75);
  assert.equal(scoreCapped.newMemberScore, 75);
  assert.equal(scoreCapped.totalScore, 150);
  assert.equal(scoreCapped.tier, "Gold");

  // Cap still applies per indicator independently (e.g. 0 repeat + 100 new members -> 75 -> Putih)
  const scoreSingleCap = computeOutletRankingFromMetrics({
    greenDaysCount: 0,
    newMembersCount: 100,
  });
  assert.equal(scoreSingleCap.repeatScore, 0);
  assert.equal(scoreSingleCap.newMemberScore, 75);
  assert.equal(scoreSingleCap.totalScore, 75);
  assert.equal(scoreSingleCap.tier, "Putih");

  // Negative & NaN safety
  const scoreUnsafe = computeOutletRankingFromMetrics({
    greenDaysCount: -5,
    newMembersCount: Number.NaN,
  });
  assert.equal(scoreUnsafe.repeatScore, 0);
  assert.equal(scoreUnsafe.newMemberScore, 0);
  assert.equal(scoreUnsafe.totalScore, 0);
  assert.equal(scoreUnsafe.tier, "Putih");

  console.log("✔ Slice 1: Perhitungan & batas Peringkat Outlet (Putih/Silver/Gold) lolos");

  // Slice 2: DB-backed getOutletMonthlyRanking & getOutletsMonthlyRankings
  const brand = await prisma.brand.findUnique({
    where: { slug: "kopi-nuri-indonesia" },
    select: { id: true, name: true },
  });
  assert.ok(brand, "Brand kopi-nuri-indonesia harus ada");

  const suffix = Date.now().toString(36);
  const createdBranchIds: string[] = [];
  const createdUserIds: string[] = [];
  const createdMemberIds: string[] = [];

  try {
    const [branchA, branchB] = await Promise.all([
      prisma.branch.create({
        data: {
          brandId: brand.id,
          slug: `test-rank-a-${suffix}`,
          name: `Test Rank Outlet A ${suffix}`,
          isActive: true,
        },
      }),
      prisma.branch.create({
        data: {
          brandId: brand.id,
          slug: `test-rank-b-${suffix}`,
          name: `Test Rank Outlet B ${suffix}`,
          isActive: false,
        },
      }),
    ]);
    createdBranchIds.push(branchA.id, branchB.id);

    const [cashierA, smA, gmUser] = await Promise.all([
      prisma.user.create({
        data: {
          name: `Kasir Rank ${suffix}`,
          username: `kasir_rank_${suffix}`,
          passwordHash: "hash",
          role: "CASHIER",
          brandId: brand.id,
          branchId: branchA.id,
        },
      }),
      prisma.user.create({
        data: {
          name: `SM Rank ${suffix}`,
          username: `sm_rank_${suffix}`,
          passwordHash: "hash",
          role: "SM",
          brandId: brand.id,
          branchId: branchA.id,
        },
      }),
      prisma.user.create({
        data: {
          name: `GM Rank ${suffix}`,
          username: `gm_rank_${suffix}`,
          passwordHash: "hash",
          role: "GM",
        },
      }),
    ]);
    createdUserIds.push(cashierA.id, smA.id, gmUser.id);

    // 6 member lama terdaftar Juni 2024 (tidak masuk hitungan member baru Juli 2024)
    // Termasuk 1 member tepat di 2024-06-30 23:30 WIB (2024-06-30T16:30:00Z)
    const oldMembers = await Promise.all(
      Array.from({ length: 6 }, (_, idx) =>
        prisma.member.create({
          data: {
            brandId: brand.id,
            branchId: branchA.id,
            code: `TST-RNK-OLD-${suffix}-${idx}`,
            name: `Old Member ${idx}`,
            phone: `62871${String(Date.now()).slice(-6)}${idx}`,
            createdAt:
              idx === 5
                ? new Date("2024-06-30T16:30:00.000Z") // 2024-06-30 23:30 WIB
                : new Date("2024-06-20T05:00:00.000Z"),
          },
        })
      )
    );
    createdMemberIds.push(...oldMembers.map((m) => m.id));

    // 20 member baru terdaftar di Juli 2024 WIB pada branchA
    // Member index 0 tepat pada 2024-07-01 00:30 WIB (2024-06-30T17:30:00Z -> UTC masih Juni!)
    const julyNewMembers = await Promise.all(
      Array.from({ length: 20 }, (_, idx) =>
        prisma.member.create({
          data: {
            brandId: brand.id,
            branchId: branchA.id,
            code: `TST-RNK-NEW-${suffix}-${idx}`,
            name: `New Member ${idx}`,
            phone: `62872${String(Date.now()).slice(-5)}${String(idx).padStart(2, "0")}`,
            createdAt:
              idx === 0
                ? new Date("2024-06-30T17:30:00.000Z") // 2024-07-01 00:30 WIB
                : new Date("2024-07-07T02:00:00.000Z"), // 2024-07-07 09:00 WIB
          },
        })
      )
    );
    createdMemberIds.push(...julyNewMembers.map((m) => m.id));

    // Transaksi repeat pada Juli 2024:
    // - 2024-07-05: 5 oldMembers (0..4) -> GREEN (hari hijau #1)
    // - 2024-07-06: 5 oldMembers (0..4) -> GREEN (hari hijau #2)
    // - 2024-07-07: 4 oldMembers (0..3) valid + 1 oldMember (4) VOID + 1 julyNewMember (1) daftar hari sama -> 4 -> YELLOW (bukan hijau)
    // - 2024-07-08: 5 oldMembers (0..4) -> GREEN (hari hijau #3)
    await prisma.transaction.createMany({
      data: [
        ...[0, 1, 2, 3, 4].map((i) => ({
          brandId: brand.id,
          branchId: branchA.id,
          memberId: oldMembers[i].id,
          cashierId: cashierA.id,
          shift: "PAGI" as const,
          amount: 25000,
          pointsEarned: 10,
          isVoided: false,
          createdAt: new Date("2024-07-05T05:00:00.000Z"),
        })),
        ...[0, 1, 2, 3, 4].map((i) => ({
          brandId: brand.id,
          branchId: branchA.id,
          memberId: oldMembers[i].id,
          cashierId: cashierA.id,
          shift: "SIANG" as const,
          amount: 25000,
          pointsEarned: 10,
          isVoided: false,
          createdAt: new Date("2024-07-06T05:00:00.000Z"),
        })),
        ...[0, 1, 2, 3].map((i) => ({
          brandId: brand.id,
          branchId: branchA.id,
          memberId: oldMembers[i].id,
          cashierId: cashierA.id,
          shift: "PAGI" as const,
          amount: 25000,
          pointsEarned: 10,
          isVoided: false,
          createdAt: new Date("2024-07-07T05:00:00.000Z"),
        })),
        {
          brandId: brand.id,
          branchId: branchA.id,
          memberId: oldMembers[4].id,
          cashierId: cashierA.id,
          shift: "SIANG",
          amount: 25000,
          pointsEarned: 10,
          isVoided: true,
          voidReason: "Void uji",
          createdAt: new Date("2024-07-07T05:00:00.000Z"),
        },
        {
          brandId: brand.id,
          branchId: branchA.id,
          memberId: julyNewMembers[1].id,
          cashierId: cashierA.id,
          shift: "MALAM",
          amount: 25000,
          pointsEarned: 10,
          isVoided: false,
          createdAt: new Date("2024-07-07T11:00:00.000Z"),
        },
        ...[0, 1, 2, 3, 4].map((i) => ({
          brandId: brand.id,
          branchId: branchA.id,
          memberId: oldMembers[i].id,
          cashierId: cashierA.id,
          shift: "PAGI" as const,
          amount: 25000,
          pointsEarned: 10,
          isVoided: false,
          createdAt: new Date("2024-07-08T05:00:00.000Z"),
        })),
      ],
    });

    const testNow = new Date("2024-07-20T10:00:00.000Z"); // 2024-07-20 17:00 WIB

    const singleA = await getOutletMonthlyRanking(branchA.id, testNow);
    assert.equal(singleA.branchId, branchA.id);
    assert.equal(singleA.monthKey, "2024-07");
    assert.equal(singleA.from, "2024-07-01");
    assert.equal(singleA.to, "2024-07-20");
    assert.equal(singleA.greenDaysCount, 3);
    assert.equal(singleA.repeatScore, 8); // Math.round(3 * 2.5) = 8
    assert.equal(singleA.newMembersCount, 20);
    assert.equal(singleA.newMemberScore, 30); // Math.round(20 * 1.5) = 30
    assert.equal(singleA.totalScore, 38);
    assert.equal(singleA.tier, "Putih");

    const batch = await getOutletsMonthlyRankings({
      branches: [
        {
          id: branchB.id,
          name: branchB.name,
          brandId: brand.id,
          brandName: brand.name,
          isActive: branchB.isActive,
        },
        {
          id: branchA.id,
          name: branchA.name,
          brandId: brand.id,
          brandName: brand.name,
          isActive: branchA.isActive,
        },
      ],
      now: testNow,
    });

    assert.equal(batch.length, 2);
    assert.equal(batch[0].branchId, branchA.id, "Outlet skor tertinggi harus di urutan pertama");
    assert.equal(batch[0].totalScore, singleA.totalScore);
    assert.equal(batch[0].greenDaysCount, singleA.greenDaysCount);
    assert.equal(batch[0].newMembersCount, singleA.newMembersCount);
    assert.equal(batch[1].branchId, branchB.id);
    assert.equal(batch[1].totalScore, 0);
    assert.equal(batch[1].tier, "Putih");

    console.log("✔ Slice 2: Query DB peringkat bulanan outlet (single & batch + WIB boundary) lolos");

    // Slice 3: Integrasi ke fetchAdminDashboardData (SM & GM)
    const smActor: AuthenticatedStaff = {
      id: smA.id,
      name: smA.name,
      role: "SM",
      brandId: brand.id,
      branchId: branchA.id,
      brandName: brand.name,
      branchName: branchA.name,
    };
    const gmActor: AuthenticatedStaff = {
      id: gmUser.id,
      name: gmUser.name,
      role: "GM",
      brandId: null,
      branchId: null,
      brandName: null,
      branchName: null,
    };

    const smDash = await fetchAdminDashboardData(smActor, { now: testNow });
    assert.ok(smDash.smOutletRanking, "SM harus mendapat smOutletRanking");
    assert.equal(smDash.smOutletRanking.branchId, branchA.id);
    assert.equal(smDash.smOutletRanking.totalScore, 38);
    assert.equal(smDash.smOutletRanking.tier, "Putih");
    assert.equal(smDash.smOutletRanking.greenDaysCount, 3);
    assert.equal(smDash.smOutletRanking.newMembersCount, 20);
    assert.deepEqual(smDash.outletRankings, []);

    const gmDashBrand = await fetchAdminDashboardData(gmActor, {
      brandId: brand.id,
      now: testNow,
    });
    assert.equal(gmDashBrand.smOutletRanking, null);
    assert.ok(
      gmDashBrand.outletRankings.every((r) => r.brandId === brand.id),
      "Rekap peringkat GM harus mengikuti scope brandId"
    );
    const gmRankA = gmDashBrand.outletRankings.find((r) => r.branchId === branchA.id);
    const gmRankB = gmDashBrand.outletRankings.find((r) => r.branchId === branchB.id);
    assert.equal(gmRankA?.totalScore, 38);
    assert.equal(gmRankB?.totalScore, 0);

    const gmDashSingleBranch = await fetchAdminDashboardData(gmActor, {
      brandId: brand.id,
      branchId: branchB.id,
      now: testNow,
    });
    assert.equal(gmDashSingleBranch.outletRankings.length, 1);
    assert.equal(gmDashSingleBranch.outletRankings[0].branchId, branchB.id);

    console.log("✔ Slice 3: Integrasi Peringkat Outlet di fetchAdminDashboardData (SM & GM) lolos");
  } finally {
    if (createdBranchIds.length > 0) {
      await prisma.transaction.deleteMany({
        where: { branchId: { in: createdBranchIds } },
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
    await prisma.$disconnect();
  }
}

runTests().catch(async (err) => {
  console.error("Gagal:", err);
  await prisma.$disconnect();
  process.exit(1);
});
