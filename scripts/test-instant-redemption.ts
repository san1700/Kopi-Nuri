import assert from "node:assert/strict";
import prisma from "../src/lib/prisma";
import { executeRedeemReward } from "../src/lib/redemption";
import { getMemberBalance } from "../src/lib/points";
import { normalizePhone } from "../src/lib/phone";

async function runTests() {
  console.log("=== UJI PENUKARAN REWARD 1 LANGKAH (LANGSUNG USED) ===");

  const branch = await prisma.branch.findFirst({
    where: { isActive: true },
    select: { id: true, brandId: true },
  });
  assert.ok(branch, "Branch aktif harus tersedia");

  const cashier = await prisma.user.findFirst({
    where: {
      branchId: branch.id,
      role: { in: ["CASHIER", "SM"] },
    },
    select: { id: true, role: true },
  });
  assert.ok(cashier, "User CASHIER atau SM untuk branch aktif harus tersedia");

  const testMemberCode = "MBR-INST01";
  const testMemberPhone = normalizePhone("089911223344");
  const testMerchName = "TEST Merch Instant Redeem";
  const testSingleName = "TEST Kopi Instant Redeem";

  async function cleanup() {
    const existingMember = await prisma.member.findUnique({
      where: { brandId_code: { brandId: branch!.brandId, code: testMemberCode } },
      select: { id: true },
    });
    if (existingMember) {
      await prisma.redemptionItem.deleteMany({
        where: { redemption: { memberId: existingMember.id } },
      });
      await prisma.pointLedger.deleteMany({ where: { memberId: existingMember.id } });
      await prisma.redemption.deleteMany({ where: { memberId: existingMember.id } });
      await prisma.member.delete({ where: { id: existingMember.id } });
    }

    const oldRewards = await prisma.reward.findMany({
      where: {
        brandId: branch!.brandId,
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
  }

  await cleanup();

  try {
    const member = await prisma.member.create({
      data: {
        brandId: branch.brandId,
        branchId: branch.id,
        code: testMemberCode,
        name: "Member Uji Instant Redeem",
        phone: testMemberPhone,
        isActive: true,
      },
    });

    // Beri saldo awal 500 poin
    await prisma.pointLedger.create({
      data: {
        brandId: branch.brandId,
        branchId: branch.id,
        memberId: member.id,
        points: 500,
        type: "BONUS",
        note: "Modal uji instant redemption",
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

    // 1. Uji penukaran SINGLE langsung berstatus USED + usedById + usedAt terisi + saldo berkurang
    const res1 = await executeRedeemReward({
      memberId: member.id,
      rewardId: singleReward.id,
      actorId: cashier.id,
      actorBranchId: branch.id,
    });

    assert.equal(res1.redemption.status, "USED", "Redemption baru harus langsung berstatus USED");
    assert.equal(res1.redemption.usedById, cashier.id, "usedById harus sama dengan actorId");
    assert.ok(res1.redemption.usedAt != null, "usedAt harus terisi");
    assert.equal(res1.newBalance, 350, "Saldo harus berkurang sebesar 150 poin (500 -> 350)");

    const balanceAfter1 = await getMemberBalance(member.id);
    assert.equal(balanceAfter1, 350, "getMemberBalance harus mengembalikan 350");
    console.log("✓ Penukaran SINGLE langsung USED, usedById/usedAt terisi, saldo 500 -> 350");

    // 2. Uji penukaran MERCH menurunkan BranchRewardStock sebesar 1 dan saldo berkurang
    const res2 = await executeRedeemReward({
      memberId: member.id,
      rewardId: merchReward.id,
      actorId: cashier.id,
      actorBranchId: branch.id,
    });

    assert.equal(res2.redemption.status, "USED", "Redemption MERCH harus langsung berstatus USED");
    assert.equal(res2.redemption.usedById, cashier.id, "usedById MERCH harus sama dengan actorId");
    assert.ok(res2.redemption.usedAt != null, "usedAt MERCH harus terisi");
    assert.equal(res2.newBalance, 150, "Saldo harus berkurang sebesar 200 poin (350 -> 150)");

    const merchStock = await prisma.branchRewardStock.findUnique({
      where: { branchId_rewardId: { branchId: branch.id, rewardId: merchReward.id } },
    });
    assert.equal(merchStock?.stock, 2, "BranchRewardStock harus berkurang 1 (3 -> 2)");
    console.log("✓ Penukaran MERCH langsung USED, BranchRewardStock 3 -> 2, saldo 350 -> 150");

    // 3. Uji saldo tidak cukup ditolak (sisa 150, butuh 200)
    await assert.rejects(
      () =>
        executeRedeemReward({
          memberId: member.id,
          rewardId: merchReward.id,
          actorId: cashier.id,
          actorBranchId: branch.id,
        }),
      /Saldo poin tidak mencukupi/,
      "Penukaran dengan saldo kurang harus ditolak"
    );
    console.log("✓ Penukaran dengan saldo tidak cukup ditolak dengan benar");

    console.log("\n=== SEMUA UJI PENUKARAN 1 LANGKAH LULUS ===");
  } finally {
    await cleanup();
    await prisma.$disconnect();
  }
}

runTests().catch((err) => {
  console.error("❌ Test gagal:", err);
  process.exit(1);
});
