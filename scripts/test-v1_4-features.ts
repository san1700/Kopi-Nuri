import assert from "node:assert/strict";
import prisma from "../src/lib/prisma";
import {
  createTransaction,
  executeVoidTransaction,
  getMemberBalance,
  getMemberLevel,
} from "../src/lib/points";
import { generateOtp, verifyOtp, hashPin, verifyPin } from "../src/lib/member-auth";
import { sendPasswordResetEmail } from "../src/lib/email";

async function main() {
  console.log("=== Pengujian Fitur BRD v1.4 ===");

  const brand = await prisma.brand.findUnique({
    where: { slug: "kopi-nuri-indonesia" },
  });
  assert(brand, "Brand Kopi Nuri harus tersedia");

  const branches = await prisma.branch.findMany({
    where: { brandId: brand.id },
    take: 2,
    orderBy: { createdAt: "asc" },
  });
  assert(branches.length >= 2, "Minimal 2 outlet Kopi Nuri harus tersedia");
  const [branchA, branchB] = branches;

  const createdUserIds: string[] = [];
  const createdMemberIds: string[] = [];

  try {
    const suffix = Date.now();
    const passwordHash = await hashPin("testpass123");

    const [gmUser, smA, smB, cashierA] = await Promise.all([
      prisma.user.create({
        data: {
          name: "Test GM v14",
          username: `test_gm_v14_${suffix}`,
          passwordHash,
          role: "GM",
        },
      }),
      prisma.user.create({
        data: {
          name: "Test SM A v14",
          username: `test_sma_v14_${suffix}`,
          passwordHash,
          role: "SM",
          brandId: brand.id,
          branchId: branchA.id,
        },
      }),
      prisma.user.create({
        data: {
          name: "Test SM B v14",
          username: `test_smb_v14_${suffix}`,
          passwordHash,
          role: "SM",
          brandId: brand.id,
          branchId: branchB.id,
        },
      }),
      prisma.user.create({
        data: {
          name: "Test Cashier A v14",
          username: `test_cashiera_v14_${suffix}`,
          passwordHash,
          role: "CASHIER",
          brandId: brand.id,
          branchId: branchA.id,
        },
      }),
    ]);
    createdUserIds.push(gmUser.id, smA.id, smB.id, cashierA.id);

    const member = await prisma.member.create({
      data: {
        brandId: brand.id,
        branchId: branchB.id,
        code: `TST-V14-${suffix}`,
        name: "Member Uji v14",
        phone: `62899${String(suffix).slice(-8)}`,
        email: `uji_${suffix}@example.com`,
        pinHash: await hashPin("NuriPass123"),
        segment: "MAHASISWA",
        termsAcceptedAt: new Date(),
      },
    });
    createdMemberIds.push(member.id);

    // 1. Buat transaksi di outlet A (Rp1.000.000 => 500 poin => Gold)
    const txRes = await createTransaction({
      memberId: member.id,
      amount: 1000000,
      cashierId: cashierA.id,
      shift: "PAGI",
    });
    assert.equal(txRes.pointsEarned, 500, "Rp1.000.000 harus mendapat 500 poin");
    assert.equal(await getMemberBalance(member.id), 500);
    assert.equal(await getMemberLevel(member.id, brand.id), "Gold");
    console.log("OK 1: Transaksi awal Rp1.000.000 menghasilkan 500 poin & level Gold");

    // 2. Uji visibilitas SM outlet A (member terdaftar di B, bertransaksi di A)
    const visibleToSmA = await prisma.member.findFirst({
      where: {
        AND: [
          { id: member.id },
          { brandId: brand.id },
          {
            OR: [
              { branchId: branchA.id },
              { transactions: { some: { branchId: branchA.id, isVoided: false } } },
              { redemptions: { some: { branchId: branchA.id } } },
            ],
          },
        ],
      },
    });
    assert(visibleToSmA, "SM outlet A harus melihat member yang bertransaksi di outlet A");
    console.log("OK 2: SM outlet A dapat melihat member dari outlet B yang bertransaksi di outlet A");

    // 3. Void ditolak untuk GM & SM outlet lain & alasan kosong
    await assert.rejects(
      () =>
        executeVoidTransaction({
          transactionId: txRes.transaction.id,
          reason: "Test GM void",
          actorId: gmUser.id,
        }),
      /Store Manager/
    );
    await assert.rejects(
      () =>
        executeVoidTransaction({
          transactionId: txRes.transaction.id,
          reason: "Test SM lain void",
          actorId: smB.id,
        }),
      /outlet sendiri/
    );
    await assert.rejects(
      () =>
        executeVoidTransaction({
          transactionId: txRes.transaction.id,
          reason: "ab",
          actorId: smA.id,
        }),
      /Alasan pembatalan/
    );
    console.log("OK 3: GM, SM outlet lain, dan alasan tidak valid ditolak saat void transaksi");

    // 4. Void oleh SM outlet A berhasil
    const voidRes = await executeVoidTransaction({
      transactionId: txRes.transaction.id,
      reason: "Kasir salah ketik nominal Rp1.000.000",
      actorId: smA.id,
    });
    assert.equal(voidRes.amountVoided, 1000000);
    assert.equal(voidRes.pointsReversed, 500);
    assert.equal(await getMemberBalance(member.id), 0, "Saldo harus kembali ke 0 setelah void");
    assert.equal(await getMemberLevel(member.id, brand.id), "Silver", "Level harus turun kembali ke Silver setelah transaksi Gold di-void");

    const voidAudit = await prisma.auditLog.findFirst({
      where: {
        targetId: txRes.transaction.id,
        action: "TRANSACTION_VOID",
      },
    });
    assert(voidAudit, "AuditLog TRANSACTION_VOID harus tercatat");

    await assert.rejects(
      () =>
        executeVoidTransaction({
          transactionId: txRes.transaction.id,
          reason: "Void ulang",
          actorId: smA.id,
        }),
      /sudah dibatalkan/
    );
    console.log("OK 4: Void transaksi oleh SM outlet sendiri mengembalikan saldo, level, & mencatat AuditLog");

    // 5. Uji OTP reset kata sandi via email (dry-run)
    const otpGen = await generateOtp(member.phone, brand.id, "PASSWORD_RESET", 15 * 60 * 1000);
    assert(otpGen.ok, "Generate OTP reset password harus berhasil");
    const emailRes = await sendPasswordResetEmail({
      to: member.email!,
      memberName: member.name,
      brandName: brand.name,
      otp: otpGen.otp,
    });
    assert.equal(emailRes.dryRun, true);
    const badVerify = await verifyOtp(member.phone, "000000", brand.id, "PASSWORD_RESET");
    assert.equal(badVerify.valid, false);
    const goodVerify = await verifyOtp(member.phone, otpGen.otp, brand.id, "PASSWORD_RESET");
    assert.equal(goodVerify.valid, true);
    const replayVerify = await verifyOtp(member.phone, otpGen.otp, brand.id, "PASSWORD_RESET");
    assert.equal(replayVerify.valid, false, "OTP yang sudah terpakai tidak bisa dipakai ulang");
    const newHash = await hashPin("NuriBaru99");
    assert.equal(await verifyPin("NuriBaru99", newHash), true);
    console.log("OK 5: Alur OTP email lupa kata sandi & ganti kata sandi alfanumerik lulus");
  } finally {
    if (createdMemberIds.length > 0) {
      await prisma.otpCode.deleteMany({
        where: {
          brandId: brand.id,
          purpose: "PASSWORD_RESET",
        },
      });
      await prisma.pointLedger.deleteMany({
        where: { memberId: { in: createdMemberIds } },
      });
      await prisma.transaction.deleteMany({
        where: { memberId: { in: createdMemberIds } },
      });
      await prisma.member.deleteMany({
        where: { id: { in: createdMemberIds } },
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

  console.log("\nSEMUA PENGUJIAN v1.4 BERHASIL!");
}

main()
  .catch((err) => {
    console.error("TEST GAGAL:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
