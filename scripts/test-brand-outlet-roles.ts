import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import prisma from "../src/lib/prisma";
import {
  resolveBranchScope,
  resolveBrandScope,
  assertOutletAccess,
  type AuthenticatedStaff,
} from "../src/lib/auth-guard";
import {
  createTransaction,
  getMemberBalance,
  getMemberLevel,
} from "../src/lib/points";
import { executeAdjustPoints } from "../src/lib/adjust";
import {
  executeRedeemReward,
  executeCancelRedemption,
  executeValidateVoucher,
} from "../src/lib/redemption";
import { sendTemplate, resolveWaProvider } from "../src/lib/whatsapp";

async function cleanupTestData(
  memberIds: string[],
  userIds: string[],
  rewardIds: string[],
  auditTargetIds: string[]
) {
  if (auditTargetIds.length > 0) {
    await prisma.auditLog.deleteMany({
      where: { targetId: { in: auditTargetIds } },
    });
  }
  if (memberIds.length > 0) {
    const reds = await prisma.redemption.findMany({
      where: { memberId: { in: memberIds } },
      select: { id: true },
    });
    const redIds = reds.map((r) => r.id);
    if (redIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: { targetId: { in: redIds } },
      });
      await prisma.redemptionItem.deleteMany({
        where: { redemptionId: { in: redIds } },
      });
    }
    await prisma.waMessageLog.deleteMany({
      where: { memberId: { in: memberIds } },
    });
    await prisma.pointLedger.deleteMany({
      where: { memberId: { in: memberIds } },
    });
    await prisma.redemption.deleteMany({
      where: { memberId: { in: memberIds } },
    });
    await prisma.transaction.deleteMany({
      where: { memberId: { in: memberIds } },
    });
    await prisma.member.deleteMany({
      where: { id: { in: memberIds } },
    });
  }
  if (rewardIds.length > 0) {
    await prisma.branchRewardStock.deleteMany({
      where: { rewardId: { in: rewardIds } },
    });
    await prisma.reward.deleteMany({
      where: { id: { in: rewardIds } },
    });
  }
  if (userIds.length > 0) {
    await prisma.auditLog.deleteMany({
      where: { actorId: { in: userIds } },
    });
    await prisma.user.deleteMany({
      where: { id: { in: userIds } },
    });
  }
}

async function main() {
  console.log("===============================================================");
  console.log("  PENGUJIAN STRUKTUR BRAND -> OUTLET, ROLE GM/SM, & WAGATWAY  ");
  console.log("===============================================================\n");

  const createdMemberIds: string[] = [];
  const createdUserIds: string[] = [];
  const createdRewardIds: string[] = [];
  const auditTargetIds: string[] = [];

  // Bersihkan sisa data uji dari eksekusi sebelumnya jika terhenti di tengah
  const staleMembers = await prisma.member.findMany({
    where: { code: { startsWith: "TST-" } },
    select: { id: true },
  });
  const staleRewards = await prisma.reward.findMany({
    where: { name: "TEST Merch Audit Outlet" },
    select: { id: true },
  });
  const staleUsers = await prisma.user.findMany({
    where: { username: { startsWith: "tst_sm_" } },
    select: { id: true },
  });
  await cleanupTestData(
    staleMembers.map((m) => m.id),
    staleUsers.map((u) => u.id),
    staleRewards.map((r) => r.id),
    staleMembers.map((m) => m.id)
  );

  try {
    // ------------------------------------------------------------------
    // SKENARIO 1: Struktur Brand -> Outlet, Migrasi Data Lama, Pilot UI
    // ------------------------------------------------------------------
    console.log("1. Verifikasi Struktur 5 Brand -> 16 Outlet & Migrasi Data...");
    const brands = await prisma.brand.findMany({
      include: { branches: true, settings: true },
    });
    assert.equal(brands.length, 5, `Harus ada 5 Brand, ditemukan ${brands.length}`);

    const branches = await prisma.branch.findMany();
    assert.equal(branches.length, 16, `Harus ada 16 Outlet, ditemukan ${branches.length}`);

    const activeBranches = branches.filter((b) => b.isActive);
    assert.equal(activeBranches.length, 1, "Pilot fase ini harus memiliki tepat 1 outlet aktif");
    assert.equal(
      activeBranches[0].name,
      "Kopi Nuri Concat",
      `Outlet aktif harus 'Kopi Nuri Concat', ditemukan '${activeBranches[0].name}'`
    );

    for (const b of brands) {
      assert.ok(
        b.settings.length >= 14,
        `Brand ${b.name} harus memiliki minimal 14 Setting, ditemukan ${b.settings.length}`
      );
    }

    const gmUser = await prisma.user.findUnique({ where: { username: "gm" } });
    const smConcat = await prisma.user.findUnique({ where: { username: "admin" } });
    const cashierConcat = await prisma.user.findUnique({ where: { username: "kasir" } });
    assert.ok(gmUser && gmUser.role === "GM", "Akun GM harus tersedia dengan role GM");
    assert.equal(gmUser.branchId, null, "GM tidak boleh terikat ke outlet");
    assert.equal(gmUser.brandId, null, "GM tidak boleh terikat ke 1 brand");
    assert.ok(smConcat && smConcat.role === "SM", "Akun admin lama harus termigrasi ke role SM");
    assert.equal(smConcat.branchId, activeBranches[0].id, "SM harus terikat ke Kopi Nuri Concat");
    assert.ok(
      cashierConcat && cashierConcat.role === "CASHIER" && cashierConcat.branchId === activeBranches[0].id,
      "Akun kasir harus terikat ke Kopi Nuri Concat"
    );

    const kopiNuriBrand = brands.find((b) => b.slug === "kopi-nuri-indonesia");
    const bentoKopiBrand = brands.find((b) => b.slug === "bento-kopi-indonesia");
    assert.ok(kopiNuriBrand && bentoKopiBrand, "Brand Kopi Nuri Indonesia dan Bento Kopi Indonesia harus ada");

    const kopiNuriSeturan = branches.find(
      (b) => b.brandId === kopiNuriBrand.id && b.name === "Kopi Nuri Seturan"
    );
    const bentoNologaten = branches.find(
      (b) => b.brandId === bentoKopiBrand.id && b.name === "Bento Kopi Nologaten"
    );
    assert.ok(kopiNuriSeturan && bentoNologaten, "Outlet Kopi Nuri Seturan & Bento Kopi Nologaten harus ada");
    console.log("   ✅ LULUS: 5 Brand, 16 Outlet (Kopi Nuri Concat aktif), role GM/SM/CASHIER valid.");

    // ------------------------------------------------------------------
    // SKENARIO 2: Isolasi SM Outlet A vs Outlet B (Server Guard + Domain)
    // ------------------------------------------------------------------
    console.log("2. Verifikasi Isolasi SM Outlet A terhadap Outlet B...");
    const smStaffA: AuthenticatedStaff = {
      id: smConcat.id,
      name: smConcat.name,
      role: "SM",
      brandId: kopiNuriBrand.id,
      branchId: activeBranches[0].id,
      brandName: kopiNuriBrand.name,
      branchName: activeBranches[0].name,
    };

    assert.equal(
      resolveBranchScope(smStaffA),
      activeBranches[0].id,
      "SM tanpa parameter harus otomatis scoped ke outlet A"
    );
    assert.throws(
      () => resolveBranchScope(smStaffA, kopiNuriSeturan.id),
      /outlet lain/i,
      "SM outlet A harus ditolak saat meminta data outlet B"
    );
    assert.throws(
      () => resolveBrandScope(smStaffA, bentoKopiBrand.id),
      /brand lain/i,
      "SM brand A harus ditolak saat meminta data brand B"
    );
    assert.throws(
      () => assertOutletAccess(smStaffA, kopiNuriSeturan.id, kopiNuriBrand.id),
      /outlet lain/i,
      "assertOutletAccess harus menolak akses record milik outlet B"
    );
    console.log("   ✅ LULUS: Scope guard SM menolak pembacaan/mutasi outlet B dan brand B.");

    // ------------------------------------------------------------------
    // SKENARIO 3: SM Dilarang Akses Pengaturan, Katalog Reward, WA, & Audit
    // ------------------------------------------------------------------
    console.log("3. Verifikasi Pembatasan Menu & Endpoint GM-Only untuk SM...");
    const middlewareSrc = fs.readFileSync(
      path.join(process.cwd(), "src/middleware.ts"),
      "utf8"
    );
    for (const gmPath of [
      "/admin/reward",
      "/admin/pengaturan",
      "/admin/outlet",
      "/admin/whatsapp",
      "/admin/audit",
    ]) {
      assert.ok(
        middlewareSrc.includes(gmPath),
        `Middleware harus memblokir non-GM untuk prefix ${gmPath}`
      );
    }
    const pengaturanSrc = fs.readFileSync(
      path.join(process.cwd(), "src/app/actions/pengaturan.ts"),
      "utf8"
    );
    const whatsappSrc = fs.readFileSync(
      path.join(process.cwd(), "src/app/actions/whatsapp.ts"),
      "utf8"
    );
    const rewardSrc = fs.readFileSync(
      path.join(process.cwd(), "src/app/actions/reward.ts"),
      "utf8"
    );
    assert.ok(pengaturanSrc.includes("requireGM()"), "pengaturan.ts harus memakai requireGM()");
    assert.ok(whatsappSrc.includes("requireGM()"), "whatsapp.ts harus memakai requireGM()");
    assert.ok(rewardSrc.includes("requireGM()"), "reward.ts harus memakai requireGM()");
    const appShellSrc = fs.readFileSync(
      path.join(process.cwd(), "src/components/app-shell.tsx"),
      "utf8"
    );
    const gmBlockMatch = appShellSrc.match(/if \(role === "GM"\) \{[\s\S]*?return \[([\s\S]*?)\];\s*\}/);
    assert.ok(gmBlockMatch, "Blok navigasi GM di app-shell.tsx harus ditemukan");
    assert.ok(
      !gmBlockMatch[1].includes('"/kasir"'),
      "Menu GM tidak boleh menampilkan Kasir transaksi (/kasir)"
    );
    assert.ok(
      !gmBlockMatch[1].includes('"/kasir/tukar"'),
      "Menu GM tidak boleh menampilkan Tukar reward (/kasir/tukar)"
    );
    assert.ok(
      !gmBlockMatch[1].includes('"/kasir/voucher"'),
      "Menu GM tidak boleh menampilkan Validasi voucher (/kasir/voucher)"
    );
    assert.ok(
      middlewareSrc.includes('role === "GM"'),
      "Middleware harus memblokir GM dari rute /kasir/*"
    );
    console.log("   ✅ LULUS: Middleware, sidebar GM, & Server Actions mengunci hak akses dengan benar.");

    // ------------------------------------------------------------------
    // SKENARIO 4: Keunikan Nomor HP Member Per Brand + Isolasi Transaksi
    // ------------------------------------------------------------------
    console.log("4. Verifikasi Nomor HP Member Unik Per Brand (Bisa Sama Beda Brand)...");
    const sharedPhone = "6281900001234";
    const mKopiNuri = await prisma.member.create({
      data: {
        brandId: kopiNuriBrand.id,
        branchId: activeBranches[0].id,
        code: "TST-KN-001",
        name: "Uji Multi Brand KN",
        phone: sharedPhone,
        source: "SM",
        segment: "MAHASISWA",
        isActive: true,
      },
    });
    createdMemberIds.push(mKopiNuri.id);
    assert.equal(mKopiNuri.segment, "MAHASISWA", "Kategori member MAHASISWA harus tersimpan");

    const mBentoKopi = await prisma.member.create({
      data: {
        brandId: bentoKopiBrand.id,
        branchId: bentoNologaten.id,
        code: "TST-BK-001",
        name: "Uji Multi Brand BK",
        phone: sharedPhone,
        source: "SM",
        segment: "PEKERJA",
        isActive: true,
      },
    });
    createdMemberIds.push(mBentoKopi.id);
    assert.equal(mBentoKopi.segment, "PEKERJA", "Kategori member PEKERJA harus tersimpan");

    let duplicateRejected = false;
    try {
      await prisma.member.create({
        data: {
          brandId: kopiNuriBrand.id,
          branchId: kopiNuriSeturan.id,
          code: "TST-KN-002",
          name: "Uji Duplikat Same Brand",
          phone: sharedPhone,
          source: "SM",
          isActive: true,
        },
      });
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      duplicateRejected = code === "P2002";
    }
    assert.ok(
      duplicateRejected,
      "Nomor HP sama dalam brand yang sama harus ditolak unique constraint"
    );

    // Transaksi di Kopi Nuri tidak mengubah poin di Bento Kopi
    await createTransaction({
      memberId: mKopiNuri.id,
      amount: 100000,
      cashierId: cashierConcat.id,
      shift: "PAGI",
      idempotencyKey: `test-brand-iso-${Date.now()}`,
    });
    assert.equal(await getMemberBalance(mKopiNuri.id), 50, "Saldo KN harus 50 poin");
    assert.equal(await getMemberBalance(mBentoKopi.id), 0, "Saldo BK harus tetap 0 poin");
    assert.equal(await getMemberLevel(mKopiNuri.id, kopiNuriBrand.id), "Silver");

    // Kasir Kopi Nuri tidak boleh scan/transaksi untuk member Bento Kopi
    await assert.rejects(
      () =>
        createTransaction({
          memberId: mBentoKopi.id,
          amount: 50000,
          cashierId: cashierConcat.id,
          shift: "PAGI",
          idempotencyKey: `test-cross-brand-${Date.now()}`,
        }),
      /bukan milik brand/i
    );
    console.log("   ✅ LULUS: HP unik per brand tervalidasi & saldo/transaksi terpisah antar brand.");

    // ------------------------------------------------------------------
    // SKENARIO 5: Koreksi Poin, Pembatalan Penukaran (Stok Outlet) & AuditLog
    // ------------------------------------------------------------------
    console.log("5. Verifikasi AuditLog Wajib pada Koreksi Poin & Pembatalan + Stok Merch Outlet...");
    // Alasan kosong ditolak
    await assert.rejects(
      () =>
        executeAdjustPoints({
          memberId: mKopiNuri.id,
          points: 20,
          reason: "   ",
          actorId: smConcat.id,
        }),
      /Alasan koreksi wajib diisi/i
    );

    const adjRes = await executeAdjustPoints({
      memberId: mKopiNuri.id,
      points: 100,
      reason: "Uji audit koreksi poin SM",
      actorId: smConcat.id,
    });
    auditTargetIds.push(mKopiNuri.id);
    assert.equal(adjRes.newBalance, 150);

    const adjustAudit = await prisma.auditLog.findFirst({
      where: {
        action: "POINT_ADJUST",
        targetId: mKopiNuri.id,
        actorId: smConcat.id,
      },
      orderBy: { createdAt: "desc" },
    });
    assert.ok(adjustAudit, "AuditLog POINT_ADJUST harus tercatat");
    assert.equal(adjustAudit.reason, "Uji audit koreksi poin SM");

    // Buat merch uji + stok outlet Concat = 2
    const merch = await prisma.reward.create({
      data: {
        brandId: kopiNuriBrand.id,
        name: "TEST Merch Audit Outlet",
        pointsCost: 100,
        stock: 0,
        category: "MERCH",
        kind: "MERCH",
        isActive: true,
      },
    });
    createdRewardIds.push(merch.id);
    await prisma.branchRewardStock.create({
      data: {
        branchId: activeBranches[0].id,
        rewardId: merch.id,
        stock: 2,
      },
    });

    const redeemRes = await executeRedeemReward({
      memberId: mKopiNuri.id,
      rewardId: merch.id,
      actorId: smConcat.id,
      shift: "SIANG",
    });
    const stockAfterRedeem = await prisma.branchRewardStock.findUnique({
      where: {
        branchId_rewardId: { branchId: activeBranches[0].id, rewardId: merch.id },
      },
    });
    assert.equal(stockAfterRedeem?.stock, 1, "Stok merch outlet harus berkurang menjadi 1");

    await assert.rejects(
      () =>
        executeCancelRedemption({
          redemptionId: redeemRes.redemption.id,
          actorId: smConcat.id,
          reason: "",
        }),
      /Alasan pembatalan wajib diisi/i
    );

    await executeCancelRedemption({
      redemptionId: redeemRes.redemption.id,
      actorId: smConcat.id,
      reason: "Batal karena salah pilih item di kasir",
    });
    const stockAfterCancel = await prisma.branchRewardStock.findUnique({
      where: {
        branchId_rewardId: { branchId: activeBranches[0].id, rewardId: merch.id },
      },
    });
    assert.equal(stockAfterCancel?.stock, 2, "Stok merch outlet harus kembali ke 2 setelah dibatalkan");

    const cancelAudit = await prisma.auditLog.findFirst({
      where: {
        action: "REDEMPTION_CANCEL",
        targetId: redeemRes.redemption.id,
        actorId: smConcat.id,
      },
    });
    assert.ok(cancelAudit, "AuditLog REDEMPTION_CANCEL harus tercatat");

    // GM bisa melihat semua brand & outlet via scope guard
    const gmStaff: AuthenticatedStaff = {
      id: gmUser.id,
      name: gmUser.name,
      role: "GM",
      brandId: null,
      branchId: null,
      brandName: null,
      branchName: null,
    };
    assert.equal(resolveBrandScope(gmStaff, bentoKopiBrand.id), bentoKopiBrand.id);
    assert.equal(resolveBranchScope(gmStaff, bentoNologaten.id), bentoNologaten.id);
    console.log("   ✅ LULUS: AuditLog & stok merch per outlet terverifikasi; GM dapat mengakses semua brand/outlet.");

    // ------------------------------------------------------------------
    // SKENARIO 6: WAGateway Primary Driver + Env-Only API Keys
    // ------------------------------------------------------------------
    console.log("6. Verifikasi WAGateway Primary Driver & Keamanan Kunci API...");
    process.env.WA_PROVIDER = "gateway";
    process.env.WA_DRY_RUN = "true";
    assert.equal(resolveWaProvider(), "gateway", "Default WA provider harus 'gateway'");
    assert.equal(resolveWaProvider("meta"), "meta", "Override 'meta' harus didukung");

    const waResult = await sendTemplate(
      mKopiNuri.phone,
      "comeback_template",
      [mKopiNuri.name, "150"],
      {
        memberId: mKopiNuri.id,
        brandId: kopiNuriBrand.id,
        brandSlug: kopiNuriBrand.slug,
        provider: "gateway",
        dryRun: true,
      }
    );
    assert.equal(waResult.provider, "gateway");
    assert.equal(waResult.dryRun, true);
    assert.equal(waResult.status, "SKIPPED");

    const waLog = await prisma.waMessageLog.findFirst({
      where: { memberId: mKopiNuri.id, brandId: kopiNuriBrand.id },
    });
    assert.ok(waLog, "WaMessageLog harus tercatat dengan brandId");

    // Pastikan tidak ada kolom API key / access token di schema Brand
    const brandKeys = Object.keys(kopiNuriBrand);
    assert.ok(
      !brandKeys.some((k) => k.toLowerCase().includes("apikey") || k.toLowerCase().includes("token")),
      "Model Brand tidak boleh menyimpan API key atau token WhatsApp"
    );
    console.log("   ✅ LULUS: WAGateway driver + dry-run + isolasi API key env terverifikasi.");

    // ------------------------------------------------------------------
    // SKENARIO 7 (BRD v1.3): GM Read-Only (Tolak Transaksi/Tukar/Voucher/Adjust/Cancel)
    //                         vs SM Outlet Sendiri Berhasil vs SM Outlet Lain Ditolak
    // ------------------------------------------------------------------
    console.log("7. Verifikasi BRD v1.3: GM Ditolak di Fungsi Inti, SM Outlet Sendiri Berhasil, SM Outlet Lain Ditolak...");

    // Siapkan reward SINGLE uji untuk penukaran SM & validasi voucher
    const voucherReward = await prisma.reward.create({
      data: {
        brandId: kopiNuriBrand.id,
        name: "TEST Drink Voucher BRD",
        pointsCost: 100,
        stock: null,
        category: "DRINK",
        kind: "SINGLE",
        isBundleOption: false,
        isRedeemableAlone: true,
        isActive: true,
      },
    });
    createdRewardIds.push(voucherReward.id);

    // Tambah poin agar mKopiNuri cukup (>= 200 poin) untuk uji penukaran
    await executeAdjustPoints({
      memberId: mKopiNuri.id,
      points: 100,
      reason: "Modal uji penukaran BRD v1.3",
      actorId: smConcat.id,
    });

    // Buat akun sementara SM Seturan (outlet lain di brand sama) & SM Bento (outlet brand lain)
    const smSeturan = await prisma.user.create({
      data: {
        name: "Uji SM Seturan",
        username: "tst_sm_seturan",
        passwordHash: "hash",
        role: "SM",
        brandId: kopiNuriBrand.id,
        branchId: kopiNuriSeturan.id,
        isActive: true,
      },
    });
    createdUserIds.push(smSeturan.id);

    const smBento = await prisma.user.create({
      data: {
        name: "Uji SM Bento Nologaten",
        username: "tst_sm_bento",
        passwordHash: "hash",
        role: "SM",
        brandId: bentoKopiBrand.id,
        branchId: bentoNologaten.id,
        isActive: true,
      },
    });
    createdUserIds.push(smBento.id);

    // 7a. GM memanggil createTransaction -> DITOLAK
    await assert.rejects(
      () =>
        createTransaction({
          memberId: mKopiNuri.id,
          amount: 50000,
          cashierId: gmUser.id,
          shift: "PAGI",
          branchId: activeBranches[0].id,
          idempotencyKey: `test-gm-tx-${Date.now()}`,
        }),
      /role GM tidak diperbolehkan/i,
      "GM memanggil createTransaction harus DITOLAK"
    );

    // 7b. GM memanggil executeRedeemReward -> DITOLAK
    await assert.rejects(
      () =>
        executeRedeemReward({
          memberId: mKopiNuri.id,
          rewardId: voucherReward.id,
          actorId: gmUser.id,
          actorBranchId: activeBranches[0].id,
          shift: "PAGI",
        }),
      /role GM tidak diperbolehkan/i,
      "GM memanggil executeRedeemReward harus DITOLAK"
    );

    // 7c. GM memanggil executeAdjustPoints -> DITOLAK
    await assert.rejects(
      () =>
        executeAdjustPoints({
          memberId: mKopiNuri.id,
          points: 10,
          reason: "Uji GM koreksi poin",
          actorId: gmUser.id,
        }),
      /Store Manager/i,
      "GM memanggil executeAdjustPoints harus DITOLAK"
    );

    // 7d. SM outlet sendiri (smConcat) memanggil createTransaction -> BERHASIL
    const smTx = await createTransaction({
      memberId: mKopiNuri.id,
      amount: 40000,
      cashierId: smConcat.id,
      shift: "SIANG",
      idempotencyKey: `test-sm-own-tx-${Date.now()}`,
    });
    assert.equal(smTx.pointsEarned, 20, "SM outlet sendiri harus berhasil mencatat transaksi (+20 poin)");

    // 7e. SM outlet sendiri (smConcat) memanggil executeRedeemReward -> BERHASIL
    const smRedeem = await executeRedeemReward({
      memberId: mKopiNuri.id,
      rewardId: voucherReward.id,
      actorId: smConcat.id,
      actorBranchId: activeBranches[0].id,
      shift: "SIANG",
    });
    assert.ok(smRedeem.redemption.voucherCode.startsWith("KN-"), "SM outlet sendiri harus berhasil menukar reward");

    // 7f. GM memanggil executeValidateVoucher -> DITOLAK
    await assert.rejects(
      () =>
        executeValidateVoucher({
          voucherCode: smRedeem.redemption.voucherCode,
          actorId: gmUser.id,
        }),
      /role GM tidak diperbolehkan/i,
      "GM memanggil executeValidateVoucher harus DITOLAK"
    );

    // 7g. GM memanggil executeCancelRedemption -> DITOLAK
    await assert.rejects(
      () =>
        executeCancelRedemption({
          redemptionId: smRedeem.redemption.id,
          actorId: gmUser.id,
          reason: "Uji GM batal",
        }),
      /Store Manager/i,
      "GM memanggil executeCancelRedemption harus DITOLAK"
    );

    // 7h. SM outlet lain ditolak:
    // - smBento (outlet brand lain) memanggil createTransaction & executeRedeemReward pada member Kopi Nuri -> DITOLAK
    // - smSeturan (outlet lain) memanggil createTransaction untuk branch Concat -> DITOLAK
    // - smSeturan (outlet lain) memanggil executeAdjustPoints & executeCancelRedemption untuk member/penukaran Concat -> DITOLAK
    await assert.rejects(
      () =>
        createTransaction({
          memberId: mKopiNuri.id,
          amount: 50000,
          cashierId: smBento.id,
          shift: "PAGI",
          idempotencyKey: `test-sm-bento-tx-${Date.now()}`,
        }),
      /bukan milik brand/i
    );
    await assert.rejects(
      () =>
        executeRedeemReward({
          memberId: mKopiNuri.id,
          rewardId: voucherReward.id,
          actorId: smBento.id,
          shift: "PAGI",
        }),
      /bukan milik brand/i
    );
    await assert.rejects(
      () =>
        createTransaction({
          memberId: mKopiNuri.id,
          amount: 50000,
          cashierId: smSeturan.id,
          shift: "PAGI",
          branchId: activeBranches[0].id,
          idempotencyKey: `test-sm-other-outlet-tx-${Date.now()}`,
        }),
      /outlet sendiri/i
    );
    await assert.rejects(
      () =>
        executeAdjustPoints({
          memberId: mKopiNuri.id,
          points: 10,
          reason: "Uji SM outlet lain koreksi",
          actorId: smSeturan.id,
        }),
      /outlet sendiri/i
    );
    await assert.rejects(
      () =>
        executeCancelRedemption({
          redemptionId: smRedeem.redemption.id,
          actorId: smSeturan.id,
          reason: "Uji SM outlet lain batal",
        }),
      /outlet sendiri/i
    );

    console.log("   ✅ LULUS: GM ditolak di seluruh operasi transaksi/tukar/voucher/adjust/cancel; SM outlet sendiri berhasil; SM outlet lain ditolak.");

    console.log("\n===============================================================");
    console.log("  SEMUA 7 SKENARIO PENGUJIAN BRAND/OUTLET/GM/SM LULUS 100%!      ");
    console.log("===============================================================");
  } finally {
    await cleanupTestData(
      createdMemberIds,
      createdUserIds,
      createdRewardIds,
      auditTargetIds
    );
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
