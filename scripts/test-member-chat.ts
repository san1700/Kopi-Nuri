import assert from "node:assert/strict";

process.env.AUTH_SECRET ||= "test-only-auth-secret-32-chars-minimum!";

import { NextRequest } from "next/server";
import prisma from "../src/lib/prisma";
import { normalizePhone } from "../src/lib/phone";
import {
  MEMBER_SESSION_COOKIE,
  signMemberSessionToken,
} from "../src/lib/member-session-token";
import { evaluateAppRoute } from "../src/lib/route-guard";
import {
  buildMemberChatSystemPrompt,
  buildSmEscalationMessage,
  callGeminiChatResponder,
  escalateMemberChatToSm,
  getMemberChatState,
  normalizeSmPhoneInput,
  parseGeminiChatResponse,
  sendMemberChatMessage,
  startNewMemberChatSession,
  updateOutletSmPhone,
  type MemberChatAiResponder,
} from "../src/lib/member-chat";
import type { SendTemplateOptions, SendTemplateResult } from "../src/lib/whatsapp";

async function runPureSeamTests() {
  console.log("--- 1. Uji Pure Seams (Validasi, Prompt, Parser, Escalation Body, Route Guard) ---");

  // 1a. Normalisasi & validasi smPhone
  assert.equal(normalizeSmPhoneInput(""), null, "Input kosong harus menghasilkan null");
  assert.equal(normalizeSmPhoneInput("   "), null, "Spasi saja harus menghasilkan null");
  assert.equal(
    normalizeSmPhoneInput("0812-3456-7890"),
    "6281234567890",
    "Nomor 0812 harus dinormalisasi ke 62812..."
  );
  assert.equal(
    normalizeSmPhoneInput("+62 813 9988 7766"),
    "6281399887766",
    "Nomor +62 harus dinormalisasi ke 62813..."
  );
  assert.throws(
    () => normalizeSmPhoneInput("12345"),
    /Nomor WhatsApp SM tidak valid/,
    "Nomor terlalu pendek harus ditolak"
  );

  // 1b. Prompt builder mencakup konteks Brand, Outlet, aturan poin dinamis, alur sistem lengkap, dan katalog reward
  const prompt = buildMemberChatSystemPrompt({
    brandName: "Kopi Nuri Indonesia",
    branchName: "Kopi Nuri Concat",
    branchAddress: "Jl. Kaliurang KM 6",
    activeBranches: [
      { name: "Kopi Nuri Concat", address: "Jl. Kaliurang KM 6" },
      { name: "Kopi Nuri Gejayan", address: "Jl. Affandi No. 12" },
    ],
    memberName: "Budi Santoso",
    balance: 250,
    level: "Silver",
    settings: {
      earn_rupiah_unit: "15000",
      earn_points_per_unit: "7",
      signup_bonus: "25",
      redeem_min_points: "120",
      redeem_daily_limit: "2",
      level_silver_min: "0",
      level_gold_min: "600",
      level_platinum_min: "1800",
      wa_inactive_days: "5",
      wa_cooldown_days: "10",
    },
    rewards: [
      {
        name: "Es Kopi Susu Nuri",
        pointsCost: 120,
        kind: "SINGLE",
        category: "DRINK",
        description: "Kopi susu gula aren",
        isBundleOption: true,
        isRedeemableAlone: true,
      },
      {
        name: "Kentang Goreng Paket",
        pointsCost: 150,
        kind: "SINGLE",
        category: "SNACK",
        description: null,
        isBundleOption: true,
        isRedeemableAlone: false,
      },
      {
        name: "Paket 1.000 Poin",
        pointsCost: 1000,
        kind: "BUNDLE",
        category: null,
        description: "1 Minuman + 1 Snack + 1 Makanan",
        isBundleOption: false,
        isRedeemableAlone: true,
      },
      {
        name: "Tumbler Kopi Nuri",
        pointsCost: 800,
        kind: "MERCH",
        category: "MERCH",
        description: "Tumbler stainless",
        isBundleOption: false,
        isRedeemableAlone: true,
        merchStockStatus: "Tersedia",
      },
      {
        name: "Kaos Kopi Nuri",
        pointsCost: 900,
        kind: "MERCH",
        category: "MERCH",
        description: null,
        isBundleOption: false,
        isRedeemableAlone: true,
        merchStockStatus: "Habis",
      },
    ],
  });
  assert.ok(prompt.includes("Kopi Nuri Indonesia"), "Prompt harus menyebut Brand");
  assert.ok(prompt.includes("Kopi Nuri Concat"), "Prompt harus menyebut Outlet");
  assert.ok(prompt.includes("Kopi Nuri Gejayan"), "Prompt harus memuat daftar Outlet aktif Brand");
  assert.ok(prompt.includes("Rp 15.000") || prompt.includes("15000"), "Prompt harus memuat earn_rupiah_unit dinamis");
  assert.ok(prompt.includes("7 poin"), "Prompt harus memuat earn_points_per_unit dinamis");
  assert.ok(prompt.includes("25 poin"), "Prompt harus memuat signup_bonus dinamis");
  assert.ok(prompt.includes("120 poin"), "Prompt harus memuat redeem_min_points dinamis");
  assert.ok(prompt.includes("2 kali per hari"), "Prompt harus memuat redeem_daily_limit dinamis");
  assert.ok(prompt.includes("600") && prompt.includes("1.800"), "Prompt harus memuat ambang level dinamis");
  assert.ok(prompt.includes("Es Kopi Susu Nuri"), "Prompt harus memuat katalog reward");
  assert.ok(
    prompt.includes("Kentang Goreng Paket") && /Khusus opsi paket/i.test(prompt),
    "Prompt harus menandai item khusus opsi paket"
  );
  assert.ok(
    /Es Kopi Susu Nuri.*Dapat ditukar satuan/i.test(prompt),
    "Prompt harus menandai item yang dapat ditukar satuan"
  );
  assert.ok(
    /Tumbler Kopi Nuri.*Tersedia/i.test(prompt),
    "Prompt harus memuat status stok merchandise Tersedia di Outlet terdaftar"
  );
  assert.ok(
    /Kaos Kopi Nuri.*Habis/i.test(prompt),
    "Prompt harus memuat status stok merchandise Habis di Outlet terdaftar"
  );
  assert.ok(prompt.includes("needsEscalation"), "Prompt harus menjelaskan kontrak JSON eskalasi");

  // Panduan alur sistem lengkap
  assert.ok(prompt.includes("QR Kartu Member") && prompt.includes("statis"), "Prompt harus menjelaskan QR Member statis");
  assert.ok(prompt.includes("Voucher") && prompt.includes("UNUSED") && prompt.includes("Penukaran"), "Prompt harus menjelaskan Voucher mandiri dan Penukaran di kasir");
  assert.ok(prompt.includes("Paket 1.000 Poin") || prompt.includes("3 komponen"), "Prompt harus menjelaskan cara kerja Paket 1.000 Poin");
  assert.ok(prompt.includes("Perolehan Poin") && prompt.includes("Saldo Poin"), "Prompt harus membedakan Perolehan Poin dan Saldo Poin");
  assert.ok(prompt.includes("tidak turun") || prompt.includes("tidak akan turun"), "Prompt harus menegaskan level tidak turun setelah tukar poin");
  assert.ok(prompt.includes("isolasi") || prompt.includes("terpisah per Brand"), "Prompt harus menjelaskan isolasi data per Brand");
  for (const tabName of ["Beranda", "Voucher", "Reward", "Riwayat", "Profil"]) {
    assert.ok(prompt.includes(tabName), `Prompt harus menjelaskan fungsi tab ${tabName}`);
  }
  assert.ok(prompt.includes("STOP"), "Prompt harus menjelaskan kebijakan opt-in / STOP WhatsApp");

  // Batas privasi konteks LLM & aturan eskalasi selektif
  assert.ok(
    !prompt.includes("Pertanyaan tidak bisa dijawab pasti dari data di atas"),
    "Prompt tidak boleh memakai aturan lama yang mengauto-eskalasi semua pertanyaan di luar data"
  );
  assert.ok(
    /tidak.*riwayat transaksi/i.test(prompt) &&
      /tidak.*Voucher aktif/i.test(prompt) &&
      /tidak.*Perolehan Poin/i.test(prompt),
    "Prompt harus menegaskan batas privasi (tidak mengirim riwayat transaksi, Voucher aktif, atau Perolehan Poin)"
  );
  assert.ok(
    prompt.includes("Hubungi SM Outlet") && /di luar data sistem/i.test(prompt),
    "Prompt harus mengarahkan pertanyaan di luar data sistem dijawab jujur tanpa auto-eskalasi dengan saran tombol Hubungi SM Outlet"
  );
  assert.ok(
    /kebingungan.*aturan/i.test(prompt) && /keluhan|insiden operasional/i.test(prompt),
    "Prompt harus membedakan kebingungan aturan (tanpa eskalasi) dan keluhan/insiden operasional nyata (eskalasi)"
  );

  // 1c. Parser JSON Gemini (termasuk fenced markdown & invalid JSON)
  const parsedOk = parseGeminiChatResponse(
    '```json\n{"reply":"Setiap Rp 10.000 dapat 5 poin ya Kak!","needsEscalation":false,"escalationReason":null}\n```'
  );
  assert.equal(parsedOk.reply, "Setiap Rp 10.000 dapat 5 poin ya Kak!");
  assert.equal(parsedOk.needsEscalation, false);

  const parsedEsc = parseGeminiChatResponse(
    '{"reply":"Mohon maaf, pertanyaan ini perlu ditindaklanjuti SM outlet.","needsEscalation":true,"escalationReason":"Keluhan transaksi"}'
  );
  assert.equal(parsedEsc.needsEscalation, true);
  assert.equal(parsedEsc.escalationReason, "Keluhan transaksi");

  const parsedInvalid = parseGeminiChatResponse("not-json-plain-text");
  assert.equal(parsedInvalid.reply, "not-json-plain-text");
  assert.equal(parsedInvalid.needsEscalation, false);

  // 1d. Fallback aman ketika GEMINI_API_KEY kosong
  const prevKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const fallbackRes = await callGeminiChatResponder({
      systemPrompt: prompt,
      history: [],
      userMessage: "Kopi saya tertukar tadi pagi",
    });
    assert.equal(
      fallbackRes.needsEscalation,
      true,
      "Jika GEMINI_API_KEY kosong, harus fallback aman dengan needsEscalation=true"
    );
    assert.ok(
      fallbackRes.reply.length > 10,
      "Fallback harus memberi pesan ramah ke Member"
    );
  } finally {
    if (prevKey !== undefined) {
      process.env.GEMINI_API_KEY = prevKey;
    }
  }

  // 1e. Format pesan WA eskalasi ke SM berisi nama member, ringkasan, dan link wa.me/
  const waBody = buildSmEscalationMessage({
    brandName: "Kopi Nuri Indonesia",
    branchName: "Kopi Nuri Concat",
    memberName: "Budi Santoso",
    memberCode: "MBR-TEST01",
    memberPhone: "081234567890",
    reason: "AI tidak dapat menjawab keluhan pesanan",
    messages: [
      { sender: "MEMBER", content: "Minuman saya tadi kurang manis dan belum dapat poin" },
      { sender: "AI", content: "Mohon maaf atas kendalanya, kami teruskan ke SM outlet." },
    ],
  });
  assert.ok(waBody.includes("Budi Santoso"), "Pesan WA ke SM harus memuat nama Member");
  assert.ok(waBody.includes("Kopi Nuri Concat"), "Pesan WA ke SM harus memuat nama Outlet");
  assert.ok(
    waBody.includes("https://wa.me/6281234567890"),
    "Pesan WA ke SM harus memuat tautan wa.me/ Member"
  );
  assert.ok(
    waBody.includes("Minuman saya tadi kurang manis"),
    "Pesan WA ke SM harus memuat ringkasan percakapan"
  );

  // 1f. Route guard: /member/chat wajib terautentikasi sebagai active member
  const unauthChatRes = await evaluateAppRoute(
    new NextRequest("http://localhost:3000/member/chat"),
    null
  );
  assert.equal(unauthChatRes.status, 307);
  assert.equal(
    new URL(unauthChatRes.headers.get("location")!).pathname,
    "/member/login",
    "Unauthenticated /member/chat harus redirect ke /member/login"
  );

  const activeToken = await signMemberSessionToken({
    status: "active",
    memberId: "member-1",
    memberCode: "MBR-000001",
    brandId: "brand-1",
    branchId: "branch-1",
    tokenVersion: 1,
  });
  const authChatRes = await evaluateAppRoute(
    new NextRequest("http://localhost:3000/member/chat", {
      headers: { cookie: `${MEMBER_SESSION_COOKIE}=${activeToken}` },
    }),
    null
  );
  assert.equal(authChatRes.headers.get("location"), null);
  assert.equal(authChatRes.headers.get("x-middleware-next"), "1");

  console.log("✓ Semua pengujian pure seam lulus");
}

async function runDbIntegrationTests() {
  console.log("--- 2. Uji Integrasi DB (smPhone, ChatSession/Message, Eskalasi AI & Manual, WA Dry Run) ---");

  const branch = await prisma.branch.findFirst({
    where: { isActive: true },
    select: { id: true, brandId: true, name: true, smPhone: true },
  });
  assert.ok(branch, "Branch aktif harus tersedia di database");

  const gm = await prisma.user.findFirst({
    where: { role: "GM", isActive: true },
    select: { id: true },
  });
  assert.ok(gm, "User GM harus tersedia di database");

  const originalSmPhone = branch.smPhone;
  const testMemberCode = "MBR-CHAT01";
  const testMemberPhone = normalizePhone("089955443322");
  const testSmPhoneInput = "081277889900";
  const expectedSmPhone = "6281277889900";
  const testVoucherCode = "VCR-PRVCHAT1";
  const testRewardPrefix = "[UJI-CHAT-01]";

  async function cleanup() {
    const existingMember = await prisma.member.findUnique({
      where: { brandId_code: { brandId: branch!.brandId, code: testMemberCode } },
      select: { id: true },
    });
    if (existingMember) {
      await prisma.memberChatMessage.deleteMany({
        where: { session: { memberId: existingMember.id } },
      });
      await prisma.memberChatSession.deleteMany({
        where: { memberId: existingMember.id },
      });
      await prisma.waMessageLog.deleteMany({
        where: { memberId: existingMember.id },
      });
      await prisma.pointLedger.deleteMany({
        where: { memberId: existingMember.id },
      });
      await prisma.redemptionItem.deleteMany({
        where: { redemption: { memberId: existingMember.id } },
      });
      await prisma.redemption.deleteMany({
        where: { memberId: existingMember.id },
      });
      await prisma.transaction.deleteMany({
        where: { memberId: existingMember.id },
      });
      await prisma.member.delete({
        where: { id: existingMember.id },
      });
    }
    const testRewards = await prisma.reward.findMany({
      where: { brandId: branch!.brandId, name: { startsWith: testRewardPrefix } },
      select: { id: true },
    });
    if (testRewards.length > 0) {
      const testRewardIds = testRewards.map((r) => r.id);
      await prisma.branchRewardStock.deleteMany({
        where: { rewardId: { in: testRewardIds } },
      });
      await prisma.reward.deleteMany({
        where: { id: { in: testRewardIds } },
      });
    }
    await prisma.auditLog.deleteMany({
      where: {
        actorId: gm!.id,
        action: "BRANCH_SM_PHONE_UPDATE",
        targetId: branch!.id,
        reason: { contains: expectedSmPhone },
      },
    });
    await prisma.branch.update({
      where: { id: branch!.id },
      data: { smPhone: originalSmPhone },
    });
  }

  await cleanup();
  const prevWaDryRun = process.env.WA_DRY_RUN;
  process.env.WA_DRY_RUN = "true";

  try {
    // 2a. GM mengatur smPhone pada Outlet
    const updatedBranch = await updateOutletSmPhone({
      branchId: branch.id,
      smPhone: testSmPhoneInput,
      actorId: gm.id,
    });
    assert.equal(
      updatedBranch.smPhone,
      expectedSmPhone,
      "smPhone outlet harus tersimpan dalam format 628..."
    );

    const member = await prisma.member.create({
      data: {
        brandId: branch.brandId,
        branchId: branch.id,
        code: testMemberCode,
        name: "Siti Chat Uji",
        phone: testMemberPhone,
        isActive: true,
      },
    });

    const cashierOrSm = await prisma.user.findFirst({
      where: { brandId: branch.brandId, branchId: branch.id, isActive: true },
      select: { id: true },
    });
    const txActorId = cashierOrSm?.id ?? gm.id;

    // 120 BONUS + 27 EARN (totalEarned = 147), lalu 40 REDEEM Voucher UNUSED -> saldo = 107
    await prisma.pointLedger.create({
      data: {
        brandId: branch.brandId,
        branchId: branch.id,
        memberId: member.id,
        points: 120,
        type: "BONUS",
        note: "Modal uji chat member",
      },
    });

    const testTx = await prisma.transaction.create({
      data: {
        brandId: branch.brandId,
        branchId: branch.id,
        memberId: member.id,
        cashierId: txActorId,
        shift: "PAGI",
        amount: 55123,
        pointsEarned: 27,
      },
    });

    await prisma.pointLedger.create({
      data: {
        brandId: branch.brandId,
        branchId: branch.id,
        memberId: member.id,
        points: 27,
        type: "EARN",
        transactionId: testTx.id,
        note: "Belanja Rp 55.123",
      },
    });

    const [bundleOnlyReward, merchReadyReward, merchEmptyReward] = await Promise.all([
      prisma.reward.create({
        data: {
          brandId: branch.brandId,
          name: `${testRewardPrefix} Snack Khusus Paket`,
          pointsCost: 150,
          kind: "SINGLE",
          category: "SNACK",
          isBundleOption: true,
          isRedeemableAlone: false,
          isActive: true,
        },
      }),
      prisma.reward.create({
        data: {
          brandId: branch.brandId,
          name: `${testRewardPrefix} Tumbler Uji`,
          pointsCost: 800,
          kind: "MERCH",
          category: "MERCH",
          isBundleOption: false,
          isRedeemableAlone: true,
          isActive: true,
        },
      }),
      prisma.reward.create({
        data: {
          brandId: branch.brandId,
          name: `${testRewardPrefix} Kaos Uji`,
          pointsCost: 900,
          kind: "MERCH",
          category: "MERCH",
          isBundleOption: false,
          isRedeemableAlone: true,
          isActive: true,
        },
      }),
    ]);

    await Promise.all([
      prisma.branchRewardStock.create({
        data: { branchId: branch.id, rewardId: merchReadyReward.id, stock: 3 },
      }),
      prisma.branchRewardStock.create({
        data: { branchId: branch.id, rewardId: merchEmptyReward.id, stock: 0 },
      }),
    ]);

    const testRedemption = await prisma.redemption.create({
      data: {
        brandId: branch.brandId,
        branchId: branch.id,
        memberId: member.id,
        rewardId: bundleOnlyReward.id,
        pointsSpent: 40,
        voucherCode: testVoucherCode,
        status: "UNUSED",
      },
    });

    await prisma.pointLedger.create({
      data: {
        brandId: branch.brandId,
        branchId: branch.id,
        memberId: member.id,
        points: -40,
        type: "REDEEM",
        redemptionId: testRedemption.id,
        note: `Voucher reward: ${bundleOnlyReward.name}`,
      },
    });

    // 2b. Stub Gemini AI memverifikasi konteks lengkap + batas privasi tanpa eskalasi -> sesi tetap OPEN, 0 WA
    let waCalls: Array<{ to: string; templateName: string; options?: SendTemplateOptions }> = [];
    const spyWaSender = async (
      to: string,
      templateName: string,
      params: string[],
      options?: SendTemplateOptions
    ): Promise<SendTemplateResult> => {
      waCalls.push({ to, templateName, options });
      const { sendTemplate } = await import("../src/lib/whatsapp");
      return sendTemplate(to, templateName, params, options);
    };

    const normalAiStub: MemberChatAiResponder = async ({ systemPrompt, userMessage }) => {
      assert.ok(systemPrompt.includes(branch.name), "System prompt harus membawa nama outlet");
      assert.ok(systemPrompt.includes("Siti Chat Uji"), "System prompt harus menyertakan nama Member");
      assert.ok(systemPrompt.includes("107 poin"), "System prompt harus menyertakan Saldo Poin saat ini (107)");
      assert.ok(
        systemPrompt.includes(`${testRewardPrefix} Snack Khusus Paket`) &&
          /Khusus opsi paket/i.test(systemPrompt),
        "System prompt harus menyertakan penanda item khusus opsi paket"
      );
      assert.ok(
        new RegExp(`${testRewardPrefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} Tumbler Uji.*Tersedia`, "i").test(
          systemPrompt
        ),
        "System prompt harus menyertakan stok merch Tersedia di Outlet Member"
      );
      assert.ok(
        new RegExp(`${testRewardPrefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} Kaos Uji.*Habis`, "i").test(
          systemPrompt
        ),
        "System prompt harus menyertakan stok merch Habis di Outlet Member"
      );
      assert.ok(!systemPrompt.includes(testVoucherCode), "Prompt tidak boleh membocorkan kode Voucher aktif Member");
      assert.ok(!systemPrompt.includes("55123") && !systemPrompt.includes("55.123"), "Prompt tidak boleh membocorkan riwayat transaksi Member");
      assert.ok(!systemPrompt.includes("147"), "Prompt tidak boleh mengirim angka Perolehan Poin (totalEarned) Member");
      assert.ok(userMessage.includes("poin"), "User message harus diteruskan ke AI");
      return {
        reply: "Untuk setiap belanja Rp 10.000 di Kopi Nuri, Kakak mendapat 5 poin ya!",
        needsEscalation: false,
        escalationReason: null,
      };
    };

    const resNormal = await sendMemberChatMessage({
      memberId: member.id,
      message: "Bagaimana cara dapat poin di outlet?",
      aiResponder: normalAiStub,
      waSender: spyWaSender,
    });

    assert.equal(resNormal.session.status, "OPEN", "Sesi harus tetap OPEN jika AI mampu menjawab");
    assert.equal(resNormal.escalated, false);
    assert.equal(waCalls.length, 0, "Tidak boleh kirim WA jika tidak eskalasi");

    const stateAfterNormal = await getMemberChatState(member.id);
    assert.equal(stateAfterNormal.session?.messages.length, 2, "Harus ada 1 pesan MEMBER dan 1 pesan AI");

    // 2c. Stub Gemini AI menyatakan tidak mampu menjawab -> eskalasi otomatis & kirim WA ke smPhone outlet
    const escalateAiStub: MemberChatAiResponder = async () => ({
      reply:
        "Mohon maaf Kak, untuk pengecekan struk transaksi yang belum masuk, saya teruskan ke Store Manager outlet kami ya.",
      needsEscalation: true,
      escalationReason: "Struk transaksi tidak tercatat poin",
    });

    const resAutoEsc = await sendMemberChatMessage({
      memberId: member.id,
      message: "Kemarin saya beli kopi Rp 50.000 tapi poin belum masuk.",
      aiResponder: escalateAiStub,
      waSender: spyWaSender,
    });

    assert.equal(resAutoEsc.session.status, "ESCALATED", "Sesi harus berubah menjadi ESCALATED");
    assert.equal(resAutoEsc.escalated, true);
    assert.equal(resAutoEsc.session.escalatedToPhone, expectedSmPhone);
    assert.equal(waCalls.length, 1, "Eskalasi AI harus memicu 1 panggilan WA ke SM outlet");
    assert.equal(waCalls[0].to, expectedSmPhone, "WA harus dikirim ke smPhone outlet terkait");
    assert.ok(
      waCalls[0].options?.customBody?.includes(`https://wa.me/${testMemberPhone}`),
      "WA eskalasi harus berisi link wa.me/ Member"
    );
    assert.ok(
      waCalls[0].options?.customBody?.includes("Siti Chat Uji"),
      "WA eskalasi harus berisi nama Member"
    );

    const waLogs = await prisma.waMessageLog.findMany({
      where: { memberId: member.id },
    });
    assert.equal(waLogs.length, 1, "WaMessageLog harus mencatat notifikasi eskalasi");
    assert.equal(waLogs[0].status, "SKIPPED", "Mode WA_DRY_RUN=true harus mencatat status SKIPPED");

    // 2d. Mulai percakapan baru & uji tombol manual "Hubungi SM Outlet"
    waCalls = [];
    const newSession = await startNewMemberChatSession(member.id);
    assert.equal(newSession.status, "OPEN");

    await sendMemberChatMessage({
      memberId: member.id,
      message: "Saya ingin komplain soal meja kotor di area luar.",
      aiResponder: async () => ({
        reply: "Terima kasih atas masukannya Kak Siti, kami sangat menghargai laporan ini.",
        needsEscalation: false,
        escalationReason: null,
      }),
      waSender: spyWaSender,
    });
    assert.equal(waCalls.length, 0);

    const manualEsc = await escalateMemberChatToSm({
      memberId: member.id,
      sessionId: newSession.id,
      reason: "Member menekan tombol Hubungi SM Outlet",
      waSender: spyWaSender,
    });

    assert.equal(manualEsc.session.status, "ESCALATED");
    assert.equal(manualEsc.waResult?.status, "SKIPPED");
    assert.equal(waCalls.length, 1, "Tombol Hubungi SM Outlet harus mengirim WA ke SM outlet");
    assert.equal(waCalls[0].to, expectedSmPhone);
    assert.ok(
      waCalls[0].options?.customBody?.includes("meja kotor"),
      "Ringkasan pesan WA manual harus menyertakan isi percakapan terakhir"
    );

    console.log("✓ Semua pengujian integrasi DB lulus");
  } finally {
    if (prevWaDryRun === undefined) {
      delete process.env.WA_DRY_RUN;
    } else {
      process.env.WA_DRY_RUN = prevWaDryRun;
    }
    await cleanup();
    await prisma.$disconnect();
  }
}

async function main() {
  console.log("=== UJI CHAT MASUKAN MEMBER AI & ESKALASI WA SM OUTLET ===");
  await runPureSeamTests();
  if (process.env.SKIP_DB_TESTS === "1") {
    console.log("⚠️ SKIP_DB_TESTS=1: melewati pengujian integrasi DB.");
    return;
  }
  await runDbIntegrationTests();
  console.log("\n=== SEMUA UJI CHAT MEMBER AI & ESKALASI WA SM LULUS ===");
}

main().catch((err) => {
  console.error("❌ Test gagal:", err);
  process.exit(1);
});
