import prisma from "../src/lib/prisma";
import { getSettingNumber, SETTING_KEYS } from "../src/lib/settings";
import { getMemberBalance } from "../src/lib/points";
import { sendTemplate } from "../src/lib/whatsapp";

async function main() {
  console.log("=== PENGUJIAN SKENARIO LOGIKA WHATSAPP COMEBACK ===");
  process.env.WA_DRY_RUN = "true";

  const pilotBranch = await prisma.branch.findFirst({
    where: { isActive: true },
    select: { id: true, brandId: true },
  });
  if (!pilotBranch) throw new Error("Pilot branch tidak ditemukan");

  const [inactiveDays, cooldownDays] = await Promise.all([
    getSettingNumber(SETTING_KEYS.WA_INACTIVE_DAYS, pilotBranch.brandId).catch(() => 3),
    getSettingNumber(SETTING_KEYS.WA_COOLDOWN_DAYS, pilotBranch.brandId).catch(() => 7),
  ]);

  console.log(`Setting aktif: wa_inactive_days = ${inactiveDays}, wa_cooldown_days = ${cooldownDays}`);

  const now = new Date();
  const twoDaysAgo = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);
  const fourDaysAgo = new Date(now.getTime() - 4 * 24 * 60 * 60 * 1000);
  const fiveDaysAgo = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000);
  const tenDaysAgo = new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000);

  // 1. Bersihkan test members lama jika ada
  await prisma.waMessageLog.deleteMany({
    where: { member: { code: { in: ["TEST-A", "TEST-B", "TEST-C", "TEST-D"] } } },
  });
  await prisma.pointLedger.deleteMany({
    where: { member: { code: { in: ["TEST-A", "TEST-B", "TEST-C", "TEST-D"] } } },
  });
  await prisma.member.deleteMany({
    where: { code: { in: ["TEST-A", "TEST-B", "TEST-C", "TEST-D"] } },
  });

  // 2. Buat data test:
  // Member A: transaksi 2 hari lalu (baseline = 2 hari lalu) -> TIDAK DIKIRIM (karena < 3 hari)
  const memberA = await prisma.member.create({
    data: {
      brandId: pilotBranch.brandId,
      branchId: pilotBranch.id,
      code: "TEST-A",
      name: "Member A (2 Hari)",
      phone: "081299990001",
      pinHash: "hash",
      isActive: true,
      waOptIn: true,
      createdAt: tenDaysAgo,
      lastVisitAt: twoDaysAgo,
      lastWaSentAt: null,
    },
  });

  // Member B: transaksi 4 hari lalu (baseline = 4 hari lalu) -> DIKIRIM
  const memberB = await prisma.member.create({
    data: {
      brandId: pilotBranch.brandId,
      branchId: pilotBranch.id,
      code: "TEST-B",
      name: "Member B (4 Hari)",
      phone: "081299990002",
      pinHash: "hash",
      isActive: true,
      waOptIn: true,
      createdAt: tenDaysAgo,
      lastVisitAt: fourDaysAgo,
      lastWaSentAt: null,
    },
  });

  // Member C: belum pernah transaksi, daftar 5 hari lalu (baseline = 5 hari lalu) -> DIKIRIM
  const memberC = await prisma.member.create({
    data: {
      brandId: pilotBranch.brandId,
      branchId: pilotBranch.id,
      code: "TEST-C",
      name: "Member C (Baru 5 Hari)",
      phone: "081299990003",
      pinHash: "hash",
      isActive: true,
      waOptIn: true,
      createdAt: fiveDaysAgo,
      lastVisitAt: null,
      lastWaSentAt: null,
    },
  });

  // Member D: waOptIn = false -> TIDAK DIKIRIM
  const memberD = await prisma.member.create({
    data: {
      brandId: pilotBranch.brandId,
      branchId: pilotBranch.id,
      code: "TEST-D",
      name: "Member D (OptOut)",
      phone: "081299990004",
      pinHash: "hash",
      isActive: true,
      waOptIn: false,
      createdAt: tenDaysAgo,
      lastVisitAt: fourDaysAgo,
      lastWaSentAt: null,
    },
  });

  console.log("Data uji siap:");
  console.log(`- Member A: ${memberA.code} (lastVisit: 2 hari lalu, waOptIn: true)`);
  console.log(`- Member B: ${memberB.code} (lastVisit: 4 hari lalu, waOptIn: true)`);
  console.log(`- Member C: ${memberC.code} (lastVisit: null, createdAt: 5 hari lalu, waOptIn: true)`);
  console.log(`- Member D: ${memberD.code} (lastVisit: 4 hari lalu, waOptIn: false)`);

  // Logika filter candidate sama persis dengan route cron
  async function runCandidateSelection() {
    const inactiveCutoff = new Date(
      Date.now() - inactiveDays * 24 * 60 * 60 * 1000
    );
    const cooldownCutoff = new Date(
      Date.now() - cooldownDays * 24 * 60 * 60 * 1000
    );

    const raw = await prisma.member.findMany({
      where: {
        code: { in: ["TEST-A", "TEST-B", "TEST-C", "TEST-D"] },
        isActive: true,
        waOptIn: true,
        OR: [
          { lastVisitAt: { not: null, lt: inactiveCutoff } },
          { lastVisitAt: null, createdAt: { lt: inactiveCutoff } },
        ],
        AND: [
          {
            OR: [{ lastWaSentAt: null }, { lastWaSentAt: { lt: cooldownCutoff } }],
          },
        ],
      },
      select: {
        id: true,
        code: true,
        name: true,
        phone: true,
        createdAt: true,
        lastVisitAt: true,
        lastWaSentAt: true,
      },
    });

    return raw.filter((m) => {
      const baseline = m.lastVisitAt ?? m.createdAt;
      if (baseline > inactiveCutoff) return false;
      if (m.lastWaSentAt && m.lastWaSentAt >= baseline) return false;
      if (m.lastWaSentAt && m.lastWaSentAt >= cooldownCutoff) return false;
      return true;
    });
  }

  // --- RUN 1 ---
  console.log("\n>>> MENJALANKAN CRON RUN 1 <<<");
  const candidatesRun1 = await runCandidateSelection();
  const selectedCodesRun1 = candidatesRun1.map((c) => c.code);
  console.log("Kandidat terpilih RUN 1:", selectedCodesRun1);

  // Verifikasi hasil RUN 1:
  const passA1 = !selectedCodesRun1.includes("TEST-A");
  const passB1 = selectedCodesRun1.includes("TEST-B");
  const passC1 = selectedCodesRun1.includes("TEST-C");
  const passD1 = !selectedCodesRun1.includes("TEST-D");

  console.log(`- Member A tidak terpilih: ${passA1 ? "✅ LULUS" : "❌ GAGAL"}`);
  console.log(`- Member B terpilih: ${passB1 ? "✅ LULUS" : "❌ GAGAL"}`);
  console.log(`- Member C terpilih: ${passC1 ? "✅ LULUS" : "❌ GAGAL"}`);
  console.log(`- Member D tidak terpilih: ${passD1 ? "✅ LULUS" : "❌ GAGAL"}`);

  // Simulasikan pengiriman untuk kandidat terpilih (Member B & C)
  for (const c of candidatesRun1) {
    const bal = await getMemberBalance(c.id);
    const res = await sendTemplate(c.phone, "comeback_template", [c.name, String(bal)], {
      memberId: c.id,
    });
    console.log(`Simulasi kirim ke ${c.code}: status = ${res.status}`);
    await prisma.member.update({
      where: { id: c.id },
      data: { lastWaSentAt: new Date() },
    });
  }

  // --- RUN 2 (UJI ULANG) ---
  console.log("\n>>> MENJALANKAN CRON RUN 2 (UJI ULANG MEMBER B & C TIDAK DIKIRIM LAGI) <<<");
  const candidatesRun2 = await runCandidateSelection();
  const selectedCodesRun2 = candidatesRun2.map((c) => c.code);
  console.log("Kandidat terpilih RUN 2:", selectedCodesRun2);

  const passB2 = !selectedCodesRun2.includes("TEST-B");
  const passC2 = !selectedCodesRun2.includes("TEST-C");
  console.log(`- Member B tidak dikirim ulang: ${passB2 ? "✅ LULUS" : "❌ GAGAL"}`);
  console.log(`- Member C tidak dikirim ulang: ${passC2 ? "✅ LULUS" : "❌ GAGAL"}`);

  // Bersihkan data uji setelah selesai
  await prisma.waMessageLog.deleteMany({
    where: { member: { code: { in: ["TEST-A", "TEST-B", "TEST-C", "TEST-D"] } } },
  });
  await prisma.pointLedger.deleteMany({
    where: { member: { code: { in: ["TEST-A", "TEST-B", "TEST-C", "TEST-D"] } } },
  });
  await prisma.member.deleteMany({
    where: { code: { in: ["TEST-A", "TEST-B", "TEST-C", "TEST-D"] } },
  });

  const allPassed = passA1 && passB1 && passC1 && passD1 && passB2 && passC2;
  console.log(`\n=== KESIMPULAN: ${allPassed ? "SEMUA SKENARIO LULUS 100% 🎉" : "ADA YANG GAGAL"} ===`);
}

main().catch(console.error).finally(() => prisma.$disconnect());
