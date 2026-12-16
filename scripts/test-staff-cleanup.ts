import assert from "node:assert/strict";
import prisma from "../src/lib/prisma";
import { deleteUnusedStaff } from "../src/lib/staff-management";

async function runTests() {
  console.log("=== UJI HAPUS AKUN STAF NONAKTIF TANPA RIWAYAT ===");

  const suffix = Date.now().toString(36);
  const createdUserIds: string[] = [];
  const createdAuditActorIds: string[] = [];
  const createdMemberIds: string[] = [];
  const createdRewardIds: string[] = [];

  async function cleanup() {
    if (createdMemberIds.length > 0) {
      await prisma.pointLedger.deleteMany({
        where: { memberId: { in: createdMemberIds } },
      });
      await prisma.redemption.deleteMany({
        where: { memberId: { in: createdMemberIds } },
      });
      await prisma.transaction.deleteMany({
        where: { memberId: { in: createdMemberIds } },
      });
      await prisma.member.deleteMany({
        where: { id: { in: createdMemberIds } },
      });
    }
    if (createdRewardIds.length > 0) {
      await prisma.reward.deleteMany({
        where: { id: { in: createdRewardIds } },
      });
    }
    if (createdAuditActorIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: { actorId: { in: createdAuditActorIds } },
      });
    }
    if (createdUserIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: { actorId: { in: createdUserIds } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
  }

  try {
    const branch = await prisma.branch.findFirst({
      orderBy: [{ isActive: "desc" }, { createdAt: "asc" }],
      select: { id: true, brandId: true, name: true },
    });
    assert.ok(branch, "Minimal 1 branch harus tersedia di database");

    const gmUser = await prisma.user.create({
      data: {
        name: "Test GM Cleanup",
        username: `test_gm_clean_${suffix}`,
        passwordHash: "not-used-in-test",
        role: "GM",
        isActive: true,
      },
    });
    createdUserIds.push(gmUser.id);
    createdAuditActorIds.push(gmUser.id);

    const inactiveGmUser = await prisma.user.create({
      data: {
        name: "Test Inactive GM Cleanup",
        username: `test_gm_inact_${suffix}`,
        passwordHash: "not-used-in-test",
        role: "GM",
        isActive: false,
      },
    });
    createdUserIds.push(inactiveGmUser.id);

    const smUser = await prisma.user.create({
      data: {
        name: "Test SM Cleanup",
        username: `test_sm_clean_${suffix}`,
        passwordHash: "not-used-in-test",
        role: "SM",
        isActive: true,
        brandId: branch.brandId,
        branchId: branch.id,
      },
    });
    createdUserIds.push(smUser.id);

    const cashierUser = await prisma.user.create({
      data: {
        name: "Test Cashier Cleanup",
        username: `test_cashier_clean_${suffix}`,
        passwordHash: "not-used-in-test",
        role: "CASHIER",
        isActive: false,
        brandId: branch.brandId,
        branchId: branch.id,
      },
    });
    createdUserIds.push(cashierUser.id);

    // 1. Rejects non-GM actors (SM, CASHIER) and inactive GM
    await assert.rejects(
      () =>
        deleteUnusedStaff({
          actorId: smUser.id,
          targetUserId: cashierUser.id,
        }),
      /GM/i,
      "Harus menolak pelaku role SM"
    );

    await assert.rejects(
      () =>
        deleteUnusedStaff({
          actorId: cashierUser.id,
          targetUserId: smUser.id,
        }),
      /GM|aktif/i,
      "Harus menolak pelaku role CASHIER"
    );

    await assert.rejects(
      () =>
        deleteUnusedStaff({
          actorId: inactiveGmUser.id,
          targetUserId: cashierUser.id,
        }),
      /aktif/i,
      "Harus menolak pelaku GM yang nonaktif"
    );

    // Rejects self-deletion
    await assert.rejects(
      () =>
        deleteUnusedStaff({
          actorId: gmUser.id,
          targetUserId: gmUser.id,
        }),
      /akun sendiri/i,
      "Harus menolak penghapusan akun sendiri"
    );
    console.log("✔ 1. Penolakan pelaku non-GM, GM nonaktif, dan hapus akun sendiri lolos");

    // 2. Rejects non-existent target, GM target, and active SM/CASHIER
    await assert.rejects(
      () =>
        deleteUnusedStaff({
          actorId: gmUser.id,
          targetUserId: `non_existent_${suffix}`,
        }),
      /tidak ditemukan/i,
      "Harus menolak target yang tidak ditemukan"
    );

    await assert.rejects(
      () =>
        deleteUnusedStaff({
          actorId: gmUser.id,
          targetUserId: inactiveGmUser.id,
        }),
      /GM/i,
      "Harus menolak penghapusan akun GM"
    );

    await assert.rejects(
      () =>
        deleteUnusedStaff({
          actorId: gmUser.id,
          targetUserId: smUser.id,
        }),
      /nonaktif/i,
      "Harus menolak penghapusan akun SM yang masih aktif"
    );

    const activeCashierUser = await prisma.user.create({
      data: {
        name: "Test Active Cashier Cleanup",
        username: `test_cashier_act_${suffix}`,
        passwordHash: "not-used-in-test",
        role: "CASHIER",
        isActive: true,
        brandId: branch.brandId,
        branchId: branch.id,
      },
    });
    createdUserIds.push(activeCashierUser.id);

    await assert.rejects(
      () =>
        deleteUnusedStaff({
          actorId: gmUser.id,
          targetUserId: activeCashierUser.id,
        }),
      /nonaktif/i,
      "Harus menolak penghapusan akun CASHIER yang masih aktif"
    );
    console.log("✔ 2. Penolakan target tidak ada, target GM, dan staf aktif lolos");

    // 3. Rejects inactive staff with ANY activity across all 6 User relations
    const testMember = await prisma.member.create({
      data: {
        brandId: branch.brandId,
        branchId: branch.id,
        code: `MBR-CLN-${suffix}`,
        name: "Member Test Cleanup",
        phone: `62899${Date.now().toString().slice(-8)}`,
      },
    });
    createdMemberIds.push(testMember.id);

    const testReward = await prisma.reward.create({
      data: {
        brandId: branch.brandId,
        name: `Reward Test Cleanup ${suffix}`,
        pointsCost: 10,
      },
    });
    createdRewardIds.push(testReward.id);

    async function createInactiveStaff(role: "SM" | "CASHIER", tag: string) {
      const u = await prisma.user.create({
        data: {
          name: `Staff ${tag}`,
          username: `test_${tag}_${suffix}`,
          passwordHash: "not-used-in-test",
          role,
          isActive: false,
          brandId: branch!.brandId,
          branchId: branch!.id,
        },
      });
      createdUserIds.push(u.id);
      return u;
    }

    // 3a. transactions (cashierId)
    const staffWithTx = await createInactiveStaff("CASHIER", "tx");
    await prisma.transaction.create({
      data: {
        brandId: branch.brandId,
        branchId: branch.id,
        memberId: testMember.id,
        cashierId: staffWithTx.id,
        shift: "PAGI",
        amount: 20000,
        pointsEarned: 10,
      },
    });
    await assert.rejects(
      () => deleteUnusedStaff({ actorId: gmUser.id, targetUserId: staffWithTx.id }),
      /riwayat/i,
      "Harus menolak staf dengan riwayat transactions"
    );
    assert.ok(
      await prisma.user.findUnique({ where: { id: staffWithTx.id } }),
      "User dengan transactions harus tetap ada di database"
    );

    // 3b. voidedTransactions (voidedById)
    const staffWithVoid = await createInactiveStaff("SM", "void");
    await prisma.transaction.create({
      data: {
        brandId: branch.brandId,
        branchId: branch.id,
        memberId: testMember.id,
        cashierId: staffWithTx.id,
        shift: "SIANG",
        amount: 20000,
        pointsEarned: 10,
        isVoided: true,
        voidedById: staffWithVoid.id,
        voidedAt: new Date(),
        voidReason: "Test void",
      },
    });
    await assert.rejects(
      () => deleteUnusedStaff({ actorId: gmUser.id, targetUserId: staffWithVoid.id }),
      /riwayat/i,
      "Harus menolak staf dengan riwayat voidedTransactions"
    );
    assert.ok(
      await prisma.user.findUnique({ where: { id: staffWithVoid.id } }),
      "User dengan voidedTransactions harus tetap ada di database"
    );

    // 3c. ledgerEntries (createdById)
    const staffWithLedger = await createInactiveStaff("SM", "ledger");
    await prisma.pointLedger.create({
      data: {
        brandId: branch.brandId,
        branchId: branch.id,
        memberId: testMember.id,
        points: 5,
        type: "ADJUST",
        note: "Test adjust",
        createdById: staffWithLedger.id,
      },
    });
    await assert.rejects(
      () => deleteUnusedStaff({ actorId: gmUser.id, targetUserId: staffWithLedger.id }),
      /riwayat/i,
      "Harus menolak staf dengan riwayat ledgerEntries"
    );
    assert.ok(
      await prisma.user.findUnique({ where: { id: staffWithLedger.id } }),
      "User dengan ledgerEntries harus tetap ada di database"
    );

    // 3d. validatedVouchers (usedById)
    const staffWithValidated = await createInactiveStaff("CASHIER", "val");
    await prisma.redemption.create({
      data: {
        brandId: branch.brandId,
        branchId: branch.id,
        memberId: testMember.id,
        rewardId: testReward.id,
        pointsSpent: 10,
        voucherCode: `VCR-VAL-${suffix}`,
        status: "USED",
        usedById: staffWithValidated.id,
        usedAt: new Date(),
      },
    });
    await assert.rejects(
      () => deleteUnusedStaff({ actorId: gmUser.id, targetUserId: staffWithValidated.id }),
      /riwayat/i,
      "Harus menolak staf dengan riwayat validatedVouchers"
    );
    assert.ok(
      await prisma.user.findUnique({ where: { id: staffWithValidated.id } }),
      "User dengan validatedVouchers harus tetap ada di database"
    );

    // 3e. cancelledVouchers (cancelledById)
    const staffWithCancelled = await createInactiveStaff("SM", "cancel");
    await prisma.redemption.create({
      data: {
        brandId: branch.brandId,
        branchId: branch.id,
        memberId: testMember.id,
        rewardId: testReward.id,
        pointsSpent: 10,
        voucherCode: `VCR-CNC-${suffix}`,
        status: "CANCELLED",
        cancelledById: staffWithCancelled.id,
        cancelledAt: new Date(),
        cancelReason: "Test batal",
      },
    });
    await assert.rejects(
      () => deleteUnusedStaff({ actorId: gmUser.id, targetUserId: staffWithCancelled.id }),
      /riwayat/i,
      "Harus menolak staf dengan riwayat cancelledVouchers"
    );
    assert.ok(
      await prisma.user.findUnique({ where: { id: staffWithCancelled.id } }),
      "User dengan cancelledVouchers harus tetap ada di database"
    );

    // 3f. auditLogs (actorId)
    const staffWithAudit = await createInactiveStaff("SM", "audit");
    await prisma.auditLog.create({
      data: {
        brandId: branch.brandId,
        branchId: branch.id,
        actorId: staffWithAudit.id,
        action: "STAFF_TOGGLE",
        targetType: "User",
        targetId: cashierUser.id,
        reason: "Test audit activity",
      },
    });
    await assert.rejects(
      () => deleteUnusedStaff({ actorId: gmUser.id, targetUserId: staffWithAudit.id }),
      /riwayat/i,
      "Harus menolak staf dengan riwayat auditLogs"
    );
    assert.ok(
      await prisma.user.findUnique({ where: { id: staffWithAudit.id } }),
      "User dengan auditLogs harus tetap ada di database"
    );
    console.log("✔ 3. Penolakan staf nonaktif yang memiliki riwayat (6 relasi) lolos");

    // 4. Successfully deletes inactive CASHIER & SM with 0 activity (even with prior AuditLog targeting them)
    await prisma.auditLog.create({
      data: {
        brandId: branch.brandId,
        branchId: branch.id,
        actorId: gmUser.id,
        action: "STAFF_CREATE",
        targetType: "User",
        targetId: cashierUser.id,
        reason: `Buat akun CASHIER "${cashierUser.username}"`,
      },
    });

    const delCashier = await deleteUnusedStaff({
      actorId: gmUser.id,
      targetUserId: cashierUser.id,
    });
    assert.equal(delCashier.success, true);
    assert.equal(delCashier.deleted.id, cashierUser.id);
    assert.equal(delCashier.deleted.username, cashierUser.username);
    assert.equal(delCashier.deleted.role, "CASHIER");
    assert.equal(
      await prisma.user.findUnique({ where: { id: cashierUser.id } }),
      null,
      "Akun CASHIER nonaktif tanpa riwayat harus terhapus dari database"
    );

    const cashierAudit = await prisma.auditLog.findFirst({
      where: {
        actorId: gmUser.id,
        action: "STAFF_DELETE",
        targetType: "User",
        targetId: cashierUser.id,
      },
    });
    assert.ok(cashierAudit, "AuditLog STAFF_DELETE untuk CASHIER harus tercatat");
    assert.equal(cashierAudit.brandId, branch.brandId);
    assert.equal(cashierAudit.branchId, branch.id);
    assert.ok(cashierAudit.reason?.includes("CASHIER"));
    assert.ok(cashierAudit.reason?.includes(cashierUser.username));
    const cashierMeta = cashierAudit.metadata as Record<string, unknown>;
    assert.equal(cashierMeta.username, cashierUser.username);
    assert.equal(cashierMeta.role, "CASHIER");
    assert.equal(cashierMeta.name, cashierUser.name);

    const unusedSm = await createInactiveStaff("SM", "unused_sm");
    const delSm = await deleteUnusedStaff({
      actorId: gmUser.id,
      targetUserId: unusedSm.id,
    });
    assert.equal(delSm.success, true);
    assert.equal(delSm.deleted.id, unusedSm.id);
    assert.equal(delSm.deleted.role, "SM");
    assert.equal(
      await prisma.user.findUnique({ where: { id: unusedSm.id } }),
      null,
      "Akun SM nonaktif tanpa riwayat harus terhapus dari database"
    );

    const smAudit = await prisma.auditLog.findFirst({
      where: {
        actorId: gmUser.id,
        action: "STAFF_DELETE",
        targetType: "User",
        targetId: unusedSm.id,
      },
    });
    assert.ok(smAudit, "AuditLog STAFF_DELETE untuk SM harus tercatat");
    assert.ok(smAudit.reason?.includes("SM"));
    assert.ok(smAudit.reason?.includes(unusedSm.username));
    const smMeta = smAudit.metadata as Record<string, unknown>;
    assert.equal(smMeta.username, unusedSm.username);
    assert.equal(smMeta.role, "SM");
    assert.equal(smMeta.name, unusedSm.name);

    console.log("✔ 4. Hapus permanen CASHIER & SM nonaktif tanpa riwayat + AuditLog STAFF_DELETE lolos");
    console.log("\nSEMUA UJI HAPUS AKUN STAF NONAKTIF LOLOS!");
  } finally {
    await cleanup();
    await prisma.$disconnect();
  }
}

runTests().catch((err) => {
  console.error("Uji gagal:", err);
  process.exit(1);
});
