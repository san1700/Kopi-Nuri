import assert from "node:assert/strict";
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

  // 1b. Prompt builder mencakup konteks Brand, Outlet, aturan poin, dan katalog reward
  const prompt = buildMemberChatSystemPrompt({
    brandName: "Kopi Nuri Indonesia",
    branchName: "Kopi Nuri Concat",
    branchAddress: "Jl. Kaliurang KM 6",
    memberName: "Budi Santoso",
    balance: 250,
    level: "Silver",
    settings: {
      earn_rupiah_unit: "10000",
      earn_points_per_unit: "5",
      signup_bonus: "10",
      redeem_min_points: "100",
      level_silver_min: "0",
      level_gold_min: "500",
      level_platinum_min: "1500",
    },
    rewards: [
      {
        name: "Es Kopi Susu Nuri",
        pointsCost: 100,
        kind: "SINGLE",
        category: "DRINK",
        description: "Kopi susu gula aren",
      },
    ],
  });
  assert.ok(prompt.includes("Kopi Nuri Indonesia"), "Prompt harus menyebut Brand");
  assert.ok(prompt.includes("Kopi Nuri Concat"), "Prompt harus menyebut Outlet");
  assert.ok(prompt.includes("Rp 10.000") || prompt.includes("10000"), "Prompt harus memuat aturan poin");
  assert.ok(prompt.includes("Es Kopi Susu Nuri"), "Prompt harus memuat katalog reward");
  assert.ok(prompt.includes("needsEscalation"), "Prompt harus menjelaskan kontrak JSON eskalasi");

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
      await prisma.member.delete({
        where: { id: existingMember.id },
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

    // 2b. Stub Gemini AI menjawab tanpa eskalasi -> status sesi tetap OPEN, tidak kirim WA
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
