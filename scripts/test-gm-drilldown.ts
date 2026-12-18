import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import prisma from "../src/lib/prisma";
import type { AuthenticatedStaff } from "../src/lib/staff-scope";
import {
  getGmBrandCardsForStaff,
  getGmOutletCardsByBrandForStaff,
  getOutletSummaryAndTop10ForStaff,
  queryMembersList,
  queryLedgerList,
} from "../src/lib/gm-drilldown";

async function cleanupTestData(memberIds: string[], userIds: string[]) {
  if (memberIds.length > 0) {
    await prisma.pointLedger.deleteMany({
      where: { memberId: { in: memberIds } },
    });
    await prisma.transaction.deleteMany({
      where: { memberId: { in: memberIds } },
    });
    await prisma.member.deleteMany({
      where: { id: { in: memberIds } },
    });
  }
  if (userIds.length > 0) {
    await prisma.user.deleteMany({
      where: { id: { in: userIds } },
    });
  }
}

async function main() {
  console.log("=== UJI DRILL-DOWN GM: BRAND -> OUTLET -> TOP 10 & ISOLASI SM ===");

  const suffix = Date.now().toString(36).toUpperCase();
  const phonePrefix = `62899${String(Date.now()).slice(-5)}`;
  const createdMemberIds: string[] = [];
  const createdUserIds: string[] = [];

  // Bersihkan sisa data uji dengan prefix test ini jika sebelumnya gagal di tengah
  const staleMembers = await prisma.member.findMany({
    where: { code: { startsWith: "TDR-" } },
    select: { id: true },
  });
  const staleUsers = await prisma.user.findMany({
    where: { username: { startsWith: "tst_drill_" } },
    select: { id: true },
  });
  await cleanupTestData(
    staleMembers.map((m) => m.id),
    staleUsers.map((u) => u.id)
  );

  try {
    const brands = await prisma.brand.findMany({
      include: {
        branches: {
          orderBy: [{ isActive: "desc" }, { name: "asc" }],
        },
      },
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
    });
    assert.ok(brands.length >= 2, "Minimal 2 Brand harus tersedia di database");

    const brandA = brands.find((b) => b.branches.length >= 2) ?? brands[0];
    const brandB = brands.find((b) => b.id !== brandA.id && b.branches.length >= 1);
    assert.ok(brandA && brandA.branches.length >= 2, "Brand A minimal punya 2 outlet");
    assert.ok(brandB && brandB.branches.length >= 1, "Brand B minimal punya 1 outlet");

    const outletA1 = brandA.branches[0];
    const outletA2 = brandA.branches[1];
    const outletB1 = brandB.branches[0];

    const [gmDb, smDb, cashierDb] = await Promise.all([
      prisma.user.create({
        data: {
          name: "Test GM Drilldown",
          username: `tst_drill_gm_${suffix}`,
          passwordHash: "hash",
          role: "GM",
          isActive: true,
        },
      }),
      prisma.user.create({
        data: {
          name: "Test SM Drilldown",
          username: `tst_drill_sm_${suffix}`,
          passwordHash: "hash",
          role: "SM",
          brandId: brandA.id,
          branchId: outletA1.id,
          isActive: true,
        },
      }),
      prisma.user.create({
        data: {
          name: "Test Cashier Drilldown",
          username: `tst_drill_cashier_${suffix}`,
          passwordHash: "hash",
          role: "CASHIER",
          brandId: brandA.id,
          branchId: outletA1.id,
          isActive: true,
        },
      }),
    ]);
    createdUserIds.push(gmDb.id, smDb.id, cashierDb.id);

    const gmUser: AuthenticatedStaff = {
      id: gmDb.id,
      name: gmDb.name,
      role: "GM",
      brandId: null,
      branchId: null,
      brandName: null,
      branchName: null,
    };
    const smUser: AuthenticatedStaff = {
      id: smDb.id,
      name: smDb.name,
      role: "SM",
      brandId: brandA.id,
      branchId: outletA1.id,
      brandName: brandA.name,
      branchName: outletA1.name,
    };
    const cashierUser: AuthenticatedStaff = {
      id: cashierDb.id,
      name: cashierDb.name,
      role: "CASHIER",
      brandId: brandA.id,
      branchId: outletA1.id,
      brandName: brandA.name,
      branchName: outletA1.name,
    };

    // Snapshot awal sebelum menambah member uji
    const baselineBrands = await getGmBrandCardsForStaff(gmUser);
    const baseBrandA = baselineBrands.find((b) => b.id === brandA.id);
    const baseBrandB = baselineBrands.find((b) => b.id === brandB.id);
    assert.ok(baseBrandA && baseBrandB, "Kartu Brand A & B harus muncul untuk GM");

    const baselineOutletsA = await getGmOutletCardsByBrandForStaff(gmUser, brandA.id);
    const baseOutletA1 = baselineOutletsA.outlets.find((o) => o.id === outletA1.id);
    const baseOutletA2 = baselineOutletsA.outlets.find((o) => o.id === outletA2.id);
    assert.ok(baseOutletA1 && baseOutletA2, "Kartu Outlet A1 & A2 harus muncul di bawah Brand A");

    const baselineSummaryA1 = await getOutletSummaryAndTop10ForStaff(gmUser, outletA1.id);

    // ------------------------------------------------------------------
    // 1. Buat 12 member aktif + 1 member nonaktif di Outlet A1,
    //    1 member di Outlet A2, dan 1 member di Outlet B1
    // ------------------------------------------------------------------
    const createdA1Members: Array<{ id: string; code: string; expectedEarned: number; expectedBalance: number }> = [];
    for (let i = 1; i <= 12; i++) {
      const padded = String(i).padStart(2, "0");
      const m = await prisma.member.create({
        data: {
          brandId: brandA.id,
          branchId: outletA1.id,
          code: `TDR-A1-${suffix}-${padded}`,
          name: `Drill Member A1 ${padded}`,
          phone: `${phonePrefix}${padded}`,
          source: "SM",
          isActive: true,
          createdAt: new Date(Date.now() - (20 - i) * 60_000),
        },
      });
      createdMemberIds.push(m.id);

      // Beri totalEarned bertingkat sangat tinggi (900.000 + i * 1.000) agar pasti masuk Top 10 mengungguli seed
      const earnPoints = 900000 + i * 1000;
      await prisma.pointLedger.create({
        data: {
          brandId: brandA.id,
          branchId: outletA1.id,
          memberId: m.id,
          points: earnPoints,
          type: "EARN",
          note: `Uji perolehan ${i}`,
          createdById: cashierDb.id,
        },
      });

      // Member #12 mendapat penukaran besar (-850000) -> balance lebih kecil (62000) tapi totalEarned tertinggi (912000, Platinum!)
      let redeemPoints = 0;
      if (i === 12) {
        redeemPoints = -850000;
        await prisma.pointLedger.create({
          data: {
            brandId: brandA.id,
            branchId: outletA1.id,
            memberId: m.id,
            points: redeemPoints,
            type: "REDEEM",
            note: "Uji penukaran besar tidak menurunkan peringkat & level",
            createdById: cashierDb.id,
          },
        });
      }

      // Member #11 mendapat transaksi voided (EARN 50000 pada transaksi voided) -> TIDAK boleh dihitung dalam totalEarned!
      if (i === 11) {
        const voidTx = await prisma.transaction.create({
          data: {
            brandId: brandA.id,
            branchId: outletA1.id,
            memberId: m.id,
            cashierId: cashierDb.id,
            shift: "PAGI",
            amount: 100000000,
            pointsEarned: 50000,
            isVoided: true,
            voidReason: "Uji transaksi void",
          },
        });
        await prisma.pointLedger.create({
          data: {
            brandId: brandA.id,
            branchId: outletA1.id,
            memberId: m.id,
            points: 50000,
            type: "EARN",
            transactionId: voidTx.id,
            note: "Poin transaksi void",
            createdById: cashierDb.id,
          },
        });
        await prisma.pointLedger.create({
          data: {
            brandId: brandA.id,
            branchId: outletA1.id,
            memberId: m.id,
            points: -50000,
            type: "ADJUST",
            transactionId: voidTx.id,
            note: "Void koreksi",
            createdById: smDb.id,
          },
        });
      }

      createdA1Members.push({
        id: m.id,
        code: m.code,
        expectedEarned: earnPoints,
        expectedBalance: earnPoints + redeemPoints,
      });
    }

    // Member nonaktif di A1 dengan poin sangat besar -> harus dikecualikan dari Top 10!
    const inactiveBigMember = await prisma.member.create({
      data: {
        brandId: brandA.id,
        branchId: outletA1.id,
        code: `TDR-A1-${suffix}-INACT`,
        name: "Drill Inactive Whale",
        phone: `${phonePrefix}99`,
        source: "SM",
        isActive: false,
      },
    });
    createdMemberIds.push(inactiveBigMember.id);
    await prisma.pointLedger.create({
      data: {
        brandId: brandA.id,
        branchId: outletA1.id,
        memberId: inactiveBigMember.id,
        points: 500000,
        type: "BONUS",
        note: "Bonus nonaktif besar",
        createdById: smDb.id,
      },
    });

    // Member di Outlet A2 dan Outlet B1
    const memberA2 = await prisma.member.create({
      data: {
        brandId: brandA.id,
        branchId: outletA2.id,
        code: `TDR-A2-${suffix}-01`,
        name: "Drill Member A2",
        phone: `${phonePrefix}88`,
        source: "SM",
        isActive: true,
      },
    });
    createdMemberIds.push(memberA2.id);
    await prisma.pointLedger.create({
      data: {
        brandId: brandA.id,
        branchId: outletA2.id,
        memberId: memberA2.id,
        points: 75000,
        type: "EARN",
        note: "Uji A2",
        createdById: cashierDb.id,
      },
    });

    const memberB1 = await prisma.member.create({
      data: {
        brandId: brandB.id,
        branchId: outletB1.id,
        code: `TDR-B1-${suffix}-01`,
        name: "Drill Member B1",
        phone: `${phonePrefix}77`,
        source: "SM",
        isActive: true,
      },
    });
    createdMemberIds.push(memberB1.id);
    await prisma.pointLedger.create({
      data: {
        brandId: brandB.id,
        branchId: outletB1.id,
        memberId: memberB1.id,
        points: 80000,
        type: "EARN",
        note: "Uji B1",
        createdById: cashierDb.id,
      },
    });

    // ------------------------------------------------------------------
    // 2. Uji Role & Isolasi SM/CASHIER vs GM
    // ------------------------------------------------------------------
    await assert.rejects(
      () => getGmBrandCardsForStaff(smUser),
      /GM/i,
      "SM tidak boleh mengakses kartu Brand GM"
    );
    await assert.rejects(
      () => getGmBrandCardsForStaff(cashierUser),
      /GM/i,
      "CASHIER tidak boleh mengakses kartu Brand GM"
    );
    await assert.rejects(
      () => getGmOutletCardsByBrandForStaff(smUser, brandA.id),
      /GM/i,
      "SM tidak boleh mengakses daftar kartu Outlet per Brand milik GM"
    );
    await assert.rejects(
      () => getOutletSummaryAndTop10ForStaff(cashierUser, outletA1.id),
      /GM atau SM/i,
      "CASHIER tidak boleh mengakses ringkasan manajerial outlet"
    );
    await assert.rejects(
      () => getOutletSummaryAndTop10ForStaff(smUser, outletA2.id),
      /outlet lain/i,
      "SM outlet A1 harus ditolak saat meminta ringkasan outlet A2"
    );
    await assert.rejects(
      () => getOutletSummaryAndTop10ForStaff(smUser, outletB1.id),
      /outlet lain/i,
      "SM outlet A1 harus ditolak saat meminta ringkasan outlet B1"
    );
    await assert.rejects(
      () => queryMembersList(smUser, { branchId: outletA2.id }),
      /outlet lain/i,
      "SM harus ditolak saat meminta queryMembersList outlet lain"
    );
    await assert.rejects(
      () => queryMembersList(smUser, { brandId: brandB.id }),
      /brand lain/i,
      "SM harus ditolak saat meminta queryMembersList brand lain"
    );
    await assert.rejects(
      () => queryLedgerList(smUser, { branchId: outletA2.id }),
      /outlet lain/i,
      "SM harus ditolak saat meminta queryLedgerList outlet lain"
    );
    console.log("✔ 1. Isolasi role GM / SM / CASHIER terverifikasi");

    // ------------------------------------------------------------------
    // 3. Verifikasi Ringkasan Kartu Brand & Kartu Outlet GM
    // ------------------------------------------------------------------
    const afterBrands = await getGmBrandCardsForStaff(gmUser);
    assert.equal(afterBrands.length, brands.length, "Jumlah kartu Brand harus sesuai DB");

    const afterBrandA = afterBrands.find((b) => b.id === brandA.id)!;
    const afterBrandB = afterBrands.find((b) => b.id === brandB.id)!;
    assert.equal(
      afterBrandA.totalMembers - baseBrandA.totalMembers,
      14,
      "Brand A harus bertambah 14 member (12 aktif A1 + 1 nonaktif A1 + 1 aktif A2)"
    );
    assert.equal(
      afterBrandA.activeMembers - baseBrandA.activeMembers,
      13,
      "Brand A harus bertambah 13 member aktif"
    );
    assert.equal(
      afterBrandB.totalMembers - baseBrandB.totalMembers,
      1,
      "Brand B harus bertambah 1 member"
    );

    const afterOutletsA = await getGmOutletCardsByBrandForStaff(gmUser, brandA.id);
    assert.equal(afterOutletsA.brand.id, brandA.id);
    assert.equal(afterOutletsA.outlets.length, brandA.branches.length);

    const afterOutletA1 = afterOutletsA.outlets.find((o) => o.id === outletA1.id)!;
    const afterOutletA2 = afterOutletsA.outlets.find((o) => o.id === outletA2.id)!;
    assert.equal(afterOutletA1.totalMembers - baseOutletA1.totalMembers, 13);
    assert.equal(afterOutletA1.activeMembers - baseOutletA1.activeMembers, 12);
    assert.equal(afterOutletA2.totalMembers - baseOutletA2.totalMembers, 1);

    await assert.rejects(
      () => getGmOutletCardsByBrandForStaff(gmUser, "non-existent-brand-id"),
      /Brand tidak ditemukan/i
    );
    console.log("✔ 2. Ringkasan Kartu Brand & Kartu Outlet GM akurat");

    // ------------------------------------------------------------------
    // 4. Verifikasi Total Member & Urutan Top 10 Member per Outlet
    // ------------------------------------------------------------------
    const summaryA1 = await getOutletSummaryAndTop10ForStaff(gmUser, outletA1.id);
    assert.equal(
      summaryA1.totalMembers - baselineSummaryA1.totalMembers,
      13,
      "Total member outlet A1 harus akurat (termasuk 1 nonaktif)"
    );
    assert.equal(
      summaryA1.activeMembers - baselineSummaryA1.activeMembers,
      12,
      "Active member outlet A1 harus akurat"
    );
    assert.equal(summaryA1.top10Members.length, 10, "Top 10 Member maksimal 10 entri");

    // Tidak boleh ada member nonaktif atau member outlet lain di Top 10 A1
    assert.ok(
      !summaryA1.top10Members.some((m) => m.id === inactiveBigMember.id),
      "Member nonaktif tidak boleh masuk Top 10"
    );
    assert.ok(
      !summaryA1.top10Members.some((m) => m.id === memberA2.id || m.id === memberB1.id),
      "Member outlet lain tidak boleh masuk Top 10 outlet A1"
    );

    // Urutan Top 10 harus member #12 (912.000 earned, balance 62.000), #11 (911.000, voided tidak dihitung), ... #3 (903.000)
    for (let idx = 0; idx < 10; idx++) {
      const expectedMemberNum = 12 - idx;
      const expected = createdA1Members[expectedMemberNum - 1];
      const actual = summaryA1.top10Members[idx];
      assert.equal(actual.rank, idx + 1, `Peringkat ke-${idx + 1} harus bernomor ${idx + 1}`);
      assert.equal(
        actual.id,
        expected.id,
        `Peringkat #${idx + 1} harus Member #${expectedMemberNum}`
      );
      assert.equal(actual.totalEarned, expected.expectedEarned);
      assert.equal(actual.balance, expected.expectedBalance);
      assert.equal(actual.level, "Platinum");
    }

    // SM memanggil untuk outletnya sendiri (tanpa parameter) mendapat hasil yang sama
    const summarySmOwn = await getOutletSummaryAndTop10ForStaff(smUser);
    assert.equal(summarySmOwn.branch.id, outletA1.id);
    assert.equal(summarySmOwn.totalMembers, summaryA1.totalMembers);
    assert.equal(summarySmOwn.top10Members[0].id, summaryA1.top10Members[0].id);
    console.log("✔ 3. Ringkasan Total Member & urutan Top 10 Member per Outlet akurat");

    // ------------------------------------------------------------------
    // 5. Verifikasi Query Tabel Member & Ledger Ter-scope Outlet (GM vs SM)
    // ------------------------------------------------------------------
    const gmMemberListA1 = await queryMembersList(gmUser, {
      brandId: brandA.id,
      branchId: outletA1.id,
      page: 1,
      limit: 10,
    });
    assert.equal(
      gmMemberListA1.totalCount,
      summaryA1.totalMembers,
      "TotalCount tabel member GM untuk outlet A1 harus sama dengan summary.totalMembers"
    );
    assert.ok(
      gmMemberListA1.members.every((m) => m.branch?.id === outletA1.id),
      "Seluruh baris tabel member GM harus berasal dari outlet A1"
    );

    const gmMemberSearch = await queryMembersList(gmUser, {
      brandId: brandA.id,
      branchId: outletA1.id,
      search: `TDR-A1-${suffix}-12`,
      page: 1,
      limit: 10,
    });
    assert.equal(gmMemberSearch.totalCount, 1);
    assert.equal(gmMemberSearch.members[0].id, createdA1Members[11].id);

    const gmLedgerListA1 = await queryLedgerList(gmUser, {
      brandId: brandA.id,
      branchId: outletA1.id,
      page: 1,
      limit: 15,
    });
    assert.equal(
      gmLedgerListA1.totalCount,
      summaryA1.totalLedgerCount,
      "TotalCount tabel riwayat GM untuk outlet A1 harus sama dengan summary.totalLedgerCount"
    );
    assert.ok(
      gmLedgerListA1.items.every((item) => item.branch?.id === outletA1.id),
      "Seluruh entri riwayat GM harus berasal dari outlet A1"
    );

    // SM langsung ter-scope ke outlet A1 tanpa parameter brandId/branchId
    const smMemberList = await queryMembersList(smUser, {
      search: `TDR-A2-${suffix}-01`,
      page: 1,
      limit: 10,
    });
    assert.equal(
      smMemberList.totalCount,
      0,
      "SM outlet A1 tidak boleh melihat member outlet A2 yang tidak bertransaksi di A1"
    );

    const smLedgerList = await queryLedgerList(smUser, {
      page: 1,
      limit: 15,
    });
    assert.ok(
      smLedgerList.items.every((item) => item.branch?.id === outletA1.id),
      "SM ledger hanya menampilkan mutasi di outletnya sendiri"
    );
    console.log("✔ 4. Query tabel Member & Riwayat Poin ter-scope outlet lolos");

    // ------------------------------------------------------------------
    // 6. Verifikasi Kontrak Guard Server Actions & Read-Only UI GM
    // ------------------------------------------------------------------
    const actionSrc = fs.readFileSync(
      path.join(process.cwd(), "src/app/actions/gm-drilldown.ts"),
      "utf8"
    );
    assert.ok(actionSrc.includes("requireGM()"), "gm-drilldown action harus memakai requireGM()");
    assert.ok(actionSrc.includes("requireManager()"), "getOutletSummaryAndTop10 harus memakai requireManager()");

    const memberPageSrc = fs.readFileSync(
      path.join(process.cwd(), "src/app/admin/member/page.tsx"),
      "utf8"
    );
    assert.ok(memberPageSrc.includes("GmDrilldownView"), "admin/member harus merender GmDrilldownView untuk GM");
    assert.ok(memberPageSrc.includes("MemberCardModal"), "admin/member harus tetap mendukung cetak kartu QR");

    const ledgerViewSrc = fs.readFileSync(
      path.join(process.cwd(), "src/components/ledger-history-view.tsx"),
      "utf8"
    );
    assert.ok(ledgerViewSrc.includes("GmDrilldownView"), "ledger-history-view harus merender GmDrilldownView untuk GM");
    assert.ok(ledgerViewSrc.includes('role === "SM"'), "Adjust hanya untuk SM");
    console.log("✔ 5. Verifikasi guard Server Actions & UI read-only GM lolos");

    console.log("\nSEMUA UJI DRILL-DOWN GM & ISOLASI SM LOLOS 100%!");
  } finally {
    await cleanupTestData(createdMemberIds, createdUserIds);
  }
}

main()
  .catch((err) => {
    console.error("TEST FAILED:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
