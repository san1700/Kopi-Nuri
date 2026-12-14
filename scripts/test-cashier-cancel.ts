import assert from "node:assert/strict";
import prisma from "../src/lib/prisma";
import {
  executeRedeemReward,
  executeCancelRedemption,
} from "../src/lib/redemption";
import { getMemberBalance } from "../src/lib/points";
import { normalizePhone } from "../src/lib/phone";

async function runTests() {
  console.log("=== UJI PEMBATALAN PENUKARAN OLEH KASIR & SM ===");

  const branches = await prisma.branch.findMany({
    take: 2,
    orderBy: [{ isActive: "desc" }, { createdAt: "asc" }],
    select: { id: true, brandId: true, name: true },
  });
  assert.ok(branches.length >= 2, "Minimal 2 branch harus tersedia untuk uji lintas outlet");

  const branch = branches[0];
  const otherBranch = branches[1];

  const testMemberCode = "MBR-CNCL01";
  const testMemberPhone = normalizePhone("089955667788");
  const testMerchName = "TEST Merch Cancel Redeem";
  const testSingleName = "TEST Kopi Cancel Redeem";
  const testUserUsernames = [
    "test_cancel_cashier",
    "test_cancel_sm",
    "test_cancel_other_cashier",
    "test_cancel_gm",
  ];

  async function cleanup() {
    const existingMember = await prisma.member.findUnique({
      where: { brandId_code: { brandId: branch.brandId, code: testMemberCode } },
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
        brandId: branch.brandId,
        name: { in: [testMerchName, testSingleName] },
      },
      select: { id: true },
    });
    if (oldRewards.length > 0) {
      const rewardIds = oldRewards.map((r) => r.id);
      await prisma.branchRewardStock.deleteMany({
        where: { rewardId: { in: rewardIds } },
      });
      await prisma.reward.deleteMany({
        where: { id: { in: rewardIds } },
      });
    }

    await prisma.user.deleteMany({
      where: { username: { in: testUserUsernames } },
    });
  }

  await cleanup();

  try {
    const [cashier, sm, otherCashier, gm] = await Promise.all([
      prisma.user.create({
        data: {
          username: "test_cancel_cashier",
          passwordHash: "not-used-in-test",
          name: "Kasir Uji Batal",
          role: "CASHIER",
          brandId: branch.brandId,
          branchId: branch.id,
        },
      }),
      prisma.user.create({
        data: {
          username: "test_cancel_sm",
          passwordHash: "not-used-in-test",
          name: "SM Uji Batal",
          role: "SM",
          brandId: branch.brandId,
          branchId: branch.id,
        },
      }),
      prisma.user.create({
        data: {
          username: "test_cancel_other_cashier",
          passwordHash: "not-used-in-test",
          name: "Kasir Outlet Lain",
          role: "CASHIER",
          brandId: otherBranch.brandId,
          branchId: otherBranch.id,
        },
      }),
      prisma.user.create({
        data: {
          username: "test_cancel_gm",
          passwordHash: "not-used-in-test",
          name: "GM Uji Batal",
          role: "GM",
          brandId: null,
          branchId: null,
        },
      }),
    ]);

    const member = await prisma.member.create({
      data: {
        brandId: branch.brandId,
        branchId: branch.id,
        code: testMemberCode,
        name: "Member Uji Cancel",
        phone: testMemberPhone,
        isActive: true,
      },
    });

    // Modal awal 600 poin
    await prisma.pointLedger.create({
      data: {
        brandId: branch.brandId,
        branchId: branch.id,
        memberId: member.id,
        points: 600,
        type: "BONUS",
        note: "Modal uji pembatalan penukaran",
        createdById: cashier.id,
      },
    });

    const singleReward = await prisma.reward.create({
      data: {
        brandId: branch.brandId,
        name: testSingleName,
        pointsCost: 150,
        stock: null,
        category: "DRINK",
        kind: "SINGLE",
        isRedeemableAlone: true,
        isActive: true,
      },
    });

    const merchReward = await prisma.reward.create({
      data: {
        brandId: branch.brandId,
        name: testMerchName,
        pointsCost: 200,
        stock: 0,
        category: "MERCH",
        kind: "MERCH",
        isRedeemableAlone: true,
        isActive: true,
      },
    });

    await prisma.branchRewardStock.create({
      data: {
        branchId: branch.id,
        rewardId: merchReward.id,
        stock: 3,
      },
    });

    // Tukar MERCH (langsung USED, poin 600 -> 400, stok 3 -> 2)
    const merchRedeem = await executeRedeemReward({
      memberId: member.id,
      rewardId: merchReward.id,
      actorId: cashier.id,
      actorBranchId: branch.id,
    });
    assert.equal(merchRedeem.redemption.status, "USED");
    assert.equal(merchRedeem.newBalance, 400);

    // 1. Alasan < 3 karakter ditolak
    await assert.rejects(
      () =>
        executeCancelRedemption({
          redemptionId: merchRedeem.redemption.id,
          actorId: cashier.id,
          actorBranchId: branch.id,
          reason: "ab",
        }),
      /Alasan pembatalan wajib diisi \(minimal 3 karakter\)/,
      "Alasan kurang dari 3 karakter harus ditolak"
    );
    console.log("✓ Alasan pembatalan < 3 karakter ditolak");

    // 2. GM ditolak
    await assert.rejects(
      () =>
        executeCancelRedemption({
          redemptionId: merchRedeem.redemption.id,
          actorId: gm.id,
          actorBranchId: null,
          reason: "Uji tolak GM",
        }),
      /Akses ditolak: pembatalan penukaran hanya diperbolehkan untuk Kasir atau Store Manager \(SM\) outlet/,
      "Role GM harus ditolak saat membatalkan penukaran"
    );
    console.log("✓ Role GM ditolak saat mencoba membatalkan penukaran");

    // 3. Staf outlet lain ditolak
    await assert.rejects(
      () =>
        executeCancelRedemption({
          redemptionId: merchRedeem.redemption.id,
          actorId: otherCashier.id,
          actorBranchId: otherBranch.id,
          reason: "Uji tolak lintas outlet",
        }),
      /Akses ditolak: Anda hanya dapat membatalkan penukaran outlet sendiri/,
      "Staf outlet lain harus ditolak"
    );
    console.log("✓ Staf dari outlet lain ditolak");

    // 4. CASHIER di outlet yang sama berhasil membatalkan penukaran USED + kembalikan poin & stok + catat AuditLog
    const cancelByCashier = await executeCancelRedemption({
      redemptionId: merchRedeem.redemption.id,
      actorId: cashier.id,
      actorBranchId: branch.id,
      reason: "Stok merchandise fisik rusak",
    });
    assert.equal(cancelByCashier.redemption.status, "CANCELLED");
    assert.equal(cancelByCashier.redemption.cancelledById, cashier.id);
    assert.equal(cancelByCashier.redemption.cancelReason, "Stok merchandise fisik rusak");

    const balanceAfterCashierCancel = await getMemberBalance(member.id);
    assert.equal(balanceAfterCashierCancel, 600, "Poin harus kembali ke 600");

    const restoredStock = await prisma.branchRewardStock.findUnique({
      where: { branchId_rewardId: { branchId: branch.id, rewardId: merchReward.id } },
    });
    assert.equal(restoredStock?.stock, 3, "Stok merch outlet harus kembali ke 3");

    const cashierAudit = await prisma.auditLog.findFirst({
      where: {
        targetType: "Redemption",
        targetId: merchRedeem.redemption.id,
        action: "REDEMPTION_CANCEL",
      },
    });
    assert.ok(cashierAudit, "AuditLog harus tercatat untuk pembatalan oleh CASHIER");
    assert.equal(cashierAudit.actorId, cashier.id);
    assert.equal(cashierAudit.reason, "Stok merchandise fisik rusak");
    console.log("✓ CASHIER outlet sama berhasil membatalkan penukaran USED (poin, stok, AuditLog)");

    // 5. SM di outlet yang sama berhasil membatalkan penukaran USED
    const singleRedeem = await executeRedeemReward({
      memberId: member.id,
      rewardId: singleReward.id,
      actorId: cashier.id,
      actorBranchId: branch.id,
    });
    assert.equal(singleRedeem.redemption.status, "USED");
    assert.equal(singleRedeem.newBalance, 450);

    const cancelBySM = await executeCancelRedemption({
      redemptionId: singleRedeem.redemption.id,
      actorId: sm.id,
      actorBranchId: branch.id,
      reason: "Member salah pilih menu",
    });
    assert.equal(cancelBySM.redemption.status, "CANCELLED");
    assert.equal(cancelBySM.redemption.cancelledById, sm.id);

    const balanceAfterSMCancel = await getMemberBalance(member.id);
    assert.equal(balanceAfterSMCancel, 600, "Poin harus kembali ke 600 setelah dibatalkan SM");

    const smAudit = await prisma.auditLog.findFirst({
      where: {
        targetType: "Redemption",
        targetId: singleRedeem.redemption.id,
        action: "REDEMPTION_CANCEL",
      },
    });
    assert.ok(smAudit, "AuditLog harus tercatat untuk pembatalan oleh SM");
    assert.equal(smAudit.actorId, sm.id);
    console.log("✓ SM outlet sama berhasil membatalkan penukaran USED (poin, AuditLog)");

    console.log("\n=== SEMUA UJI PEMBATALAN PENUKARAN LULUS ===");
  } finally {
    await cleanup();
    await prisma.$disconnect();
  }
}

runTests().catch((err) => {
  console.error("❌ Test gagal:", err);
  process.exit(1);
});
