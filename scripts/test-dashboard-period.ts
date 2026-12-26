import assert from "node:assert/strict";
import prisma from "../src/lib/prisma";
import {
  resolveDashboardPeriod,
  buildPeriodChartSkeleton,
  getChartBucketKey,
  sevenDayTrend,
} from "../src/lib/dashboard-metrics";
import {
  fetchAdminDashboardData,
  fetchTopMemberPage,
  fetchWaitingVoucherPage,
} from "../src/lib/dashboard-service";
import type { AuthenticatedStaff } from "../src/lib/staff-scope";

async function runTests() {
  console.log("=== UJI FILTER PERIODE DASHBOARD & GRAFIK BRAND/OUTLET ===");

  // --- Slice 1: Pure period resolution & WIB timezone boundary ---
  const wibMidnightPlus30 = new Date("2026-12-18T17:30:00.000Z"); // 2026-12-19 00:30 WIB

  const harian = resolveDashboardPeriod({
    period: "HARIAN",
    now: wibMidnightPlus30,
  });
  assert.equal(harian.period, "HARIAN");
  assert.equal(harian.fromStr, "2026-12-19");
  assert.equal(harian.toStr, "2026-12-19");
  assert.equal(harian.startDate.toISOString(), "2026-12-18T17:00:00.000Z");
  assert.equal(harian.endDate.toISOString(), "2026-12-19T16:59:59.999Z");
  assert.equal(harian.granularity, "HOUR");
  assert.equal(buildPeriodChartSkeleton(harian).length, 24);
  assert.equal(getChartBucketKey(wibMidnightPlus30, "HOUR"), "00");

  const mingguan = resolveDashboardPeriod({
    period: "MINGGUAN",
    now: wibMidnightPlus30,
  });
  assert.equal(mingguan.period, "MINGGUAN");
  assert.equal(mingguan.fromStr, "2026-12-13");
  assert.equal(mingguan.toStr, "2026-12-19");
  assert.equal(mingguan.startDate.toISOString(), "2026-12-12T17:00:00.000Z");
  assert.equal(mingguan.endDate.toISOString(), "2026-12-19T16:59:59.999Z");
  assert.equal(mingguan.dayCount, 7);
  assert.equal(mingguan.granularity, "DAY");
  assert.equal(buildPeriodChartSkeleton(mingguan).length, 7);

  const bulanan = resolveDashboardPeriod({
    period: "BULANAN",
    now: wibMidnightPlus30,
  });
  assert.equal(bulanan.period, "BULANAN");
  assert.equal(bulanan.fromStr, "2026-12-01");
  assert.equal(bulanan.toStr, "2026-12-19");
  assert.equal(bulanan.startDate.toISOString(), "2026-11-30T17:00:00.000Z");
  assert.equal(bulanan.endDate.toISOString(), "2026-12-19T16:59:59.999Z");
  assert.equal(bulanan.dayCount, 19);
  assert.equal(bulanan.granularity, "DAY");
  assert.equal(buildPeriodChartSkeleton(bulanan).length, 19);

  // Tren 7 hari: 5 kini, +2 hari ini (WIB) dan +1 dua hari lalu
  assert.deepEqual(
    sevenDayTrend(
      5,
      [
        { createdAt: wibMidnightPlus30, delta: 2 },
        { createdAt: new Date("2026-12-17T10:00:00.000Z"), delta: 1 },
      ],
      wibMidnightPlus30
    ),
    [2, 2, 2, 2, 3, 3, 5]
  );

  const customSwapped = resolveDashboardPeriod({
    period: "CUSTOM",
    from: "2026-11-20",
    to: "2026-11-10",
    now: wibMidnightPlus30,
  });
  assert.equal(customSwapped.period, "CUSTOM");
  assert.equal(customSwapped.fromStr, "2026-11-10");
  assert.equal(customSwapped.toStr, "2026-11-20");
  assert.equal(customSwapped.dayCount, 11);
  assert.equal(customSwapped.startDate.toISOString(), "2026-11-09T17:00:00.000Z");
  assert.equal(customSwapped.endDate.toISOString(), "2026-11-20T16:59:59.999Z");

  const fallback = resolveDashboardPeriod({
    period: "INVALID",
    now: wibMidnightPlus30,
  });
  assert.equal(fallback.period, "MINGGUAN");
  assert.equal(fallback.fromStr, "2026-12-13");
  assert.equal(fallback.toStr, "2026-12-19");

  console.log("✔ Slice 1: resolveDashboardPeriod & bucket skeleton lolos");

  // --- Slice 2: DB-backed KPI Transaksi Member & Brand/Outlet comparison ---
  const suffix = Date.now().toString(36);
  const createdUserIds: string[] = [];
  const createdMemberIds: string[] = [];
  const createdTxIds: string[] = [];

  try {
    const nuriBrand = await prisma.brand.findUnique({
      where: { slug: "kopi-nuri-indonesia" },
      select: { id: true, name: true },
    });
    const bentoBrand = await prisma.brand.findUnique({
      where: { slug: "bento-kopi-indonesia" },
      select: { id: true, name: true },
    });
    assert.ok(nuriBrand, "Brand kopi-nuri-indonesia harus tersedia");
    assert.ok(bentoBrand, "Brand bento-kopi-indonesia harus tersedia");

    const concatBranch = await prisma.branch.findUnique({
      where: { slug: "kopi-nuri-concat" },
      select: { id: true, name: true, brandId: true },
    });
    const seturanBranch = await prisma.branch.findUnique({
      where: { slug: "kopi-nuri-seturan" },
      select: { id: true, name: true, brandId: true },
    });
    const nologatenBranch = await prisma.branch.findUnique({
      where: { slug: "bento-kopi-nologaten" },
      select: { id: true, name: true, brandId: true },
    });
    assert.ok(concatBranch, "Branch kopi-nuri-concat harus tersedia");
    assert.ok(seturanBranch, "Branch kopi-nuri-seturan harus tersedia");
    assert.ok(nologatenBranch, "Branch bento-kopi-nologaten harus tersedia");

    const [gmUser, smConcatUser, cashierConcatUser, cashierSeturanUser, cashierBentoUser] =
      await Promise.all([
        prisma.user.create({
          data: {
            name: "Test GM Dash",
            username: `test_gm_dash_${suffix}`,
            passwordHash: "hash",
            role: "GM",
          },
          select: { id: true, name: true },
        }),
        prisma.user.create({
          data: {
            name: "Test SM Concat Dash",
            username: `test_sm_dash_${suffix}`,
            passwordHash: "hash",
            role: "SM",
            brandId: nuriBrand.id,
            branchId: concatBranch.id,
          },
          select: { id: true, name: true },
        }),
        prisma.user.create({
          data: {
            name: "Test Cashier Concat Dash",
            username: `test_c1_dash_${suffix}`,
            passwordHash: "hash",
            role: "CASHIER",
            brandId: nuriBrand.id,
            branchId: concatBranch.id,
          },
          select: { id: true },
        }),
        prisma.user.create({
          data: {
            name: "Test Cashier Seturan Dash",
            username: `test_c2_dash_${suffix}`,
            passwordHash: "hash",
            role: "CASHIER",
            brandId: nuriBrand.id,
            branchId: seturanBranch.id,
          },
          select: { id: true },
        }),
        prisma.user.create({
          data: {
            name: "Test Cashier Bento Dash",
            username: `test_c3_dash_${suffix}`,
            passwordHash: "hash",
            role: "CASHIER",
            brandId: bentoBrand.id,
            branchId: nologatenBranch.id,
          },
          select: { id: true },
        }),
      ]);
    createdUserIds.push(
      gmUser.id,
      smConcatUser.id,
      cashierConcatUser.id,
      cashierSeturanUser.id,
      cashierBentoUser.id
    );

    const [mConcat, mSeturan, mBento] = await Promise.all([
      prisma.member.create({
        data: {
          brandId: nuriBrand.id,
          branchId: concatBranch.id,
          code: `TST-D1-${suffix}`,
          name: "Member Uji Dash Concat",
          phone: `62881${String(Date.now()).slice(-7)}1`,
          createdAt: new Date("2024-05-01T05:00:00.000Z"),
        },
        select: { id: true },
      }),
      prisma.member.create({
        data: {
          brandId: nuriBrand.id,
          branchId: seturanBranch.id,
          code: `TST-D2-${suffix}`,
          name: "Member Uji Dash Seturan",
          phone: `62882${String(Date.now()).slice(-7)}2`,
          createdAt: new Date("2024-05-01T05:00:00.000Z"),
        },
        select: { id: true },
      }),
      prisma.member.create({
        data: {
          brandId: bentoBrand.id,
          branchId: nologatenBranch.id,
          code: `TST-D3-${suffix}`,
          name: "Member Uji Dash Bento",
          phone: `62883${String(Date.now()).slice(-7)}3`,
          createdAt: new Date("2024-05-01T05:00:00.000Z"),
        },
        select: { id: true },
      }),
    ]);
    createdMemberIds.push(mConcat.id, mSeturan.id, mBento.id);

    // Reference time: 2024-06-15 17:00:00 WIB (isolated historical month)
    const testNow = new Date("2024-06-15T10:00:00.000Z");

    const txs = await Promise.all([
      // tx1: Concat, 2024-06-15 10:00 WIB (HARIAN)
      prisma.transaction.create({
        data: {
          brandId: nuriBrand.id,
          branchId: concatBranch.id,
          memberId: mConcat.id,
          cashierId: cashierConcatUser.id,
          shift: "PAGI",
          amount: 50000,
          pointsEarned: 25,
          createdAt: new Date("2024-06-15T03:00:00.000Z"),
        },
        select: { id: true },
      }),
      // tx2: Concat, 2024-06-15 00:30 WIB (HARIAN in WIB, June 14 in UTC!)
      prisma.transaction.create({
        data: {
          brandId: nuriBrand.id,
          branchId: concatBranch.id,
          memberId: mConcat.id,
          cashierId: cashierConcatUser.id,
          shift: "MALAM",
          amount: 30000,
          pointsEarned: 15,
          createdAt: new Date("2024-06-14T17:30:00.000Z"),
        },
        select: { id: true },
      }),
      // tx3: Seturan, 2024-06-12 13:00 WIB (MINGGUAN, not HARIAN)
      prisma.transaction.create({
        data: {
          brandId: nuriBrand.id,
          branchId: seturanBranch.id,
          memberId: mSeturan.id,
          cashierId: cashierSeturanUser.id,
          shift: "SIANG",
          amount: 40000,
          pointsEarned: 20,
          createdAt: new Date("2024-06-12T06:00:00.000Z"),
        },
        select: { id: true },
      }),
      // tx4: Bento Nologaten, 2024-06-03 11:00 WIB (BULANAN, not MINGGUAN)
      prisma.transaction.create({
        data: {
          brandId: bentoBrand.id,
          branchId: nologatenBranch.id,
          memberId: mBento.id,
          cashierId: cashierBentoUser.id,
          shift: "PAGI",
          amount: 100000,
          pointsEarned: 50,
          createdAt: new Date("2024-06-03T04:00:00.000Z"),
        },
        select: { id: true },
      }),
      // tx5: Voided at Concat on 2024-06-15 (must be excluded!)
      prisma.transaction.create({
        data: {
          brandId: nuriBrand.id,
          branchId: concatBranch.id,
          memberId: mConcat.id,
          cashierId: cashierConcatUser.id,
          shift: "PAGI",
          amount: 999000,
          pointsEarned: 495,
          isVoided: true,
          createdAt: new Date("2024-06-15T04:00:00.000Z"),
        },
        select: { id: true },
      }),
      // tx6: Concat, 2024-05-20 12:00 WIB (CUSTOM Mei only)
      prisma.transaction.create({
        data: {
          brandId: nuriBrand.id,
          branchId: concatBranch.id,
          memberId: mConcat.id,
          cashierId: cashierConcatUser.id,
          shift: "SIANG",
          amount: 60000,
          pointsEarned: 30,
          createdAt: new Date("2024-05-20T05:00:00.000Z"),
        },
        select: { id: true },
      }),
    ]);
    createdTxIds.push(...txs.map((t) => t.id));

    const gmActor: AuthenticatedStaff = {
      id: gmUser.id,
      name: gmUser.name,
      role: "GM",
      brandId: null,
      branchId: null,
      brandName: null,
      branchName: null,
    };

    const smConcatActor: AuthenticatedStaff = {
      id: smConcatUser.id,
      name: smConcatUser.name,
      role: "SM",
      brandId: nuriBrand.id,
      branchId: concatBranch.id,
      brandName: nuriBrand.name,
      branchName: concatBranch.name,
    };

    // A. GM HARIAN (ALL brands)
    const gmHarian = await fetchAdminDashboardData(gmActor, {
      period: "HARIAN",
      brandId: "ALL",
      now: testNow,
    });
    assert.equal(gmHarian.period.period, "HARIAN");
    assert.equal(gmHarian.kpis.periodTransactionCount, 2);
    assert.equal(gmHarian.kpis.periodOmzet, 80000);
    assert.equal(gmHarian.kpis.shiftSummary.PAGI.count, 1);
    assert.equal(gmHarian.kpis.shiftSummary.MALAM.count, 1);
    const nuriHarian = gmHarian.brandComparisons.find((b) => b.brandId === nuriBrand.id);
    const bentoHarian = gmHarian.brandComparisons.find((b) => b.brandId === bentoBrand.id);
    assert.equal(nuriHarian?.txCount, 2);
    assert.equal(nuriHarian?.omzet, 80000);
    assert.equal(bentoHarian?.txCount, 0);

    // B. GM MINGGUAN (ALL brands)
    const gmMingguan = await fetchAdminDashboardData(gmActor, {
      period: "MINGGUAN",
      brandId: "ALL",
      now: testNow,
    });
    assert.equal(gmMingguan.kpis.periodTransactionCount, 3);
    assert.equal(gmMingguan.kpis.periodOmzet, 120000);
    const nuriMingguan = gmMingguan.brandComparisons.find((b) => b.brandId === nuriBrand.id);
    assert.equal(nuriMingguan?.txCount, 3);
    assert.equal(nuriMingguan?.omzet, 120000);
    assert.equal(nuriMingguan?.pointsEarned, 60);

    // C. GM MINGGUAN (specific brandId = Kopi Nuri -> Outlet comparisons for that brand)
    const gmNuriOutlets = await fetchAdminDashboardData(gmActor, {
      period: "MINGGUAN",
      brandId: nuriBrand.id,
      now: testNow,
    });
    assert.equal(gmNuriOutlets.scope.brandId, nuriBrand.id);
    assert.ok(
      gmNuriOutlets.outletComparisons.every((o) => o.brandId === nuriBrand.id),
      "outletComparisons harus hanya berisi outlet milik brand terpilih"
    );
    const concatComp = gmNuriOutlets.outletComparisons.find(
      (o) => o.branchId === concatBranch.id
    );
    const seturanComp = gmNuriOutlets.outletComparisons.find(
      (o) => o.branchId === seturanBranch.id
    );
    assert.equal(concatComp?.txCount, 2);
    assert.equal(concatComp?.omzet, 80000);
    assert.equal(seturanComp?.txCount, 1);
    assert.equal(seturanComp?.omzet, 40000);

    // D. GM BULANAN (ALL brands -> includes Bento Nologaten tx4)
    const gmBulanan = await fetchAdminDashboardData(gmActor, {
      period: "BULANAN",
      brandId: "ALL",
      now: testNow,
    });
    assert.equal(gmBulanan.kpis.periodTransactionCount, 4);
    assert.equal(gmBulanan.kpis.periodOmzet, 220000);
    const bentoBulanan = gmBulanan.brandComparisons.find((b) => b.brandId === bentoBrand.id);
    assert.equal(bentoBulanan?.txCount, 1);
    assert.equal(bentoBulanan?.omzet, 100000);

    // E. GM CUSTOM (Mei 2024 -> includes tx6 only)
    const gmCustom = await fetchAdminDashboardData(gmActor, {
      period: "CUSTOM",
      from: "2024-05-01",
      to: "2024-05-31",
      brandId: "ALL",
      now: testNow,
    });
    assert.equal(gmCustom.period.period, "CUSTOM");
    assert.equal(gmCustom.kpis.periodTransactionCount, 1);
    assert.equal(gmCustom.kpis.periodOmzet, 60000);

    // F. SM Concat MINGGUAN -> locked to own outlet, trend chart matches period
    const smMingguan = await fetchAdminDashboardData(smConcatActor, {
      period: "MINGGUAN",
      now: testNow,
    });
    assert.equal(smMingguan.scope.branchId, concatBranch.id);
    assert.equal(smMingguan.kpis.periodTransactionCount, 2);
    assert.equal(smMingguan.kpis.periodOmzet, 80000);
    assert.equal(smMingguan.chartPoints.length, 7);
    assert.equal(
      smMingguan.chartPoints.reduce((s, p) => s + p.transaksi, 0),
      2
    );
    assert.equal(
      smMingguan.chartPoints.reduce((s, p) => s + p.omzet, 0),
      80000
    );

    // Pembanding SM: periode sebelumnya sama panjang (27 Apr–21 Mei berisi tx6)
    const smCustom = await fetchAdminDashboardData(smConcatActor, {
      period: "CUSTOM",
      from: "2024-05-22",
      to: "2024-06-15",
      now: testNow,
    });
    assert.deepEqual(smCustom.previousPeriod, { count: 1, omzet: 60000 });

    // Hari berjalan jam 09.00 WIB dibanding kemarin sampai jam 09.00: tx1 (10.00) tidak ikut
    const smPagi = await fetchAdminDashboardData(smConcatActor, {
      period: "HARIAN",
      now: new Date("2024-06-16T02:00:00.000Z"),
    });
    assert.deepEqual(smPagi.previousPeriod, { count: 1, omzet: 30000 });
    // GM juga mendapat pembanding: tidak ada transaksi pada 31 hari sebelum Mei 2024
    assert.deepEqual(gmCustom.previousPeriod, { count: 0, omzet: 0 });

    // SM attempting to read another outlet must be rejected
    await assert.rejects(
      () =>
        fetchAdminDashboardData(smConcatActor, {
          period: "MINGGUAN",
          branchId: seturanBranch.id,
          now: testNow,
        }),
      /outlet lain/i
    );

    // Detail dalam dashboard: urut Perolehan Poin, nomor urut tidak berubah saat dicari
    const all = await fetchTopMemberPage(gmActor, { limit: 100 });
    const scores = all.items.map((m) => m.totalEarned);
    assert.deepEqual(scores, [...scores].sort((a, b) => b - a));
    assert.deepEqual(all.items.map((m) => m.rank), all.items.map((_, i) => i + 1));
    const last = all.items[all.items.length - 1];
    const found = await fetchTopMemberPage(gmActor, { search: last.code.toLowerCase() });
    assert.deepEqual(found.items.map((m) => [m.id, m.rank]), [[last.id, last.rank]]);
    const second = await fetchTopMemberPage(gmActor, { page: 2, limit: 1 });
    assert.equal(second.items[0].id, all.items[1].id);

    // SM hanya melihat outletnya, juga saat meminta outlet lain
    const own = await fetchTopMemberPage(smConcatActor, { limit: 100 });
    assert.ok(own.items.every((m) => m.branchId === smConcatActor.branchId));
    for (const page of [fetchTopMemberPage, fetchWaitingVoucherPage]) {
      await assert.rejects(() => page(smConcatActor, { branchId: "outlet-lain" }));
      await assert.rejects(() => page({ ...smConcatActor, role: "CASHIER" }, {}));
    }

    console.log("✔ Slice 2: fetchAdminDashboardData (HARIAN/MINGGUAN/BULANAN/CUSTOM & Brand/Outlet) lolos");
  } finally {
    if (createdTxIds.length > 0) {
      await prisma.transaction.deleteMany({
        where: { id: { in: createdTxIds } },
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
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
