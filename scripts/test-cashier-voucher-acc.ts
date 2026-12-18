import assert from "node:assert/strict";
import prisma from "../src/lib/prisma";
import {
  createMemberVoucher,
  cancelMemberVoucher,
  getVoucherDetailByCode,
  executeValidateVoucher,
  executeCancelRedemption,
  executeRedeemReward,
} from "../src/lib/redemption";
import { getMemberBalance } from "../src/lib/points";
import { normalizePhone } from "../src/lib/phone";

async function runTests() {
  console.log("=== UJI PEMINDAIAN & ACC VOUCHER KASIR DI OUTLET ===");

  const kopiNuriBrand = await prisma.brand.findFirst({
    where: { slug: "kopi-nuri-indonesia" },
    include: {
      branches: {
        orderBy: [{ isActive: "desc" }, { createdAt: "asc" }],
        take: 2,
      },
    },
  });
  assert.ok(kopiNuriBrand, "Brand kopi-nuri-indonesia harus tersedia");
  assert.ok(
    kopiNuriBrand.branches.length >= 2,
    "Minimal 2 outlet di bawah Kopi Nuri Indonesia harus tersedia"
  );

  const otherBrandBranch = await prisma.branch.findFirst({
    where: { brandId: { not: kopiNuriBrand.id } },
    select: { id: true, brandId: true, name: true },
  });
  assert.ok(otherBrandBranch, "Outlet brand lain harus tersedia untuk uji lintas brand");

  const branchA = kopiNuriBrand.branches[0];
  const branchB = kopiNuriBrand.branches[1];

  const testMemberCode = "MBR-VAC001";
  const testMemberPhone = normalizePhone("089988776611");
  const testUsernames = [
    "test_vacc_cashier_a",
    "test_vacc_sm_b",
    "test_vacc_other_brand_cashier",
    "test_vacc_gm",
  ];
  const testRewardNames = [
    "TEST Kopi ACC Voucher",
    "TEST Merch ACC Voucher",
    "TEST Single Limited ACC",
    "TEST Paket 1000 ACC",
    "TEST Opt Drink ACC",
    "TEST Opt Snack ACC",
    "TEST Opt Food ACC",
  ];

  async function cleanup() {
    const existingMember = await prisma.member.findUnique({
      where: { brandId_code: { brandId: kopiNuriBrand!.id, code: testMemberCode } },
      select: { id: true },
    });
    if (existingMember) {
      const redemptions = await prisma.redemption.findMany({
        where: { memberId: existingMember.id },
        select: { id: true },
      });
      const redemptionIds = redemptions.map((r) => r.id);
      if (redemptionIds.length > 0) {
        await prisma.auditLog.deleteMany({
          where: { targetType: "Redemption", targetId: { in: redemptionIds } },
        });
      }
      await prisma.redemptionItem.deleteMany({
        where: { redemption: { memberId: existingMember.id } },
      });
      await prisma.pointLedger.deleteMany({ where: { memberId: existingMember.id } });
      await prisma.redemption.deleteMany({ where: { memberId: existingMember.id } });
      await prisma.member.delete({ where: { id: existingMember.id } });
    }

    const oldRewards = await prisma.reward.findMany({
      where: {
        brandId: kopiNuriBrand!.id,
        name: { in: testRewardNames },
      },
      select: { id: true },
    });
    if (oldRewards.length > 0) {
      const rewardIds = oldRewards.map((r) => r.id);
      await prisma.branchRewardStock.deleteMany({
        where: { rewardId: { in: rewardIds } },
      });
      await prisma.reward.deleteMany({ where: { id: { in: rewardIds } } });
    }

    await prisma.user.deleteMany({
      where: { username: { in: testUsernames } },
    });
  }

  await cleanup();

  try {
    const [cashierA, smB, otherBrandCashier, gmUser] = await Promise.all([
      prisma.user.create({
        data: {
          username: "test_vacc_cashier_a",
          passwordHash: "not-used",
          name: "Kasir Outlet A",
          role: "CASHIER",
          brandId: kopiNuriBrand.id,
          branchId: branchA.id,
        },
      }),
      prisma.user.create({
        data: {
          username: "test_vacc_sm_b",
          passwordHash: "not-used",
          name: "SM Outlet B",
          role: "SM",
          brandId: kopiNuriBrand.id,
          branchId: branchB.id,
        },
      }),
      prisma.user.create({
        data: {
          username: "test_vacc_other_brand_cashier",
          passwordHash: "not-used",
          name: "Kasir Brand Lain",
          role: "CASHIER",
          brandId: otherBrandBranch.brandId,
          branchId: otherBrandBranch.id,
        },
      }),
      prisma.user.create({
        data: {
          username: "test_vacc_gm",
          passwordHash: "not-used",
          name: "GM Uji Voucher",
          role: "GM",
          brandId: null,
          branchId: null,
        },
      }),
    ]);

    const member = await prisma.member.create({
      data: {
        brandId: kopiNuriBrand.id,
        branchId: branchA.id,
        code: testMemberCode,
        name: "Member Uji ACC Kasir",
        phone: testMemberPhone,
        isActive: true,
      },
    });

    // Saldo awal 2000 poin
    await prisma.pointLedger.create({
      data: {
        brandId: kopiNuriBrand.id,
        branchId: branchA.id,
        memberId: member.id,
        points: 2000,
        type: "BONUS",
        note: "Modal uji ACC voucher",
        createdById: cashierA.id,
      },
    });

    const [singleReward, merchReward, limitedSingleReward, bundleReward, optDrink, optSnack, optFood] =
      await Promise.all([
        prisma.reward.create({
          data: {
            brandId: kopiNuriBrand.id,
            name: "TEST Kopi ACC Voucher",
            pointsCost: 100,
            stock: null,
            category: "DRINK",
            kind: "SINGLE",
            isRedeemableAlone: true,
            isActive: true,
          },
        }),
        prisma.reward.create({
          data: {
            brandId: kopiNuriBrand.id,
            name: "TEST Merch ACC Voucher",
            pointsCost: 500,
            stock: 0,
            category: "MERCH",
            kind: "MERCH",
            isRedeemableAlone: true,
            isActive: true,
          },
        }),
        prisma.reward.create({
          data: {
            brandId: kopiNuriBrand.id,
            name: "TEST Single Limited ACC",
            pointsCost: 100,
            stock: 1,
            category: "FOOD",
            kind: "SINGLE",
            isRedeemableAlone: true,
            isActive: true,
          },
        }),
        prisma.reward.create({
          data: {
            brandId: kopiNuriBrand.id,
            name: "TEST Paket 1000 ACC",
            pointsCost: 1000,
            stock: null,
            category: null,
            kind: "BUNDLE",
            isRedeemableAlone: true,
            isActive: true,
          },
        }),
        prisma.reward.create({
          data: {
            brandId: kopiNuriBrand.id,
            name: "TEST Opt Drink ACC",
            pointsCost: 1000,
            stock: null,
            category: "DRINK",
            kind: "SINGLE",
            isBundleOption: true,
            isRedeemableAlone: false,
            isActive: true,
          },
        }),
        prisma.reward.create({
          data: {
            brandId: kopiNuriBrand.id,
            name: "TEST Opt Snack ACC",
            pointsCost: 1000,
            stock: null,
            category: "SNACK",
            kind: "SINGLE",
            isBundleOption: true,
            isRedeemableAlone: false,
            isActive: true,
          },
        }),
        prisma.reward.create({
          data: {
            brandId: kopiNuriBrand.id,
            name: "TEST Opt Food ACC",
            pointsCost: 1000,
            stock: 2,
            category: "FOOD",
            kind: "SINGLE",
            isBundleOption: true,
            isRedeemableAlone: false,
            isActive: true,
          },
        }),
      ]);

    // Stok merch: Outlet A punya 3, Outlet B awalnya 0
    await Promise.all([
      prisma.branchRewardStock.create({
        data: { branchId: branchA.id, rewardId: merchReward.id, stock: 3 },
      }),
      prisma.branchRewardStock.create({
        data: { branchId: branchB.id, rewardId: merchReward.id, stock: 0 },
      }),
    ]);

    // 1. Member membuat voucher MERCH (terdaftar di Outlet A) -> saldo 2000 -> 1500
    const merchVoucher = await createMemberVoucher({
      memberId: member.id,
      rewardId: merchReward.id,
    });
    assert.equal(merchVoucher.redemption.status, "UNUSED");
    assert.equal(merchVoucher.newBalance, 1500);

    // 2. Cek detail voucher di Outlet A (stok cukup = 3) vs Outlet B (stok habis = 0) vs Brand lain (ditolak)
    const detailAtA = await getVoucherDetailByCode(merchVoucher.redemption.voucherCode, {
      brandId: kopiNuriBrand.id,
      branchId: branchA.id,
    });
    assert.equal(detailAtA.success, true);
    assert.equal(detailAtA.voucher?.outletStock.isAvailable, true);
    assert.equal(detailAtA.voucher?.outletStock.availableStock, 3);

    const detailAtB = await getVoucherDetailByCode(
      `  ${merchVoucher.redemption.voucherCode.toLowerCase()} `,
      {
        brandId: kopiNuriBrand.id,
        branchId: branchB.id,
      }
    );
    assert.equal(detailAtB.success, true);
    assert.equal(detailAtB.voucher?.outletStock.isAvailable, false);
    assert.equal(detailAtB.voucher?.outletStock.availableStock, 0);

    const detailOtherBrand = await getVoucherDetailByCode(merchVoucher.redemption.voucherCode, {
      brandId: otherBrandBranch.brandId,
      branchId: otherBrandBranch.id,
    });
    assert.equal(detailOtherBrand.success, false);
    assert.match(detailOtherBrand.error ?? "", /bukan milik brand/i);
    console.log("✓ 1. getVoucherDetailByCode melaporkan stok merch per outlet & menolak lintas Brand");

    // 3. Penolakan ACC oleh GM, staf Brand lain, dan outlet stok habis (Outlet B stok = 0)
    await assert.rejects(
      () =>
        executeValidateVoucher({
          voucherCode: merchVoucher.redemption.voucherCode,
          actorId: gmUser.id,
        }),
      /role GM tidak diperbolehkan/i
    );

    await assert.rejects(
      () =>
        executeValidateVoucher({
          voucherCode: merchVoucher.redemption.voucherCode,
          actorId: otherBrandCashier.id,
          actorBrandId: otherBrandBranch.brandId,
          actorBranchId: otherBrandBranch.id,
          shift: "PAGI",
        }),
      /bukan milik brand/i
    );

    await assert.rejects(
      () =>
        executeValidateVoucher({
          voucherCode: merchVoucher.redemption.voucherCode,
          actorId: smB.id,
          actorBrandId: kopiNuriBrand.id,
          actorBranchId: branchB.id,
          shift: "SIANG",
        }),
      /stok.*habis/i
    );
    console.log("✓ 2. ACC ditolak untuk GM, lintas Brand, dan outlet dengan stok merch 0");

    // 4. Tambah stok merch di Outlet B -> 2, lalu SM Outlet B ACC lintas outlet dalam 1 Brand
    await prisma.branchRewardStock.update({
      where: { branchId_rewardId: { branchId: branchB.id, rewardId: merchReward.id } },
      data: { stock: 2 },
    });

    const validatedMerch = await executeValidateVoucher({
      voucherCode: merchVoucher.redemption.voucherCode,
      actorId: smB.id,
      actorBrandId: kopiNuriBrand.id,
      actorBranchId: branchB.id,
      shift: "SIANG",
    });

    assert.equal(validatedMerch.voucher.status, "USED");
    assert.equal(validatedMerch.voucher.branchId, branchB.id, "branchId harus mencatat outlet penukaran (Outlet B)");
    assert.equal(validatedMerch.voucher.usedById, smB.id);
    assert.equal(validatedMerch.voucher.shift, "SIANG");
    assert.ok(validatedMerch.voucher.usedAt != null);

    const [stockA, stockB] = await Promise.all([
      prisma.branchRewardStock.findUnique({
        where: { branchId_rewardId: { branchId: branchA.id, rewardId: merchReward.id } },
      }),
      prisma.branchRewardStock.findUnique({
        where: { branchId_rewardId: { branchId: branchB.id, rewardId: merchReward.id } },
      }),
    ]);
    assert.equal(stockA?.stock, 3, "Stok Outlet A tidak boleh berubah saat ACC dilakukan di Outlet B");
    assert.equal(stockB?.stock, 1, "Stok Outlet B harus berkurang 1 (2 -> 1)");
    assert.equal(await getMemberBalance(member.id), 1500, "Poin member tidak terpotong dua kali");
    console.log("✓ 3. ACC lintas outlet (1 Brand) berhasil: USED, branchId=Outlet B, stok Outlet B 2->1");

    // 5. Anti-reuse: ACC ulang voucher yang sudah USED ditolak
    await assert.rejects(
      () =>
        executeValidateVoucher({
          voucherCode: merchVoucher.redemption.voucherCode,
          actorId: cashierA.id,
          actorBrandId: kopiNuriBrand.id,
          actorBranchId: branchA.id,
          shift: "PAGI",
        }),
      /SUDAH DIGUNAKAN/i
    );
    console.log("✓ 4. ACC ulang voucher USED ditolak");

    // 6. Pembatalan penukaran USED oleh SM Outlet B mengembalikan stok Outlet B (1 -> 2), poin (+500), dan AuditLog
    const cancelUsed = await executeCancelRedemption({
      redemptionId: merchVoucher.redemption.id,
      actorId: smB.id,
      actorBranchId: branchB.id,
      reason: "Ukuran kaos tidak sesuai",
    });
    assert.equal(cancelUsed.redemption.status, "CANCELLED");
    const stockBAfterCancel = await prisma.branchRewardStock.findUnique({
      where: { branchId_rewardId: { branchId: branchB.id, rewardId: merchReward.id } },
    });
    assert.equal(stockBAfterCancel?.stock, 2, "Stok Outlet B harus kembali ke 2 setelah cancel USED");
    assert.equal(await getMemberBalance(member.id), 2000, "Poin member harus kembali ke 2000");

    const cancelAudit = await prisma.auditLog.findFirst({
      where: {
        targetType: "Redemption",
        targetId: merchVoucher.redemption.id,
        action: "REDEMPTION_CANCEL",
      },
    });
    assert.ok(cancelAudit, "AuditLog pembatalan penukaran USED harus tercatat");
    console.log("✓ 5. Pembatalan penukaran USED oleh outlet penukaran mengembalikan stok Outlet B, poin, & AuditLog");

    // 7. Penolakan ACC pada voucher CANCELLED (oleh member)
    const cancelledByMemberVoucher = await createMemberVoucher({
      memberId: member.id,
      rewardId: singleReward.id,
    });
    await cancelMemberVoucher({
      memberId: member.id,
      redemptionId: cancelledByMemberVoucher.redemption.id,
    });
    await assert.rejects(
      () =>
        executeValidateVoucher({
          voucherCode: cancelledByMemberVoucher.redemption.voucherCode,
          actorId: cashierA.id,
          actorBrandId: kopiNuriBrand.id,
          actorBranchId: branchA.id,
          shift: "PAGI",
        }),
      /DIBATALKAN/i
    );
    console.log("✓ 6. ACC voucher yang sudah CANCELLED ditolak");

    // 8. Uji race condition paralel ACC pada voucher SINGLE terbatas + BUNDLE decrement item stock
    const limitedVoucher = await createMemberVoucher({
      memberId: member.id,
      rewardId: limitedSingleReward.id,
    });
    const parallelAcc = await Promise.allSettled([
      executeValidateVoucher({
        voucherCode: limitedVoucher.redemption.voucherCode,
        actorId: cashierA.id,
        actorBrandId: kopiNuriBrand.id,
        actorBranchId: branchA.id,
        shift: "PAGI",
      }),
      executeValidateVoucher({
        voucherCode: limitedVoucher.redemption.voucherCode,
        actorId: smB.id,
        actorBrandId: kopiNuriBrand.id,
        actorBranchId: branchB.id,
        shift: "SIANG",
      }),
    ]);
    assert.equal(parallelAcc.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal(parallelAcc.filter((r) => r.status === "rejected").length, 1);
    const updatedLimited = await prisma.reward.findUnique({
      where: { id: limitedSingleReward.id },
      select: { stock: true },
    });
    assert.equal(updatedLimited?.stock, 0, "Stok SINGLE terbatas harus turun tepat 1 (1 -> 0)");

    const bundleVoucher = await createMemberVoucher({
      memberId: member.id,
      rewardId: bundleReward.id,
      bundleSelections: [
        { slot: "DRINK", rewardId: optDrink.id },
        { slot: "SNACK", rewardId: optSnack.id },
        { slot: "FOOD", rewardId: optFood.id },
      ],
    });
    const accBundle = await executeValidateVoucher({
      voucherCode: bundleVoucher.redemption.voucherCode,
      actorId: cashierA.id,
      actorBrandId: kopiNuriBrand.id,
      actorBranchId: branchA.id,
      shift: "MALAM",
    });
    assert.equal(accBundle.voucher.status, "USED");
    assert.equal(accBundle.voucher.shift, "MALAM");
    const updatedOptFood = await prisma.reward.findUnique({
      where: { id: optFood.id },
      select: { stock: true },
    });
    assert.equal(updatedOptFood?.stock, 1, "Stok item paket dengan batas stok harus berkurang (2 -> 1)");
    console.log("✓ 7. Race condition ACC paralel dicegah & stok BUNDLE berkurang");

    // 9. Jalur cadangan tukar langsung 1 langkah di kasir tetap bekerja normal
    const fallbackRedeem = await executeRedeemReward({
      memberId: member.id,
      rewardId: singleReward.id,
      actorId: cashierA.id,
      actorBranchId: branchA.id,
      shift: "PAGI",
    });
    assert.equal(fallbackRedeem.redemption.status, "USED");
    assert.equal(fallbackRedeem.redemption.branchId, branchA.id);
    console.log("✓ 8. Jalur cadangan tukar langsung 1 langkah tetap berjalan normal");

    console.log("\n=== SEMUA UJI SCAN & ACC VOUCHER KASIR LULUS ===");
  } finally {
    await cleanup();
    await prisma.$disconnect();
  }
}

runTests().catch((err) => {
  console.error("❌ Test gagal:", err);
  process.exit(1);
});
