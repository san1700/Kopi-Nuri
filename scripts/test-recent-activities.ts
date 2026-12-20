import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import prisma from "../src/lib/prisma";
import { fetchAdminDashboardData } from "../src/lib/dashboard-service";
import type { AuthenticatedStaff } from "../src/lib/staff-scope";
import {
  mapActivityPresentation,
  buildActivityMetaLine,
  formatActivityTimeWib,
  buildActivityHistoryHref,
  shouldShowActivityOutlet,
} from "../src/components/admin/recent-activities-card";

const RAW_ENUMS = ["EARN", "REDEEM", "BONUS", "ADJUST"];

function assertNoRawEnum(text: string, context: string) {
  for (const raw of RAW_ENUMS) {
    assert.equal(
      new RegExp(`\\b${raw}\\b`).test(text),
      false,
      `${context} tidak boleh menampilkan enum mentah "${raw}": "${text}"`
    );
  }
}

function runUnitTests() {
  console.log("=== SLICE 1: UJI UNIT HELPER 5 AKTIVITAS TERBARU ===");

  // 1. EARN -> Belanja (hijau --mint / --brand)
  const earnPres = mapActivityPresentation({
    type: "EARN",
    points: 25,
    note: "Belanja Rp 50.000 (PAGI)",
  });
  assert.equal(earnPres.typeLabel, "Belanja");
  assert.equal(earnPres.title, "Belanja Rp 50.000 (PAGI)");
  assert.equal(earnPres.pointsText, "+25 poin");
  assert.equal(earnPres.isNegative, false);
  assert.ok(earnPres.iconBgClass.includes("--mint"));
  assert.ok(earnPres.iconBgClass.includes("--brand"));
  assertNoRawEnum(earnPres.typeLabel, "EARN typeLabel");
  assertNoRawEnum(earnPres.title, "EARN title");

  // 2. REDEEM -> Penukaran (coral --badbg / --bad)
  const redeemPres = mapActivityPresentation({
    type: "REDEEM",
    points: -100,
    note: null,
  });
  assert.equal(redeemPres.typeLabel, "Penukaran");
  assert.ok(redeemPres.title.length > 0);
  assert.equal(redeemPres.pointsText, "-100 poin");
  assert.equal(redeemPres.isNegative, true);
  assert.ok(redeemPres.iconBgClass.includes("--badbg"));
  assert.ok(redeemPres.iconBgClass.includes("--bad"));
  assertNoRawEnum(redeemPres.typeLabel, "REDEEM typeLabel");
  assertNoRawEnum(redeemPres.title, "REDEEM fallback title");

  // 3. BONUS -> Bonus (warm olive --warnbg / --warn)
  const bonusPres = mapActivityPresentation({
    type: "BONUS",
    points: 10,
    note: "   ",
  });
  assert.equal(bonusPres.typeLabel, "Bonus");
  assert.ok(bonusPres.title.length > 0);
  assert.equal(bonusPres.pointsText, "+10 poin");
  assert.equal(bonusPres.isNegative, false);
  assert.ok(bonusPres.iconBgClass.includes("--warnbg"));
  assert.ok(bonusPres.iconBgClass.includes("--warn"));
  assertNoRawEnum(bonusPres.typeLabel, "BONUS typeLabel");
  assertNoRawEnum(bonusPres.title, "BONUS fallback title");

  // 4. ADJUST negatif -> Koreksi (coral --badbg / --bad)
  const adjustNegPres = mapActivityPresentation({
    type: "ADJUST",
    points: -50,
    note: "",
  });
  assert.equal(adjustNegPres.typeLabel, "Koreksi");
  assert.ok(adjustNegPres.title.length > 0);
  assert.equal(adjustNegPres.pointsText, "-50 poin");
  assert.equal(adjustNegPres.isNegative, true);
  assert.ok(adjustNegPres.iconBgClass.includes("--badbg"));
  assert.ok(adjustNegPres.iconBgClass.includes("--bad"));
  assertNoRawEnum(adjustNegPres.typeLabel, "ADJUST negative typeLabel");
  assertNoRawEnum(adjustNegPres.title, "ADJUST negative fallback title");

  // 5. ADJUST positif -> Koreksi (warm olive --warnbg / --warn)
  const adjustPosPres = mapActivityPresentation({
    type: "ADJUST",
    points: 40,
    note: "Koreksi manual kasir",
  });
  assert.equal(adjustPosPres.typeLabel, "Koreksi");
  assert.equal(adjustPosPres.title, "Koreksi manual kasir");
  assert.equal(adjustPosPres.pointsText, "+40 poin");
  assert.equal(adjustPosPres.isNegative, false);
  assert.ok(adjustPosPres.iconBgClass.includes("--warnbg"));
  assert.ok(adjustPosPres.iconBgClass.includes("--warn"));

  // 6. Jika note mentah berupa enum Inggris, harus tetap fallback Bahasa Indonesia
  const rawNoteFallback = mapActivityPresentation({
    type: "EARN",
    points: 15,
    note: "EARN",
  });
  assertNoRawEnum(rawNoteFallback.title, "Raw enum note fallback");

  // 7. Meta line & outlet inclusion toggle
  const sampleDate = "2026-04-10T07:30:00.000Z"; // 14:30 WIB
  const timeText = formatActivityTimeWib(sampleDate);
  assert.ok(timeText.includes("WIB"), `Waktu harus memuat WIB: ${timeText}`);
  assert.ok(
    timeText.includes("14"),
    `Waktu 07:30 UTC harus menjadi jam 14 WIB: ${timeText}`
  );

  const metaWithOutlet = buildActivityMetaLine({
    memberName: "Budi Santoso",
    branchName: "Kopi Nuri Concat",
    showOutlet: true,
    createdAt: sampleDate,
  });
  assert.equal(metaWithOutlet, `Budi Santoso · Kopi Nuri Concat · ${timeText}`);

  const metaWithoutOutlet = buildActivityMetaLine({
    memberName: "Budi Santoso",
    branchName: "Kopi Nuri Concat",
    showOutlet: false,
    createdAt: sampleDate,
  });
  assert.equal(metaWithoutOutlet, `Budi Santoso · ${timeText}`);

  assert.equal(shouldShowActivityOutlet("GM", "ALL"), true);
  assert.equal(shouldShowActivityOutlet("GM", "branch-1"), false);
  assert.equal(shouldShowActivityOutlet("SM", "ALL"), false);
  assert.equal(shouldShowActivityOutlet("SM", "branch-1"), false);

  // 8. Link riwayat
  const gmHref = buildActivityHistoryHref(
    {
      type: "EARN",
      member: { name: "Budi", code: "MBR-000001" },
      branch: { id: "br-1", name: "Kopi Nuri Concat", brandId: "brand-1" },
    },
    { isGm: true }
  );
  assert.equal(
    gmHref,
    "/admin/riwayat?brandId=brand-1&branchId=br-1&search=MBR-000001"
  );

  const gmHrefFallback = buildActivityHistoryHref(
    {
      type: "BONUS",
      member: { name: "Budi", code: "MBR-000001" },
      branch: { name: "Kopi Nuri Concat" },
    },
    { isGm: true }
  );
  assert.equal(gmHrefFallback, "/admin/riwayat?search=MBR-000001");

  const smHref = buildActivityHistoryHref(
    {
      type: "REDEEM",
      member: { name: "Sari", code: "MBR-000002" },
      branch: { id: "br-1", name: "Kopi Nuri Concat", brandId: "brand-1" },
    },
    { isGm: false }
  );
  assert.equal(smHref, "/admin/riwayat?search=MBR-000002");

  // 9. Kontrak semantik & aksesibilitas komponen
  const cardSource = fs.readFileSync(
    path.resolve(
      __dirname,
      "../src/components/admin/recent-activities-card.tsx"
    ),
    "utf8"
  );
  assert.ok(cardSource.includes("<ul"), "Harus memakai daftar semantik <ul>");
  assert.ok(cardSource.includes("<li"), "Harus memakai elemen daftar <li>");
  assert.ok(
    cardSource.includes("5 transaksi terakhir"),
    'Header kartu harus menampilkan subjudul "5 transaksi terakhir"'
  );
  assert.ok(
    cardSource.includes('aria-hidden="true"'),
    "Ikon dekoratif harus memiliki aria-hidden='true'"
  );
  assert.equal(
    /\bdark:/.test(cardSource),
    false,
    "Komponen Light Mode tidak boleh memakai kelas dark:"
  );

  console.log("✔ Slice 1: Uji unit helper & kontrak komponen LULUS");
}

async function runServiceTests() {
  console.log("=== SLICE 2: UJI LAYANAN recentActivities (branch.name & scope) ===");

  const suffix = Date.now().toString(36);
  const createdBrandIds: string[] = [];
  const createdBranchIds: string[] = [];
  const createdMemberIds: string[] = [];
  const createdUserIds: string[] = [];

  try {
    const brand = await prisma.brand.create({
      data: {
        slug: `tst-act-brand-${suffix}`,
        name: `Test Activity Brand ${suffix}`,
        isActive: true,
      },
    });
    createdBrandIds.push(brand.id);

    const [branchA, branchB] = await Promise.all([
      prisma.branch.create({
        data: {
          brandId: brand.id,
          slug: `tst-act-a-${suffix}`,
          name: `Outlet Alpha ${suffix}`,
          isActive: true,
        },
      }),
      prisma.branch.create({
        data: {
          brandId: brand.id,
          slug: `tst-act-b-${suffix}`,
          name: `Outlet Beta ${suffix}`,
          isActive: true,
        },
      }),
    ]);
    createdBranchIds.push(branchA.id, branchB.id);

    const [gmDb, smDb] = await Promise.all([
      prisma.user.create({
        data: {
          name: "Test GM Act",
          username: `tst_act_gm_${suffix}`,
          passwordHash: "hash",
          role: "GM",
          isActive: true,
        },
      }),
      prisma.user.create({
        data: {
          name: "Test SM Act",
          username: `tst_act_sm_${suffix}`,
          passwordHash: "hash",
          role: "SM",
          brandId: brand.id,
          branchId: branchA.id,
          isActive: true,
        },
      }),
    ]);
    createdUserIds.push(gmDb.id, smDb.id);

    const [memberA, memberB] = await Promise.all([
      prisma.member.create({
        data: {
          brandId: brand.id,
          branchId: branchA.id,
          code: `TST-ACT-A-${suffix}`,
          name: "Andi Alpha",
          phone: `62881${String(Date.now()).slice(-7)}`,
          email: `andi.${suffix}@example.com`,
          segment: "UMUM",
          source: "SELF",
          isActive: true,
          termsAcceptedAt: new Date(),
        },
      }),
      prisma.member.create({
        data: {
          brandId: brand.id,
          branchId: branchB.id,
          code: `TST-ACT-B-${suffix}`,
          name: "Bima Beta",
          phone: `62882${String(Date.now()).slice(-7)}`,
          email: `bima.${suffix}@example.com`,
          segment: "UMUM",
          source: "SELF",
          isActive: true,
          termsAcceptedAt: new Date(),
        },
      }),
    ]);
    createdMemberIds.push(memberA.id, memberB.id);

    const t0 = new Date("2026-04-10T05:00:00.000Z");
    await prisma.pointLedger.createMany({
      data: [
        {
          brandId: brand.id,
          branchId: branchA.id,
          memberId: memberA.id,
          type: "BONUS",
          points: 10,
          note: "Bonus daftar member baru",
          createdAt: new Date(t0.getTime() + 1000),
        },
        {
          brandId: brand.id,
          branchId: branchB.id,
          memberId: memberB.id,
          type: "EARN",
          points: 30,
          note: "Belanja Rp 60.000 (SIANG)",
          createdAt: new Date(t0.getTime() + 2000),
        },
        {
          brandId: brand.id,
          branchId: branchA.id,
          memberId: memberA.id,
          type: "REDEEM",
          points: -100,
          note: "Penukaran Americano",
          createdAt: new Date(t0.getTime() + 3000),
        },
        {
          brandId: brand.id,
          branchId: branchB.id,
          memberId: memberB.id,
          type: "ADJUST",
          points: -15,
          note: "Koreksi selisih struk",
          createdAt: new Date(t0.getTime() + 4000),
        },
      ],
    });

    const gmUser: Pick<
      AuthenticatedStaff,
      "id" | "role" | "brandId" | "branchId" | "brandName" | "branchName"
    > = {
      id: gmDb.id,
      role: "GM",
      brandId: null,
      branchId: null,
      brandName: null,
      branchName: null,
    };

    const smUser: Pick<
      AuthenticatedStaff,
      "id" | "role" | "brandId" | "branchId" | "brandName" | "branchName"
    > = {
      id: smDb.id,
      role: "SM",
      brandId: brand.id,
      branchId: branchA.id,
      brandName: brand.name,
      branchName: branchA.name,
    };

    // GM cross-outlet untuk Brand uji -> melihat aktivitas kedua outlet beserta branch.name
    const gmCrossOutlet = await fetchAdminDashboardData(gmUser, {
      brandId: brand.id,
      branchId: "ALL",
    });
    assert.equal(gmCrossOutlet.recentActivities.length, 4);
    assert.equal(gmCrossOutlet.recentActivities[0].type, "ADJUST");
    assert.equal(
      gmCrossOutlet.recentActivities[0].branch?.name,
      branchB.name
    );
    assert.equal(gmCrossOutlet.recentActivities[0].branch?.id, branchB.id);
    assert.equal(gmCrossOutlet.recentActivities[0].branch?.brandId, brand.id);
    assert.equal(gmCrossOutlet.recentActivities[1].type, "REDEEM");
    assert.equal(
      gmCrossOutlet.recentActivities[1].branch?.name,
      branchA.name
    );

    // GM filter ke Outlet Alpha -> hanya aktivitas Outlet Alpha
    const gmSingleOutlet = await fetchAdminDashboardData(gmUser, {
      brandId: brand.id,
      branchId: branchA.id,
    });
    assert.equal(gmSingleOutlet.recentActivities.length, 2);
    assert.ok(
      gmSingleOutlet.recentActivities.every(
        (a) => a.branch?.name === branchA.name
      )
    );

    // SM Outlet Alpha -> terisolasi ke Outlet Alpha
    const smDashboard = await fetchAdminDashboardData(smUser);
    assert.equal(smDashboard.recentActivities.length, 2);
    assert.ok(
      smDashboard.recentActivities.every((a) => a.branch?.name === branchA.name)
    );

    console.log("✔ Slice 2: Uji layanan recentActivities LULUS");
  } finally {
    if (createdMemberIds.length > 0) {
      await prisma.pointLedger.deleteMany({
        where: { memberId: { in: createdMemberIds } },
      });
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
      await prisma.brand.deleteMany({
        where: { id: { in: createdBrandIds } },
      });
    }
  }
}

async function main() {
  runUnitTests();
  await runServiceTests();
  console.log("\nSEMUA UJI TICKET 03 (5 AKTIVITAS TERBARU) LOLOS!");
}

main()
  .catch((err) => {
    console.error("TEST FAILED:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
