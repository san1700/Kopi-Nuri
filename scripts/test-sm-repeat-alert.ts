import assert from "node:assert/strict";
import prisma from "../src/lib/prisma";
import { hashPin } from "../src/lib/member-auth";
import {
  REPEAT_VISIT_DAILY_TARGET,
  classifyRepeatVisitAlert,
  computeDailyRepeatVisitsFromTransactions,
  enumerateWibDates,
  getOutletDailyRepeatVisits,
  getOutletTodayRepeatVisitAlert,
  getRepeatAlertLabel,
  getWibDayBounds,
  toWibDateString,
} from "../src/lib/outlet-metrics";

async function runTests() {
  console.log("=== UJI PERINGATAN MERAH / KUNING / HIJAU KUNJUNGAN ULANG (TICKET 05) ===");

  // 1. Uji konstanta dan klasifikasi ambang batas Merah (0-2), Kuning (3-4), Hijau (>=5)
  assert.equal(REPEAT_VISIT_DAILY_TARGET, 5);
  assert.equal(classifyRepeatVisitAlert(0), "RED");
  assert.equal(classifyRepeatVisitAlert(1), "RED");
  assert.equal(classifyRepeatVisitAlert(2), "RED");
  assert.equal(classifyRepeatVisitAlert(3), "YELLOW");
  assert.equal(classifyRepeatVisitAlert(4), "YELLOW");
  assert.equal(classifyRepeatVisitAlert(5), "GREEN");
  assert.equal(classifyRepeatVisitAlert(12), "GREEN");
  assert.equal(getRepeatAlertLabel("RED"), "Merah");
  assert.equal(getRepeatAlertLabel("YELLOW"), "Kuning");
  assert.equal(getRepeatAlertLabel("GREEN"), "Hijau");
  console.log("OK 1: Ambang batas Merah (0-2), Kuning (3-4), Hijau (>=5) akurat");

  // 2. Uji konversi tanggal WIB (Asia/Jakarta, UTC+7) di sekitar batas tengah malam UTC
  // 2026-03-01T16:59:59Z = 2026-03-01 23:59:59 WIB
  // 2026-03-01T17:00:00Z = 2026-03-02 00:00:00 WIB
  assert.equal(toWibDateString(new Date("2026-03-01T16:59:59Z")), "2026-03-01");
  assert.equal(toWibDateString(new Date("2026-03-01T17:00:00Z")), "2026-03-02");
  const bounds = getWibDayBounds("2026-03-02");
  assert.equal(bounds.start.toISOString(), "2026-03-01T17:00:00.000Z");
  assert.equal(bounds.end.toISOString(), "2026-03-02T16:59:59.999Z");
  assert.deepEqual(enumerateWibDates("2026-03-01", "2026-03-03"), [
    "2026-03-01",
    "2026-03-02",
    "2026-03-03",
  ]);
  console.log("OK 2: Batas hari Asia/Jakarta (WIB) akurat");

  // 3. Uji fungsi pure perhitungan kunjungan ulang:
  // - Transaksi pertama di hari pendaftaran tidak dihitung sebagai kunjungan ulang
  // - Kunjungan di hari WIB berikutnya dihitung sebagai 1 kunjungan ulang
  // - 2 transaksi oleh member yang sama di hari yang sama tetap dihitung 1 kunjungan ulang
  const pureMap = computeDailyRepeatVisitsFromTransactions([
    // Member A daftar 2026-03-01 10:00 WIB, belanja hari pendaftaran -> TIDAK dihitung
    {
      memberId: "m-a",
      createdAt: new Date("2026-03-01T03:00:00Z"),
      memberCreatedAt: new Date("2026-03-01T02:00:00Z"),
    },
    // Member A belanja lagi 2026-03-01 20:00 WIB (masih hari pendaftaran) -> TIDAK dihitung
    {
      memberId: "m-a",
      createdAt: new Date("2026-03-01T13:00:00Z"),
      memberCreatedAt: new Date("2026-03-01T02:00:00Z"),
    },
    // Member A kembali 2026-03-02 00:15 WIB (UTC masih 2026-03-01T17:15Z!) -> DIHITUNG di 2026-03-02
    {
      memberId: "m-a",
      createdAt: new Date("2026-03-01T17:15:00Z"),
      memberCreatedAt: new Date("2026-03-01T02:00:00Z"),
    },
    // Member A belanja kedua kali di 2026-03-02 12:00 WIB -> tetap 1 member unik di 2026-03-02
    {
      memberId: "m-a",
      createdAt: new Date("2026-03-02T05:00:00Z"),
      memberCreatedAt: new Date("2026-03-01T02:00:00Z"),
    },
  ]);
  assert.equal(pureMap.get("2026-03-01") ?? 0, 0);
  assert.equal(pureMap.get("2026-03-02") ?? 0, 1);

  // Uji jika member memiliki riwayat transaksi sebelum tanggal transaksi meski createdAt sama hari
  const priorMap = computeDailyRepeatVisitsFromTransactions(
    [
      {
        memberId: "m-b",
        createdAt: new Date("2026-03-05T05:00:00Z"),
        memberCreatedAt: new Date("2026-03-05T02:00:00Z"),
      },
    ],
    new Map([["m-b", "2026-03-03"]])
  );
  assert.equal(priorMap.get("2026-03-05") ?? 0, 1);
  console.log("OK 3: Logika pure deduplikasi harian & pengecualian hari pendaftaran akurat");

  // 4. Uji DB-backed end-to-end dengan Prisma (transaksi non-void, void, member baru vs kembali)
  const brand = await prisma.brand.findUnique({
    where: { slug: "kopi-nuri-indonesia" },
    select: { id: true },
  });
  assert.ok(brand, "Brand kopi-nuri-indonesia harus ada");

  const suffix = Date.now();
  const createdMemberIds: string[] = [];
  let testBranchId: string | null = null;
  let testCashierId: string | null = null;

  try {
    // Buat outlet uji terisolasi agar tidak tercampur transaksi seed/prod
    const testBranch = await prisma.branch.create({
      data: {
        brandId: brand.id,
        slug: `test-outlet-repeat-${suffix}`,
        name: `Test Outlet Repeat ${suffix}`,
        isActive: false,
      },
    });
    testBranchId = testBranch.id;

    const testCashier = await prisma.user.create({
      data: {
        name: `Kasir Uji Repeat ${suffix}`,
        username: `kasir_repeat_${suffix}`,
        passwordHash: await hashPin("testpass123"),
        role: "CASHIER",
        brandId: brand.id,
        branchId: testBranch.id,
      },
    });
    testCashierId = testCashier.id;

    // Gunakan tanggal tetap agar deterministik:
    // Day 0 (2026-03-10 WIB), Day 1 (2026-03-11 WIB), Day 2 (2026-03-12 WIB), Day 3 (2026-03-13 WIB)
    const d0Reg = new Date("2026-03-10T03:00:00Z"); // 10:00 WIB 10 Mar
    const d1Tx = new Date("2026-03-11T04:00:00Z"); // 11:00 WIB 11 Mar
    const d2Tx = new Date("2026-03-12T04:00:00Z"); // 11:00 WIB 12 Mar
    const d3Tx = new Date("2026-03-13T04:00:00Z"); // 11:00 WIB 13 Mar

    // Buat 6 member yang terdaftar di 2026-03-10, dan 1 member baru terdaftar di 2026-03-11
    const oldMembers = await Promise.all(
      Array.from({ length: 6 }, (_, idx) =>
        prisma.member.create({
          data: {
            brandId: brand.id,
            branchId: testBranch.id,
            code: `TST-RPT-${suffix}-${idx}`,
            name: `Member Repeat ${idx}`,
            phone: `62895${String(suffix).slice(-6)}${idx}`,
            isActive: true,
            createdAt: d0Reg,
          },
        })
      )
    );
    const sameDayMember = await prisma.member.create({
      data: {
        brandId: brand.id,
        branchId: testBranch.id,
        code: `TST-RPT-${suffix}-NEW`,
        name: "Member Baru Hari Sama",
        phone: `62895${String(suffix).slice(-6)}9`,
        isActive: true,
        createdAt: new Date("2026-03-11T02:00:00Z"), // 09:00 WIB 11 Mar
      },
    });
    createdMemberIds.push(...oldMembers.map((m) => m.id), sameDayMember.id);

    // 2026-03-10: member ke-0 belanja di hari daftarnya (0 repeat)
    await prisma.transaction.create({
      data: {
        brandId: brand.id,
        branchId: testBranch.id,
        memberId: oldMembers[0].id,
        cashierId: testCashier.id,
        shift: "PAGI",
        amount: 20000,
        pointsEarned: 10,
        isVoided: false,
        createdAt: new Date("2026-03-10T05:00:00Z"),
      },
    });

    // 2026-03-11:
    // - 2 member lama (0, 1) bertransaksi valid => count = 2 (RED)
    // - 1 member lama (2) bertransaksi VOID => diabaikan!
    // - 1 member baru (sameDayMember) bertransaksi di hari daftar => diabaikan!
    await prisma.transaction.createMany({
      data: [
        {
          brandId: brand.id,
          branchId: testBranch.id,
          memberId: oldMembers[0].id,
          cashierId: testCashier.id,
          shift: "PAGI",
          amount: 20000,
          pointsEarned: 10,
          isVoided: false,
          createdAt: d1Tx,
        },
        {
          brandId: brand.id,
          branchId: testBranch.id,
          memberId: oldMembers[1].id,
          cashierId: testCashier.id,
          shift: "SIANG",
          amount: 20000,
          pointsEarned: 10,
          isVoided: false,
          createdAt: d1Tx,
        },
        {
          brandId: brand.id,
          branchId: testBranch.id,
          memberId: oldMembers[2].id,
          cashierId: testCashier.id,
          shift: "SIANG",
          amount: 20000,
          pointsEarned: 10,
          isVoided: true,
          voidReason: "Salah input",
          createdAt: d1Tx,
        },
        {
          brandId: brand.id,
          branchId: testBranch.id,
          memberId: sameDayMember.id,
          cashierId: testCashier.id,
          shift: "PAGI",
          amount: 20000,
          pointsEarned: 10,
          isVoided: false,
          createdAt: d1Tx,
        },
      ],
    });

    // 2026-03-12: 3 member lama (0, 1, 2) bertransaksi valid (+ 1 tx ganda member 0) => count = 3 (YELLOW)
    await prisma.transaction.createMany({
      data: [
        ...[0, 1, 2].map((i) => ({
          brandId: brand.id,
          branchId: testBranch.id,
          memberId: oldMembers[i].id,
          cashierId: testCashier.id,
          shift: "PAGI" as const,
          amount: 30000,
          pointsEarned: 15,
          isVoided: false,
          createdAt: d2Tx,
        })),
        {
          brandId: brand.id,
          branchId: testBranch.id,
          memberId: oldMembers[0].id,
          cashierId: testCashier.id,
          shift: "MALAM" as const,
          amount: 20000,
          pointsEarned: 10,
          isVoided: false,
          createdAt: new Date("2026-03-12T12:00:00Z"),
        },
      ],
    });

    // 2026-03-13: 5 member lama (0..4) bertransaksi valid => count = 5 (GREEN)
    await prisma.transaction.createMany({
      data: [0, 1, 2, 3, 4].map((i) => ({
        brandId: brand.id,
        branchId: testBranch.id,
        memberId: oldMembers[i].id,
        cashierId: testCashier.id,
        shift: "SIANG" as const,
        amount: 20000,
        pointsEarned: 10,
        isVoided: false,
        createdAt: d3Tx,
      })),
    });

    const summary = await getOutletDailyRepeatVisits({
      branchId: testBranch.id,
      from: "2026-03-10",
      to: "2026-03-13",
    });

    assert.equal(summary.days.length, 4);
    assert.deepEqual(
      summary.days.map((d) => ({ date: d.date, count: d.count, status: d.status })),
      [
        { date: "2026-03-10", count: 0, status: "RED" },
        { date: "2026-03-11", count: 2, status: "RED" },
        { date: "2026-03-12", count: 3, status: "YELLOW" },
        { date: "2026-03-13", count: 5, status: "GREEN" },
      ]
    );
    assert.equal(summary.greenDaysCount, 1);

    const day3Alert = await getOutletTodayRepeatVisitAlert(testBranch.id, d3Tx);
    assert.equal(day3Alert.date, "2026-03-13");
    assert.equal(day3Alert.count, 5);
    assert.equal(day3Alert.status, "GREEN");

    console.log("OK 4: Query DB kunjungan ulang harian & klasifikasi RED/YELLOW/GREEN lulus penuh");
  } finally {
    if (testBranchId) {
      await prisma.transaction.deleteMany({ where: { branchId: testBranchId } });
    }
    if (createdMemberIds.length > 0) {
      await prisma.member.deleteMany({ where: { id: { in: createdMemberIds } } });
    }
    if (testCashierId) {
      await prisma.user.deleteMany({ where: { id: testCashierId } });
    }
    if (testBranchId) {
      await prisma.branch.deleteMany({ where: { id: testBranchId } });
    }
  }
}

runTests()
  .then(async () => {
    await prisma.$disconnect();
    console.log("=== SEMUA UJI TICKET 05 LULUS ===");
  })
  .catch(async (err) => {
    console.error("Gagal:", err);
    await prisma.$disconnect();
    process.exit(1);
  });
