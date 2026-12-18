import assert from "node:assert/strict";
import prisma from "../src/lib/prisma";
import {
  createMemberVoucher,
  cancelMemberVoucher,
  executeRedeemReward,
  getVoucherDetailByCode,
  UNAMBIGUOUS_CHARS,
} from "../src/lib/redemption";
import { getMemberBalance, getMemberTotalEarned } from "../src/lib/points";
import { normalizePhone } from "../src/lib/phone";

async function runTests() {
  console.log("=== UJI VOUCHER MANDIRI MEMBER & PEMBATALAN SEBELUM ACC ===");

  const branch = await prisma.branch.findFirst({
    where: { isActive: true },
    select: { id: true, brandId: true, name: true },
  });
  assert.ok(branch, "Branch aktif harus tersedia");

  const cashier = await prisma.user.findFirst({
    where: {
      branchId: branch.id,
      role: { in: ["CASHIER", "SM"] },
    },
    select: { id: true },
  });
  assert.ok(cashier, "User CASHIER/SM aktif harus tersedia untuk uji USED");

  const testMemberCode = "MBR-VCRT01";
  const otherMemberCode = "MBR-VCRT02";
  const testMemberPhone = normalizePhone("089977889901");
  const otherMemberPhone = normalizePhone("089977889902");

  const testRewardNames = [
    "TEST Kopi Voucher Mandiri",
    "TEST Merch Voucher Mandiri",
    "TEST Paket 1000 Voucher",
    "TEST Opt Drink Voucher",
    "TEST Opt Snack Voucher",
    "TEST Opt Food Voucher",
  ];

  async function cleanup() {
    const members = await prisma.member.findMany({
      where: {
        brandId: branch!.brandId,
        code: { in: [testMemberCode, otherMemberCode] },
      },
      select: { id: true },
    });
    if (members.length > 0) {
      const memberIds = members.map((m) => m.id);
      await prisma.redemptionItem.deleteMany({
        where: { redemption: { memberId: { in: memberIds } } },
      });
      await prisma.pointLedger.deleteMany({
        where: { memberId: { in: memberIds } },
      });
      await prisma.redemption.deleteMany({
        where: { memberId: { in: memberIds } },
      });
      await prisma.member.deleteMany({
        where: { id: { in: memberIds } },
      });
    }

    const oldRewards = await prisma.reward.findMany({
      where: {
        brandId: branch!.brandId,
        name: { in: testRewardNames },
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
    const [member, otherMember] = await Promise.all([
      prisma.member.create({
        data: {
          brandId: branch.brandId,
          branchId: branch.id,
          code: testMemberCode,
          name: "Member Uji Voucher Mandiri",
          phone: testMemberPhone,
          isActive: true,
        },
      }),
      prisma.member.create({
        data: {
          brandId: branch.brandId,
          branchId: branch.id,
          code: otherMemberCode,
          name: "Member Lain Uji Voucher",
          phone: otherMemberPhone,
          isActive: true,
        },
      }),
    ]);

    // Beri saldo awal 1500 poin untuk member utama
    await prisma.pointLedger.create({
      data: {
        brandId: branch.brandId,
        branchId: branch.id,
        memberId: member.id,
        points: 1500,
        type: "BONUS",
        note: "Modal uji voucher mandiri",
      },
    });
    assert.equal(await getMemberTotalEarned(member.id), 1500);

    const [singleReward, merchReward, bundleReward, optDrink, optSnack, optFood] =
      await Promise.all([
        prisma.reward.create({
          data: {
            brandId: branch.brandId,
            name: "TEST Kopi Voucher Mandiri",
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
            brandId: branch.brandId,
            name: "TEST Merch Voucher Mandiri",
            pointsCost: 200,
            stock: 0,
            category: "MERCH",
            kind: "MERCH",
            isRedeemableAlone: true,
            isActive: true,
          },
        }),
        prisma.reward.create({
          data: {
            brandId: branch.brandId,
            name: "TEST Paket 1000 Voucher",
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
            brandId: branch.brandId,
            name: "TEST Opt Drink Voucher",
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
            brandId: branch.brandId,
            name: "TEST Opt Snack Voucher",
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
            brandId: branch.brandId,
            name: "TEST Opt Food Voucher",
            pointsCost: 1000,
            stock: null,
            category: "FOOD",
            kind: "SINGLE",
            isBundleOption: true,
            isRedeemableAlone: false,
            isActive: true,
          },
        }),
      ]);

    await prisma.branchRewardStock.create({
      data: {
        branchId: branch.id,
        rewardId: merchReward.id,
        stock: 3,
      },
    });

    // 1. Buat Voucher UNUSED untuk SINGLE reward
    const vSingle = await createMemberVoucher({
      memberId: member.id,
      rewardId: singleReward.id,
    });
    assert.equal(vSingle.redemption.status, "UNUSED");
    assert.ok(vSingle.redemption.voucherCode.startsWith("VCR-"));
    const codeBody = vSingle.redemption.voucherCode.slice(4);
    assert.equal(codeBody.length, 6);
    for (const ch of codeBody) {
      assert.ok(UNAMBIGUOUS_CHARS.includes(ch), `Karakter ${ch} tidak ambigu`);
    }
    assert.equal(vSingle.redemption.usedAt, null);
    assert.equal(vSingle.redemption.usedById, null);
    assert.equal(vSingle.newBalance, 1400);
    assert.ok(vSingle.qrDataUrl.startsWith("data:image/png;base64,"));

    const singleLedger = await prisma.pointLedger.findUnique({
      where: { redemptionId: vSingle.redemption.id },
    });
    assert.ok(singleLedger);
    assert.equal(singleLedger.type, "REDEEM");
    assert.equal(singleLedger.points, -100);

    const detailSingle = await getVoucherDetailByCode(vSingle.redemption.voucherCode, {
      brandId: branch.brandId,
    });
    assert.equal(detailSingle.success, true);
    assert.equal(detailSingle.voucher?.status, "UNUSED");
    console.log("✓ 1. Voucher UNUSED SINGLE dibuat (VCR-), saldo 1500 -> 1400");

    // 2. Buat Voucher UNUSED untuk BUNDLE Paket 1000 Poin (3 komponen tersimpan di RedemptionItem)
    const vBundle = await createMemberVoucher({
      memberId: member.id,
      rewardId: bundleReward.id,
      bundleSelections: [
        { slot: "DRINK", rewardId: optDrink.id },
        { slot: "SNACK", rewardId: optSnack.id },
        { slot: "FOOD", rewardId: optFood.id },
      ],
    });
    assert.equal(vBundle.redemption.status, "UNUSED");
    assert.equal(vBundle.redemption.items.length, 3);
    assert.equal(vBundle.newBalance, 400);
    console.log("✓ 2. Voucher UNUSED BUNDLE dibuat dengan 3 RedemptionItem, saldo 1400 -> 400");

    // 3. Buat Voucher UNUSED untuk MERCH -> stok outlet tidak berkurang sebelum Kasir ACC
    const vMerch = await createMemberVoucher({
      memberId: member.id,
      rewardId: merchReward.id,
    });
    assert.equal(vMerch.redemption.status, "UNUSED");
    assert.equal(vMerch.newBalance, 200);
    const stockBeforeAcc = await prisma.branchRewardStock.findUnique({
      where: { branchId_rewardId: { branchId: branch.id, rewardId: merchReward.id } },
    });
    assert.equal(
      stockBeforeAcc?.stock,
      3,
      "Stok merch outlet tidak boleh terpotong saat member baru membuat voucher UNUSED"
    );
    console.log("✓ 3. Voucher UNUSED MERCH tidak memotong stok outlet (tetap 3), saldo 400 -> 200");

    // 4. Uji penolakan saldo tidak mencukupi (saldo tinggal 200, butuh 1000)
    await assert.rejects(
      () =>
        createMemberVoucher({
          memberId: member.id,
          rewardId: bundleReward.id,
          bundleSelections: [
            { slot: "DRINK", rewardId: optDrink.id },
            { slot: "SNACK", rewardId: optSnack.id },
            { slot: "FOOD", rewardId: optFood.id },
          ],
        }),
      /Saldo poin tidak mencukupi/,
      "Pembuatan voucher saat saldo kurang harus ditolak"
    );
    assert.equal(await getMemberBalance(member.id), 200);
    console.log("✓ 4. Pembuatan voucher saat saldo kurang ditolak");

    // 5. Uji pencegahan race condition / double-click (saldo 200, 2 request paralel untuk reward 200 poin)
    const parallelResults = await Promise.allSettled([
      createMemberVoucher({ memberId: member.id, rewardId: merchReward.id }),
      createMemberVoucher({ memberId: member.id, rewardId: merchReward.id }),
    ]);
    const fulfilledCount = parallelResults.filter((r) => r.status === "fulfilled").length;
    const rejectedCount = parallelResults.filter((r) => r.status === "rejected").length;
    assert.equal(fulfilledCount, 1, "Hanya 1 request paralel yang boleh berhasil");
    assert.equal(rejectedCount, 1, "Request paralel kedua harus ditolak");
    assert.equal(await getMemberBalance(member.id), 0, "Saldo akhir tidak boleh negatif");
    console.log("✓ 5. Race condition / double-click dicegah (1 sukses, 1 ditolak, saldo 200 -> 0)");

    // 6. Uji pembatalan mandiri oleh member pada voucher UNUSED mengembalikan poin
    const cancelRes = await cancelMemberVoucher({
      memberId: member.id,
      redemptionId: vBundle.redemption.id,
    });
    assert.equal(cancelRes.redemption.status, "CANCELLED");
    assert.equal(cancelRes.redemption.cancelledById, null);
    assert.equal(cancelRes.redemption.cancelReason, "Dibatalkan oleh member");
    assert.equal(cancelRes.newBalance, 1000);
    assert.equal(await getMemberBalance(member.id), 1000);

    const adjustEntry = await prisma.pointLedger.findFirst({
      where: {
        memberId: member.id,
        type: "ADJUST",
        points: 1000,
      },
    });
    assert.ok(adjustEntry, "Entri kompensasi ADJUST +1000 harus tercatat di PointLedger");
    assert.equal(adjustEntry.redemptionId, null);
    assert.equal(
      await getMemberTotalEarned(member.id),
      1500,
      "Pengembalian poin pembatalan voucher mandiri tidak boleh menggelembungkan totalEarned"
    );
    console.log("✓ 6. Pembatalan mandiri voucher UNUSED mengembalikan +1000 poin via ADJUST tanpa menaikkan totalEarned");

    // 7. Penolakan pembatalan ulang, milik member lain, dan voucher USED
    await assert.rejects(
      () =>
        cancelMemberVoucher({
          memberId: member.id,
          redemptionId: vBundle.redemption.id,
        }),
      /sudah dibatalkan sebelumnya/
    );

    await assert.rejects(
      () =>
        cancelMemberVoucher({
          memberId: otherMember.id,
          redemptionId: vSingle.redemption.id,
        }),
      /bukan milik Anda/
    );

    const usedRedeem = await executeRedeemReward({
      memberId: member.id,
      rewardId: singleReward.id,
      actorId: cashier.id,
      actorBranchId: branch.id,
    });
    await assert.rejects(
      () =>
        cancelMemberVoucher({
          memberId: member.id,
          redemptionId: usedRedeem.redemption.id,
        }),
      /sudah digunakan di kasir/
    );
    console.log("✓ 7. Pembatalan ulang / lintas member / voucher USED ditolak");

    console.log("\n=== SEMUA UJI VOUCHER MANDIRI MEMBER LULUS ===");
  } finally {
    await cleanup();
    await prisma.$disconnect();
  }
}

runTests().catch((err) => {
  console.error("❌ Test gagal:", err);
  process.exit(1);
});
