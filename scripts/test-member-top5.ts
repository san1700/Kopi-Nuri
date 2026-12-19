import assert from "node:assert/strict";
import prisma from "../src/lib/prisma";
import { getTopMembersByBrand, getMemberTotalEarned } from "../src/lib/points";
import { getMemberHomeData } from "../src/lib/member-service";
import { createMemberVoucher, cancelMemberVoucher } from "../src/lib/redemption";

async function main() {
  console.log("=== Pengujian Ticket 04: Top 5 Member Tertinggi per Brand ===");

  const suffix = Date.now();
  const createdBrandIds: string[] = [];
  const createdBranchIds: string[] = [];
  const createdMemberIds: string[] = [];
  const createdUserIds: string[] = [];
  const createdTransactionIds: string[] = [];
  const createdRedemptionIds: string[] = [];
  const createdRewardIds: string[] = [];

  try {
    // Gunakan Brand & Outlet sintetis terisolasi agar deterministik terhadap data DB nyata
    const brandA = await prisma.brand.create({
      data: {
        slug: `test-top5-a-${suffix}`,
        name: `Test Brand Top5 A ${suffix}`,
        isActive: true,
      },
    });
    const brandB = await prisma.brand.create({
      data: {
        slug: `test-top5-b-${suffix}`,
        name: `Test Brand Top5 B ${suffix}`,
        isActive: true,
      },
    });
    createdBrandIds.push(brandA.id, brandB.id);

    const branchA1 = await prisma.branch.create({
      data: {
        brandId: brandA.id,
        slug: `test-top5-a1-${suffix}`,
        name: `Outlet A1 ${suffix}`,
        isActive: true,
      },
    });
    const branchA2 = await prisma.branch.create({
      data: {
        brandId: brandA.id,
        slug: `test-top5-a2-${suffix}`,
        name: `Outlet A2 ${suffix}`,
        isActive: true,
      },
    });
    const branchB1 = await prisma.branch.create({
      data: {
        brandId: brandB.id,
        slug: `test-top5-b1-${suffix}`,
        name: `Outlet B1 ${suffix}`,
        isActive: true,
      },
    });
    createdBranchIds.push(branchA1.id, branchA2.id, branchB1.id);
    // 1. Siapkan 1 kasir dummy di Brand A untuk transaksi EARN & voided EARN
    const cashierA = await prisma.user.create({
      data: {
        name: "Kasir Uji Top 5",
        username: `test_kasir_top5_${suffix}`,
        passwordHash: "dummy-hash",
        role: "CASHIER",
        brandId: brandA.id,
        branchId: branchA1.id,
      },
    });
    createdUserIds.push(cashierA.id);

    // 2. Siapkan 1 reward 1000 poin untuk uji REDEEM & pembatalan voucher (tidak boleh menggelembungkan totalEarned)
    const rewardA = await prisma.reward.create({
      data: {
        brandId: brandA.id,
        name: `Reward Uji Top 5 ${suffix}`,
        pointsCost: 1000,
        kind: "SINGLE",
        category: "DRINK",
      },
    });
    createdRewardIds.push(rewardA.id);

    // Helper lokal untuk membuat member test
    const makeMember = async (opts: {
      tag: string;
      brandId: string;
      branchId: string;
      name: string;
      phoneSuffix: string;
      isActive?: boolean;
    }) => {
      const m = await prisma.member.create({
        data: {
          brandId: opts.brandId,
          branchId: opts.branchId,
          code: `TST-TOP5-${opts.tag}-${suffix}`,
          name: opts.name,
          phone: `62877${opts.phoneSuffix}${String(suffix).slice(-5)}`,
          email: `top5.${opts.tag}.${suffix}@gmail.com`,
          segment: "UMUM",
          source: "SELF",
          isActive: opts.isActive ?? true,
          termsAcceptedAt: new Date(),
        },
      });
      createdMemberIds.push(m.id);
      return m;
    };

    // Member Brand A (berbagai skenario totalEarned — sengaja dibuat lebih tinggi dari seeded data):
    // M1 (Rank 1): BONUS 10 + EARN 2500 + ADJUST +100 - REDEEM 1500 = totalEarned 2610 (saldo 1110)
    //   Catatan: meskipun saldo tinggal 1110 karena REDEEM, totalEarned tetap 2610!
    const m1 = await makeMember({
      tag: "A1",
      brandId: brandA.id,
      branchId: branchA1.id,
      name: `Juara Satu ${suffix}`,
      phoneSuffix: "01",
    });
    // M2 (Rank 2, beda outlet di Brand A yang sama): BONUS 10 + EARN 2400 = totalEarned 2410
    const m2 = await makeMember({
      tag: "A2",
      brandId: brandA.id,
      branchId: branchA2.id,
      name: `Juara Dua ${suffix}`,
      phoneSuffix: "02",
    });
    // M3 (Rank 3): BONUS 10 + EARN 2300 + ADJUST -500 (negatif tidak mengurangi totalEarned) = 2310
    const m3 = await makeMember({
      tag: "A3",
      brandId: brandA.id,
      branchId: branchA1.id,
      name: `Juara Tiga ${suffix}`,
      phoneSuffix: "03",
    });
    // M4 (Rank 4): BONUS 10 + EARN 2200 + EARN voided 5000 (voided tidak dihitung!) = 2210
    const m4 = await makeMember({
      tag: "A4",
      brandId: brandA.id,
      branchId: branchA1.id,
      name: `Juara Empat ${suffix}`,
      phoneSuffix: "04",
    });
    // M5 (Rank 5): BONUS 10 + EARN 2100 = 2110
    const m5 = await makeMember({
      tag: "A5",
      brandId: brandA.id,
      branchId: branchA2.id,
      name: `Juara Lima ${suffix}`,
      phoneSuffix: "05",
    });
    // M6 (Rank 6 — harus terpotong dari Top 5): BONUS 10 + EARN 2000 = 2010
    const m6 = await makeMember({
      tag: "A6",
      brandId: brandA.id,
      branchId: branchA1.id,
      name: `Peringkat Enam ${suffix}`,
      phoneSuffix: "06",
    });
    // MInactive (Nonaktif — skor sangat tinggi 9999 tapi isActive=false, wajib dikecualikan)
    const mInactive = await makeMember({
      tag: "AINACT",
      brandId: brandA.id,
      branchId: branchA1.id,
      name: `Member Nonaktif ${suffix}`,
      phoneSuffix: "07",
      isActive: false,
    });
    // MBrandB (Brand B — skor sangat tinggi 9999, wajib terisolasi dari Brand A)
    const mBrandB = await makeMember({
      tag: "B1",
      brandId: brandB.id,
      branchId: branchB1.id,
      name: `Sultan Brand Lain ${suffix}`,
      phoneSuffix: "08",
    });

    // Buat transaksi valid & voided
    const createTx = async (
      memberId: string,
      branchId: string,
      pointsEarned: number,
      isVoided = false
    ) => {
      const tx = await prisma.transaction.create({
        data: {
          brandId: brandA.id,
          branchId,
          memberId,
          cashierId: cashierA.id,
          shift: "PAGI",
          amount: pointsEarned * 2000,
          pointsEarned,
          isVoided,
        },
      });
      createdTransactionIds.push(tx.id);
      return tx;
    };

    const tx1 = await createTx(m1.id, branchA1.id, 2500);
    const tx2 = await createTx(m2.id, branchA2.id, 2400);
    const tx3 = await createTx(m3.id, branchA1.id, 2300);
    const tx4Valid = await createTx(m4.id, branchA1.id, 2200);
    const tx4Void = await createTx(m4.id, branchA1.id, 5000, true);
    const tx5 = await createTx(m5.id, branchA2.id, 2100);
    const tx6 = await createTx(m6.id, branchA1.id, 2000);
    const txInactive = await createTx(mInactive.id, branchA1.id, 9999);

    // Buat Redemption untuk M1 (menghabiskan 1500 poin agar saldo < M2, tapi totalEarned tetap > M2)
    const red1 = await prisma.redemption.create({
      data: {
        brandId: brandA.id,
        branchId: branchA1.id,
        memberId: m1.id,
        rewardId: rewardA.id,
        pointsSpent: 1500,
        voucherCode: `TST-VCR-${suffix}`,
        status: "USED",
      },
    });
    createdRedemptionIds.push(red1.id);

    // Isi PointLedger sesuai skenario
    await prisma.pointLedger.createMany({
      data: [
        // M1: BONUS 10 + EARN 2500 + ADJUST +100 + REDEEM -1500 => totalEarned 2610
        { brandId: brandA.id, branchId: branchA1.id, memberId: m1.id, points: 10, type: "BONUS" },
        { brandId: brandA.id, branchId: branchA1.id, memberId: m1.id, points: 2500, type: "EARN", transactionId: tx1.id },
        { brandId: brandA.id, branchId: branchA1.id, memberId: m1.id, points: 100, type: "ADJUST" },
        { brandId: brandA.id, branchId: branchA1.id, memberId: m1.id, points: -1500, type: "REDEEM", redemptionId: red1.id },

        // M2: BONUS 10 + EARN 2400 => totalEarned 2410
        { brandId: brandA.id, branchId: branchA2.id, memberId: m2.id, points: 10, type: "BONUS" },
        { brandId: brandA.id, branchId: branchA2.id, memberId: m2.id, points: 2400, type: "EARN", transactionId: tx2.id },

        // M3: BONUS 10 + EARN 2300 + ADJUST -500 => totalEarned 2310
        { brandId: brandA.id, branchId: branchA1.id, memberId: m3.id, points: 10, type: "BONUS" },
        { brandId: brandA.id, branchId: branchA1.id, memberId: m3.id, points: 2300, type: "EARN", transactionId: tx3.id },
        { brandId: brandA.id, branchId: branchA1.id, memberId: m3.id, points: -500, type: "ADJUST" },

        // M4: BONUS 10 + EARN 2200 + EARN voided 5000 => totalEarned 2210
        { brandId: brandA.id, branchId: branchA1.id, memberId: m4.id, points: 10, type: "BONUS" },
        { brandId: brandA.id, branchId: branchA1.id, memberId: m4.id, points: 2200, type: "EARN", transactionId: tx4Valid.id },
        { brandId: brandA.id, branchId: branchA1.id, memberId: m4.id, points: 5000, type: "EARN", transactionId: tx4Void.id },

        // M5: BONUS 10 + EARN 2100 => totalEarned 2110
        { brandId: brandA.id, branchId: branchA2.id, memberId: m5.id, points: 10, type: "BONUS" },
        { brandId: brandA.id, branchId: branchA2.id, memberId: m5.id, points: 2100, type: "EARN", transactionId: tx5.id },

        // M6: BONUS 10 + EARN 2000 => totalEarned 2010
        { brandId: brandA.id, branchId: branchA1.id, memberId: m6.id, points: 10, type: "BONUS" },
        { brandId: brandA.id, branchId: branchA1.id, memberId: m6.id, points: 2000, type: "EARN", transactionId: tx6.id },

        // MInactive: BONUS 10 + EARN 9999 (tidak boleh muncul)
        { brandId: brandA.id, branchId: branchA1.id, memberId: mInactive.id, points: 10, type: "BONUS" },
        { brandId: brandA.id, branchId: branchA1.id, memberId: mInactive.id, points: 9999, type: "EARN", transactionId: txInactive.id },

        // MBrandB: BONUS 9999 di Brand B (tidak boleh muncul di Brand A)
        { brandId: brandB.id, branchId: branchB1.id, memberId: mBrandB.id, points: 9999, type: "BONUS" },
      ],
    });

    // Pastikan nilai totalEarned per member sesuai aturan domain
    assert.equal(await getMemberTotalEarned(m1.id), 2610);
    assert.equal(await getMemberTotalEarned(m4.id), 2210);

    // Slice 1: getTopMembersByBrand(brandA.id) mengembalikan tepat 5 teratas terurut totalEarned desc
    const topA = await getTopMembersByBrand(brandA.id, 5);
    assert.equal(topA.length, 5, "Harus tepat 5 member");
    assert.deepEqual(
      topA.map((item) => item.rank),
      [1, 2, 3, 4, 5],
      "Rank harus 1 sampai 5 berurutan"
    );
    assert.deepEqual(
      topA.map((item) => item.name),
      [m1.name, m2.name, m3.name, m4.name, m5.name],
      "Urutan Top 5 harus berdasarkan totalEarned tertinggi dari member aktif Brand A lintas outlet"
    );

    // Pastikan member #6, member nonaktif, dan member Brand B tidak masuk
    const topNames = new Set(topA.map((item) => item.name));
    assert.equal(topNames.has(m6.name), false, "Peringkat 6 tidak boleh masuk Top 5");
    assert.equal(topNames.has(mInactive.name), false, "Member nonaktif tidak boleh masuk Top 5");
    assert.equal(topNames.has(mBrandB.name), false, "Member Brand lain tidak boleh bocor ke Brand A");

    // Pastikan TIDAK ADA data sensitif (hanya { rank, name })
    for (const entry of topA) {
      assert.deepEqual(
        Object.keys(entry).sort(),
        ["name", "rank"],
        "Entri Top 5 hanya boleh memiliki properti rank dan name"
      );
      const serialized = JSON.stringify(entry);
      assert.equal(serialized.includes("62877"), false, "Nomor WA tidak boleh terekspos");
      assert.equal(serialized.includes("TST-TOP5"), false, "Kode member tidak boleh terekspos");
      assert.equal(serialized.includes("2610"), false, "Nominal poin tidak boleh terekspos");
    }

    // Slice 2: Isolasi Brand B (mBrandB muncul di Brand B, bukan member Brand A)
    const topB = await getTopMembersByBrand(brandB.id, 5);
    assert(topB.length >= 1, "Brand B minimal mengembalikan mBrandB");
    assert.equal(topB[0].name, mBrandB.name, "Peringkat 1 Brand B harus mBrandB");
    assert.equal(
      topB.some((item) => item.name === m1.name),
      false,
      "Member Brand A tidak boleh muncul di Top 5 Brand B"
    );

    // Slice 3: Seam getMemberHomeData() menyertakan topMembers yang aman dan terisolasi Brand
    const homeA = await getMemberHomeData(m6.id);
    assert(homeA !== null, "Data beranda member aktif harus tersedia");
    assert.equal(homeA.topMembers.length, 5);
    assert.deepEqual(
      homeA.topMembers,
      topA,
      "topMembers pada getMemberHomeData harus sama dengan Top 5 Brand member tersebut"
    );
    for (const entry of homeA.topMembers) {
      assert.deepEqual(Object.keys(entry).sort(), ["name", "rank"]);
    }

    const homeInactive = await getMemberHomeData(mInactive.id);
    assert.equal(homeInactive, null, "Member nonaktif harus ditolak oleh getMemberHomeData");

    // Slice 4: Buat lalu batalkan voucher mandiri & refund pembatalan penukaran pada M6 tidak boleh menaikkan totalEarned / Top 5
    const m6Voucher = await createMemberVoucher({
      memberId: m6.id,
      rewardId: rewardA.id,
    });
    createdRedemptionIds.push(m6Voucher.redemption.id);
    await cancelMemberVoucher({
      memberId: m6.id,
      redemptionId: m6Voucher.redemption.id,
    });
    await prisma.pointLedger.create({
      data: {
        brandId: brandA.id,
        branchId: branchA1.id,
        memberId: m6.id,
        points: 1000,
        type: "ADJUST",
        note: `Pembatalan penukaran KN-TEST-${suffix} (${rewardA.name}): uji non-inflasi`,
      },
    });

    assert.equal(
      await getMemberTotalEarned(m6.id),
      2010,
      "Refund pembatalan voucher/penukaran tidak boleh menggelembungkan totalEarned M6"
    );
    const topAAfterCancel = await getTopMembersByBrand(brandA.id, 5);
    assert.deepEqual(
      topAAfterCancel.map((item) => item.name),
      [m1.name, m2.name, m3.name, m4.name, m5.name],
      "Peringkat Top 5 tidak boleh berubah akibat refund pembatalan voucher/penukaran"
    );

    console.log("Semua pengujian Ticket 04 lolos!");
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
      await prisma.brand.deleteMany({
        where: { id: { in: createdBrandIds } },
      });
    }
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("Pengujian gagal:", err);
  process.exit(1);
});
