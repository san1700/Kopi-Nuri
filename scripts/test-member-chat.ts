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
  GEMINI_TEMPORARY_ERROR_REPLY,
  getMemberChatState,
  normalizeSmPhoneInput,
  parseGeminiChatResponse,
  sendMemberChatMessage,
  startNewMemberChatSession,
  updateOutletSmPhone,
  type MemberChatAiResponder,
  type MemberChatContext,
} from "../src/lib/member-chat";
import {
  chatTextLength,
  clipChatLines,
  parseFormattedChatLines,
} from "../src/lib/member-chat-format";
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
  const sampleContext: MemberChatContext = {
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
  };
  const prompt = buildMemberChatSystemPrompt(sampleContext);
  assert.ok(prompt.includes("Kopi Nuri Indonesia"), "Prompt harus menyebut Brand");
  assert.ok(prompt.includes("Kopi Nuri Concat"), "Prompt harus menyebut Outlet");
  assert.ok(prompt.includes("Kopi Nuri Gejayan"), "Prompt harus memuat daftar Outlet aktif Brand");
  assert.ok(prompt.includes("Rp 15.000") || prompt.includes("15000"), "Prompt harus memuat earn_rupiah_unit dinamis");
  assert.ok(prompt.includes("7 poin"), "Prompt harus memuat earn_points_per_unit dinamis");
  assert.ok(
    !prompt.toLowerCase().includes("floor("),
    "Prompt sistem AI tidak boleh menuliskan istilah teknis floor("
  );
  assert.ok(
    /kelipatan penuh.*pembulatan ke bawah/i.test(prompt),
    "Prompt sistem AI harus menjelaskan aturan pembulatan poin dengan bahasa natural"
  );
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

  const parsedMarkdown = parseGeminiChatResponse(
    JSON.stringify({
      reply:
        "Halo Kak SAN_ MHMD17!\n\n### Cara Pakai\n1. **Cara Mengumpulkan Poin:** Tunjukkan **QR Kartu Member** di tab `Beranda`.\n  - **Voucher Mandiri:** Cek di tab *Reward*.",
      needsEscalation: false,
      escalationReason: null,
    })
  );
  assert.ok(
    parsedMarkdown.reply.includes("Halo Kak SAN_ MHMD17!"),
    "Underscore pada nama Member tidak boleh rusak"
  );
  assert.ok(
    !parsedMarkdown.reply.includes("**") &&
      !parsedMarkdown.reply.includes("###") &&
      !parsedMarkdown.reply.includes("`") &&
      !parsedMarkdown.reply.includes("*Reward*"),
    "Simbol Markdown mentah harus dibersihkan dari balasan AI"
  );
  assert.ok(
    parsedMarkdown.reply.includes("• Voucher Mandiri: Cek di tab Reward."),
    "Bullet markdown '-' harus dirapikan menjadi '•'"
  );
  assert.ok(
    /tanpa simbol Markdown/i.test(prompt),
    "Prompt harus mengarahkan AI agar menulis teks rapi tanpa simbol Markdown"
  );

  // Formatter UI untuk pesan AI (termasuk riwayat lama dengan **bold** dan - bullet)
  const uiLines = parseFormattedChatLines(
    "Halo Kak SAN_ MHMD17!\n\n1. **Cara Mengumpulkan Poin:** Tunjukkan **QR Kartu Member**.\n  - **Voucher Mandiri:** Pilih di tab `Reward`."
  );
  const numberedLine = uiLines.find((l) => l.kind === "numbered");
  assert.ok(numberedLine && numberedLine.kind === "numbered");
  assert.equal(numberedLine.marker, "1.");
  assert.ok(
    numberedLine.segments.some((s) => s.bold && s.text === "Cara Mengumpulkan Poin:") &&
      numberedLine.segments.some((s) => s.bold && s.text === "QR Kartu Member"),
    "Formatter UI harus mengubah **...** menjadi segmen tebal tanpa tanda bintang"
  );
  // Efek mengetik: tiap langkah menampilkan tepat N huruf, langkah terakhir sama dengan aslinya
  const uiTotal = chatTextLength(uiLines);
  for (let n = 1; n <= uiTotal; n++) {
    assert.equal(chatTextLength(clipChatLines(uiLines, n)), n);
  }
  assert.deepEqual(clipChatLines(uiLines, uiTotal), uiLines);
  const bulletLine = uiLines.find((l) => l.kind === "bullet");
  assert.ok(bulletLine && bulletLine.kind === "bullet");
  assert.ok(
    bulletLine.segments.some((s) => s.bold && s.text === "Voucher Mandiri:") &&
      bulletLine.segments.some((s) => !s.bold && s.text.includes("Reward")),
    "Formatter UI harus merapikan bullet '- ' dan menghapus backtick"
  );
  const introLine = uiLines[0];
  assert.ok(
    introLine.kind === "paragraph" && introLine.segments[0]?.text === "Halo Kak SAN_ MHMD17!",
    "Formatter UI tidak boleh merusak underscore pada nama Member"
  );

  const parsedEmpty = parseGeminiChatResponse("   ");
  assert.equal(
    parsedEmpty.needsEscalation,
    false,
    "Respons kosong tidak boleh memicu eskalasi otomatis"
  );
  assert.equal(parsedEmpty.escalationReason, null);
  assert.ok(
    parsedEmpty.reply.includes("Hubungi SM Outlet"),
    "Pesan gangguan sementara harus menyarankan tombol Hubungi SM Outlet"
  );

  for (const malformedJson of ["{}", '{"needsEscalation": false}', "[]", '{"reply": ""}']) {
    const parsedMalformed = parseGeminiChatResponse(malformedJson);
    assert.equal(
      parsedMalformed.needsEscalation,
      false,
      `JSON tanpa string reply (${malformedJson}) tidak boleh memicu eskalasi`
    );
    assert.equal(parsedMalformed.escalationReason, null);
    assert.ok(
      parsedMalformed.reply.includes("gangguan sementara") &&
        parsedMalformed.reply.includes("Hubungi SM Outlet"),
      `JSON tanpa string reply (${malformedJson}) harus mengembalikan pesan gangguan sementara`
    );
    assert.ok(
      !parsedMalformed.reply.includes(malformedJson),
      `JSON mentah (${malformedJson}) tidak boleh bocor ke Member`
    );
  }

  // 1c-2. Isolasi gangguan teknis Gemini API (HTTP error, network error, timeout, respons kosong)
  const prevKeyForErrorTest = process.env.GEMINI_API_KEY;
  const originalFetch = globalThis.fetch;
  process.env.GEMINI_API_KEY = "test-gemini-key";
  try {
    // HTTP error (e.g. 500 / 429)
    globalThis.fetch = (async () =>
      new Response("Internal Error", { status: 500 })) as typeof fetch;
    const httpErrRes = await callGeminiChatResponder({
      systemPrompt: prompt,
      history: [],
      userMessage: "Bagaimana cara dapat poin?",
    });
    assert.equal(httpErrRes.needsEscalation, false, "HTTP error tidak boleh eskalasi otomatis");
    assert.equal(httpErrRes.escalationReason, null);
    assert.ok(
      httpErrRes.reply.includes("Hubungi SM Outlet"),
      "HTTP error harus menyarankan coba ulang atau Hubungi SM Outlet"
    );

    // Network error
    globalThis.fetch = (async () => {
      throw new Error("ECONNRESET");
    }) as typeof fetch;
    const netErrRes = await callGeminiChatResponder({
      systemPrompt: prompt,
      history: [],
      userMessage: "Bagaimana cara dapat poin?",
    });
    assert.equal(netErrRes.needsEscalation, false, "Network error tidak boleh eskalasi otomatis");
    assert.equal(netErrRes.escalationReason, null);

    // Timeout
    globalThis.fetch = (async () => {
      const timeoutErr = new Error("The operation timed out");
      timeoutErr.name = "TimeoutError";
      throw timeoutErr;
    }) as typeof fetch;
    const timeoutRes = await callGeminiChatResponder({
      systemPrompt: prompt,
      history: [],
      userMessage: "Bagaimana cara dapat poin?",
    });
    assert.equal(timeoutRes.needsEscalation, false, "Timeout tidak boleh eskalasi otomatis");
    assert.equal(timeoutRes.escalationReason, null);

    // Empty candidate response
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "  " }] } }] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })) as typeof fetch;
    const emptyBodyRes = await callGeminiChatResponder({
      systemPrompt: prompt,
      history: [],
      userMessage: "Bagaimana cara dapat poin?",
    });
    assert.equal(emptyBodyRes.needsEscalation, false, "Respons kosong tidak boleh eskalasi otomatis");
    assert.equal(emptyBodyRes.escalationReason, null);

    // Payload & response handling kompatibel dengan Gemini 3.5 Flash-Lite
    let capturedUrl = "";
    let capturedHeaders: Record<string, string> = {};
    let capturedBody: Record<string, unknown> = {};
    globalThis.fetch = (async (input, init) => {
      capturedUrl = String(input);
      capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
      capturedBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  { thought: true, text: "Berpikir tentang aturan poin..." },
                  {
                    text: JSON.stringify({
                      reply: "Tunjukkan QR Member saat transaksi ya Kak!",
                      needsEscalation: false,
                      escalationReason: null,
                    }),
                  },
                ],
              },
            },
          ],
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }
      );
    }) as typeof fetch;

    const prevModelEnv = process.env.GEMINI_MODEL;
    delete process.env.GEMINI_MODEL;
    try {
      const okGeminiRes = await callGeminiChatResponder({
        systemPrompt: prompt,
        history: [],
        userMessage: "Cara kumpul poin?",
      });
      assert.ok(
        capturedUrl.includes("/models/gemini-3.5-flash-lite:generateContent"),
        "Model default harus menggunakan gemini-3.5-flash-lite yang masih aktif"
      );
      assert.ok(
        !capturedUrl.includes("key="),
        "API key sebaiknya dikirim lewat header x-goog-api-key, bukan query string URL"
      );
      assert.equal(capturedHeaders["x-goog-api-key"], "test-gemini-key");
      const genConfig = (capturedBody.generationConfig ?? {}) as Record<string, unknown>;
      assert.equal(
        "temperature" in genConfig,
        false,
        "generationConfig tidak boleh mengirim temperature yang ditolak model Gemini 3.5+"
      );
      assert.equal(genConfig.responseMimeType, "application/json");
      assert.equal(okGeminiRes.reply, "Tunjukkan QR Member saat transaksi ya Kak!");
      assert.equal(okGeminiRes.needsEscalation, false);
    } finally {
      if (prevModelEnv === undefined) {
        delete process.env.GEMINI_MODEL;
      } else {
        process.env.GEMINI_MODEL = prevModelEnv;
      }
    }
  } finally {
    globalThis.fetch = originalFetch;
    if (prevKeyForErrorTest === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = prevKeyForErrorTest;
    }
  }

  // 1d. Fallback FAQ lokal berbasis konteks dinamis ketika GEMINI_API_KEY kosong
  const prevKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const askLocalFaq = (userMessage: string) =>
      callGeminiChatResponder({
        systemPrompt: prompt,
        history: [],
        userMessage,
        context: sampleContext,
      });

    // Poin & pembulatan & saldo dinamis
    const pointsFaq = await askLocalFaq("Bagaimana cara mendapatkan poin dan berapa saldo poin saya?");
    assert.equal(pointsFaq.needsEscalation, false, "FAQ poin tidak boleh auto-eskalasi");
    assert.equal(pointsFaq.escalationReason, null);
    assert.ok(
      pointsFaq.reply.includes("15.000") && pointsFaq.reply.includes("7 poin"),
      "FAQ poin harus memakai angka dinamis dari Setting"
    );
    assert.ok(pointsFaq.reply.includes("250 poin"), "FAQ poin harus menampilkan Saldo Poin saat ini");
    assert.ok(
      !pointsFaq.reply.toLowerCase().includes("floor("),
      "Respons FAQ poin tidak boleh menuliskan istilah teknis floor("
    );
    assert.ok(
      /kelipatan penuh.*pembulatan ke bawah/i.test(pointsFaq.reply),
      "Respons FAQ poin harus menjelaskan aturan pembulatan poin dengan bahasa natural"
    );

    // Kebingungan pembulatan (bukan insiden) - termasuk kalimat natural dengan nominal di bawah earn_rupiah_unit
    const roundingFaq = await askLocalFaq("Kenapa belanja Rp 8.000 di bawah kelipatan tidak dapat poin?");
    assert.equal(roundingFaq.needsEscalation, false, "Kebingungan pembulatan tidak boleh auto-eskalasi");
    assert.ok(roundingFaq.reply.includes("15.000"), "FAQ pembulatan harus menyebut kelipatan dinamis");
    assert.ok(
      !roundingFaq.reply.toLowerCase().includes("floor("),
      "Respons FAQ pembulatan tidak boleh menuliskan istilah teknis floor("
    );

    for (const naturalRoundingMsg of [
      "Kenapa belanja 5.000 poin saya tidak masuk?",
      "Belanja Rp 8.000 kok poinnya 0?",
      "belanja 8rb nggak dapat poin",
      "Kemarin belanja Rp 12.000 tapi poin belum masuk.",
    ]) {
      const naturalRes = await askLocalFaq(naturalRoundingMsg);
      assert.equal(
        naturalRes.needsEscalation,
        false,
        `Belanja di bawah earn_rupiah_unit ("${naturalRoundingMsg}") tidak boleh eskalasi`
      );
      assert.ok(
        naturalRes.reply.includes("15.000"),
        `Harus menjelaskan aturan kelipatan dinamis 15.000 untuk "${naturalRoundingMsg}"`
      );
    }

    // Nominal >= earn_rupiah_unit (dinamis: 12.000 >= 10.000) dengan keluhan tetap eskalasi
    const dynamicQualifyingEsc = await callGeminiChatResponder({
      systemPrompt: prompt,
      history: [],
      userMessage: "Kemarin belanja Rp 12.000 sudah scan QR tapi poin belum masuk.",
      context: {
        ...sampleContext,
        settings: { ...sampleContext.settings, earn_rupiah_unit: "10000" },
      },
    });
    assert.equal(
      dynamicQualifyingEsc.needsEscalation,
      true,
      "Nominal memenuhi earn_rupiah_unit dinamis yang poinnya belum masuk harus eskalasi"
    );

    // Bonus daftar dinamis
    const bonusFaq = await askLocalFaq("Berapa bonus daftar member baru?");
    assert.equal(bonusFaq.needsEscalation, false, "FAQ bonus daftar tidak boleh auto-eskalasi");
    assert.ok(bonusFaq.reply.includes("25 poin"), "FAQ bonus daftar harus memakai signup_bonus dinamis");

    // Level Member (Perolehan Poin vs Saldo Poin & tidak turun)
    const levelFaq = await askLocalFaq("Apa bedanya Perolehan Poin dan Saldo Poin untuk Level Member?");
    assert.equal(levelFaq.needsEscalation, false, "FAQ Level Member tidak boleh auto-eskalasi");
    assert.ok(
      levelFaq.reply.includes("Silver") &&
        levelFaq.reply.includes("600") &&
        levelFaq.reply.includes("1.800"),
      "FAQ Level Member harus memakai ambang dinamis dan level Member"
    );
    assert.ok(
      levelFaq.reply.includes("Perolehan Poin") && /tidak.*turun/i.test(levelFaq.reply),
      "FAQ Level Member harus menjelaskan Perolehan Poin dan level tidak turun"
    );

    // QR Member statis
    const qrFaq = await askLocalFaq("Bagaimana cara pakai QR Kartu Member saat bayar?");
    assert.equal(qrFaq.needsEscalation, false, "FAQ QR Member tidak boleh auto-eskalasi");
    assert.ok(
      qrFaq.reply.includes("Beranda") && /statis/i.test(qrFaq.reply) && /kasir/i.test(qrFaq.reply),
      "FAQ QR Member harus menjelaskan QR statis di tab Beranda"
    );

    // Voucher mandiri vs Penukaran kasir
    const voucherFaq = await askLocalFaq("Bagaimana cara buat dan batalkan Voucher mandiri?");
    assert.equal(voucherFaq.needsEscalation, false, "FAQ Voucher tidak boleh auto-eskalasi");
    assert.ok(
      voucherFaq.reply.includes("UNUSED") &&
        voucherFaq.reply.includes("Voucher") &&
        voucherFaq.reply.includes("Penukaran"),
      "FAQ Voucher harus menjelaskan alur Voucher UNUSED, pembatalan, dan beda Penukaran kasir"
    );

    // Kebingungan saldo berkurang setelah buat Voucher
    const lockedFaq = await askLocalFaq("Kenapa saldo poin saya berkurang setelah buat voucher?");
    assert.equal(lockedFaq.needsEscalation, false, "Kebingungan poin terkunci Voucher tidak boleh auto-eskalasi");
    assert.ok(lockedFaq.reply.includes("Voucher"), "Harus menjelaskan mekanisme Voucher");

    // Paket 1.000 Poin & item khusus opsi paket
    const bundleFaq = await askLocalFaq("Bagaimana cara menukar Paket 1.000 Poin?");
    assert.equal(bundleFaq.needsEscalation, false, "FAQ Paket tidak boleh auto-eskalasi");
    assert.ok(
      bundleFaq.reply.includes("Paket 1.000 Poin") &&
        bundleFaq.reply.includes("3 komponen") &&
        bundleFaq.reply.includes("Kentang Goreng Paket"),
      "FAQ Paket harus menjelaskan Paket 3 komponen dan contoh item khusus opsi paket dari konteks"
    );

    // Daftar Reward & stok merchandise Outlet
    const rewardFaq = await askLocalFaq("Apa saja daftar Reward yang tersedia dan stok Tumbler?");
    assert.equal(rewardFaq.needsEscalation, false, "FAQ daftar Reward tidak boleh auto-eskalasi");
    assert.ok(
      rewardFaq.reply.includes("Es Kopi Susu Nuri") &&
        rewardFaq.reply.includes("120 poin") &&
        rewardFaq.reply.includes("Tumbler Kopi Nuri") &&
        rewardFaq.reply.includes("Tersedia") &&
        rewardFaq.reply.includes("Kaos Kopi Nuri") &&
        rewardFaq.reply.includes("Habis"),
      "FAQ daftar Reward harus memuat item aktif dan status stok merch Outlet"
    );

    // Pertanyaan biaya poin reward ("harga poin", "harga reward", "harga tukar") masuk cabang Reward
    for (const rewardPriceMsg of [
      "Berapa harga poin Tumbler?",
      "harga reward",
      "harga tukar",
    ]) {
      const rewardPriceFaq = await askLocalFaq(rewardPriceMsg);
      assert.equal(
        rewardPriceFaq.needsEscalation,
        false,
        `Pertanyaan "${rewardPriceMsg}" tidak boleh eskalasi`
      );
      assert.ok(
        rewardPriceFaq.reply.includes("Tumbler Kopi Nuri") &&
          rewardPriceFaq.reply.includes("800 poin"),
        `Pertanyaan "${rewardPriceMsg}" harus masuk ke cabang katalog Reward`
      );
    }

    // Detail pribadi transaksi/mutasi & Voucher aktif -> jelaskan batas privasi & arahkan ke tab terkait
    for (const txHistoryMsg of [
      "Apa transaksi terakhir saya?",
      "riwayat transaksi",
      "mutasi poin saya",
    ]) {
      const txHistoryFaq = await askLocalFaq(txHistoryMsg);
      assert.equal(
        txHistoryFaq.needsEscalation,
        false,
        `Pertanyaan riwayat pribadi "${txHistoryMsg}" tidak boleh eskalasi`
      );
      assert.ok(
        txHistoryFaq.reply.includes("Riwayat") &&
          /(tidak ditampilkan|tidak tersedia di chat|privasi)/i.test(txHistoryFaq.reply),
        `Pertanyaan "${txHistoryMsg}" harus menjelaskan detail pribadi tidak ditampilkan di chat dan mengarahkan ke tab Riwayat`
      );
    }

    for (const personalVoucherMsg of [
      "Voucher aktif saya apa saja?",
      "daftar kode voucher saya",
    ]) {
      const personalVoucherFaq = await askLocalFaq(personalVoucherMsg);
      assert.equal(
        personalVoucherFaq.needsEscalation,
        false,
        `Pertanyaan voucher pribadi "${personalVoucherMsg}" tidak boleh eskalasi`
      );
      assert.ok(
        personalVoucherFaq.reply.includes("Voucher") &&
          personalVoucherFaq.reply.includes("Riwayat") &&
          personalVoucherFaq.reply.includes("UNUSED") &&
          /(tidak ditampilkan|tidak tersedia di chat|privasi)/i.test(personalVoucherFaq.reply),
        `Pertanyaan "${personalVoucherMsg}" harus menjelaskan detail voucher pribadi tidak ditampilkan di chat dan mengarahkan ke tab Voucher & Riwayat`
      );
    }

    // Daftar Outlet aktif & isolasi Brand
    const outletFaq = await askLocalFaq("Outlet mana saja yang aktif untuk Kopi Nuri?");
    assert.equal(outletFaq.needsEscalation, false, "FAQ daftar Outlet tidak boleh auto-eskalasi");
    assert.ok(
      outletFaq.reply.includes("Kopi Nuri Concat") &&
        outletFaq.reply.includes("Kopi Nuri Gejayan") &&
        outletFaq.reply.includes("Kopi Nuri Indonesia"),
      "FAQ Outlet harus memuat daftar Outlet aktif Brand dan info isolasi Brand"
    );

    // Profil / Google / WhatsApp
    const profileFaq = await askLocalFaq("Bagaimana cara ganti nomor WhatsApp di Profil atau berhenti pesan WA?");
    assert.equal(profileFaq.needsEscalation, false, "FAQ Profil/Google/WA tidak boleh auto-eskalasi");
    assert.ok(
      profileFaq.reply.includes("Profil") &&
        profileFaq.reply.includes("Google") &&
        profileFaq.reply.includes("STOP") &&
        profileFaq.reply.includes("5 hari") &&
        profileFaq.reply.includes("10 hari"),
      "FAQ Profil/WA harus menjelaskan edit di tab Profil, email Google terkunci, STOP, dan jeda dinamis"
    );

    // Pertanyaan di luar data sistem / tidak dikenali -> sopan tanpa mengunci sesi
    const unknownFaq = await askLocalFaq("Berapa harga es kopi susu dan jam berapa outlet buka?");
    assert.equal(unknownFaq.needsEscalation, false, "Pertanyaan di luar data sistem tidak boleh auto-eskalasi");
    assert.equal(unknownFaq.escalationReason, null);
    assert.ok(
      unknownFaq.reply.includes("Hubungi SM Outlet"),
      "Pertanyaan di luar data sistem harus menyarankan tombol manual Hubungi SM Outlet"
    );

    const rupiahMenuPriceFaq = await askLocalFaq("Berapa harga kopi susu dalam rupiah?");
    assert.equal(rupiahMenuPriceFaq.needsEscalation, false);
    assert.ok(
      rupiahMenuPriceFaq.reply.includes("Hubungi SM Outlet") &&
        !rupiahMenuPriceFaq.reply.includes("Daftar Reward aktif"),
      "Pertanyaan harga menu kafe dalam rupiah harus tetap dianggap di luar data sistem"
    );

    const unrecognizedFaq = await askLocalFaq("Kapan ada acara live music minggu depan?");
    assert.equal(unrecognizedFaq.needsEscalation, false, "Pertanyaan umum tidak dikenali tidak boleh mengunci sesi");
    assert.ok(unrecognizedFaq.reply.includes("Hubungi SM Outlet"));

    const buttonQuestionFaq = await askLocalFaq("Apa fungsi tombol Hubungi SM Outlet?");
    assert.equal(buttonQuestionFaq.needsEscalation, false, "Bertanya fungsi tombol tidak boleh auto-eskalasi");

    // Keluhan operasional nyata -> tetap eskalasi
    const missingPointsEsc = await askLocalFaq(
      "Kemarin saya belanja Rp 50.000 dan sudah scan QR tetapi poin belum masuk."
    );
    assert.equal(missingPointsEsc.needsEscalation, true, "Poin belum masuk setelah scan QR harus eskalasi");
    assert.ok(missingPointsEsc.escalationReason);

    const voucherFailEsc = await askLocalFaq("Voucher saya gagal ditukar dan ditolak di kasir.");
    assert.equal(voucherFailEsc.needsEscalation, true, "Kendala voucher di kasir harus eskalasi");

    const hygieneEsc = await askLocalFaq("Meja di area luar kotor sekali.");
    assert.equal(hygieneEsc.needsEscalation, true, "Keluhan kebersihan outlet harus eskalasi");

    // Permintaan eksplisit menghubungi Store Manager -> tetap eskalasi
    const explicitSm1 = await askLocalFaq("Tolong hubungkan saya dengan Store Manager outlet sekarang.");
    assert.equal(explicitSm1.needsEscalation, true, "Permintaan eksplisit ke SM harus eskalasi");
    assert.ok(explicitSm1.escalationReason);

    const explicitSm2 = await askLocalFaq("Saya minta dihubungi SM ya.");
    assert.equal(explicitSm2.needsEscalation, true, "Permintaan dihubungi SM harus eskalasi");

    // Kompatibilitas pemanggilan tanpa context
    const noCtxRes = await callGeminiChatResponder({
      systemPrompt: prompt,
      history: [],
      userMessage: "Berapa bonus daftar member baru?",
    });
    assert.equal(noCtxRes.needsEscalation, false);

    const fallbackRes = await callGeminiChatResponder({
      systemPrompt: prompt,
      history: [],
      userMessage: "Kopi saya tertukar tadi pagi",
      context: sampleContext,
    });
    assert.equal(
      fallbackRes.needsEscalation,
      true,
      "Keluhan operasional nyata saat GEMINI_API_KEY kosong harus tetap menandai needsEscalation=true"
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

  // 1e. Format pesan WA eskalasi ke SM berisi nama member, ringkasan, dan link wa.me/?text=
  const extractWaUrl = (body: string, phone: string): URL => {
    const match = body.match(new RegExp(`https://wa\\.me/${phone}(?:\\?[^\\s]+)?`));
    assert.ok(match, `Pesan WA ke SM harus memuat tautan https://wa.me/${phone}`);
    return new URL(match[0]);
  };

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
    waBody.includes("Minuman saya tadi kurang manis"),
    "Pesan WA ke SM harus memuat ringkasan percakapan"
  );
  const waSingleUrl = extractWaUrl(waBody, "6281234567890");
  const waSingleRawText = waSingleUrl.searchParams.get("text");
  assert.equal(
    waSingleRawText,
    'Halo Kak Budi Santoso, saya Store Manager Kopi Nuri Concat (Kopi Nuri Indonesia). Menindaklanjuti pesan Kakak di Portal Member mengenai: "Minuman saya tadi kurang manis dan belum dapat poin". Ada yang bisa kami bantu lebih lanjut, Kak?',
    "Tautan wa.me/ harus menyertakan ?text= berisi draf pesan pembuka dengan topik pesan Member"
  );
  assert.ok(
    waBody.includes(`https://wa.me/6281234567890?text=${encodeURIComponent(waSingleRawText!)}`),
    "Parameter ?text= pada tautan wa.me/ harus di-encode dengan encodeURIComponent"
  );

  // Maksimal 2 pesan Member terakhir digabung bila muat, whitespace dirapikan, dan tanda kutip ganda disanitasi
  const waTwoMsgBody = buildSmEscalationMessage({
    brandName: "Kopi Nuri Indonesia",
    branchName: "Kopi Nuri Concat",
    memberName: "Siti Aminah",
    memberCode: "MBR-TEST02",
    memberPhone: "081298765432",
    reason: "Kendala pesanan",
    messages: [
      { sender: "MEMBER", content: "Halo min" },
      { sender: "AI", content: "Halo Kak" },
      { sender: "MEMBER", content: 'Pesanan "Es Kopi"\n  belum datang' },
      { sender: "AI", content: "Baik Kak" },
      { sender: "MEMBER", content: "Sudah 30 menit menunggu" },
    ],
  });
  const waTwoMsgText = extractWaUrl(waTwoMsgBody, "6281298765432").searchParams.get("text") ?? "";
  assert.ok(
    waTwoMsgText.startsWith(
      "Halo Kak Siti Aminah, saya Store Manager Kopi Nuri Concat (Kopi Nuri Indonesia). Menindaklanjuti pesan Kakak di Portal Member mengenai: \""
    ),
    "Draf 2 pesan harus mengikuti format pembuka resmi"
  );
  assert.ok(
    !waTwoMsgText.includes("Halo min") &&
      waTwoMsgText.includes("Pesanan 'Es Kopi' belum datang") &&
      waTwoMsgText.includes("Sudah 30 menit menunggu"),
    "Draf harus mengambil maksimal 2 pesan Member terakhir, merapikan whitespace, dan mengamankan tanda kutip ganda"
  );
  assert.equal(
    (waTwoMsgText.match(/"/g) ?? []).length,
    2,
    "Tanda kutip ganda pada draf hanya boleh membungkus topik agar tidak terlihat rusak"
  );

  // Bila gabungan 2 pesan terlalu panjang, pakai pesan terakhir saja; dan bila pesan terakhir > 200 karakter, potong rapi dengan ...
  const shortPrevMsg =
    "Saya mau tanya promo kopi hari ini dan apakah berlaku untuk semua varian minuman di outlet?";
  const mediumLastMsg =
    "Selain itu kemarin saya pesan paket hemat di kasir jam 4 sore tapi poin belanja belum masuk ke saldo saya.";
  const waFallbackLastBody = buildSmEscalationMessage({
    brandName: "Kopi Nuri Indonesia",
    branchName: "Kopi Nuri Concat",
    memberName: "Andi",
    memberCode: "MBR-TEST03",
    memberPhone: "081311223344",
    reason: "Poin belum masuk",
    messages: [
      { sender: "MEMBER", content: shortPrevMsg },
      { sender: "MEMBER", content: mediumLastMsg },
    ],
  });
  const waFallbackLastText =
    extractWaUrl(waFallbackLastBody, "6281311223344").searchParams.get("text") ?? "";
  assert.ok(
    !waFallbackLastText.includes(shortPrevMsg) && waFallbackLastText.includes(mediumLastMsg),
    "Bila gabungan 2 pesan melebihi batas aman, gunakan pesan Member terakhir saja tanpa terpotong"
  );

  const veryLongLastMsg =
    "Tadi siang sekitar jam satu saya datang ke outlet bersama teman-teman lalu memesan tiga es kopi susu dan dua croissant namun setelah membayar di kasir dan memindai QR Member saldo poin saya tidak bertambah sama sekali padahal total transaksi sudah lebih dari seratus ribu rupiah";
  const waClippedBody = buildSmEscalationMessage({
    brandName: "Kopi Nuri Indonesia",
    branchName: "Kopi Nuri Concat",
    memberName: "Rina",
    memberCode: "MBR-TEST04",
    memberPhone: "081355667788",
    reason: "Keluhan poin",
    messages: [{ sender: "MEMBER", content: veryLongLastMsg }],
  });
  const waClippedText =
    extractWaUrl(waClippedBody, "6281355667788").searchParams.get("text") ?? "";
  const topicMatch = waClippedText.match(/mengenai: "([^"]+)"\./);
  assert.ok(topicMatch, "Draf pesan panjang harus tetap membungkus topik dalam tanda kutip");
  const clippedTopic = topicMatch[1];
  assert.ok(
    clippedTopic.endsWith("...") &&
      clippedTopic.length <= 200 &&
      clippedTopic.length >= 160,
    `Topik pesan panjang harus dipotong rapi di kisaran 180-200 karakter dengan ellipsis (actual: ${clippedTopic.length})`
  );

  // Sesi tanpa pesan Member (mis. langsung menekan tombol Hubungi SM Outlet) -> pakai draf pembuka umum
  const waEmptyMemberBody = buildSmEscalationMessage({
    brandName: "Kopi Nuri Indonesia",
    branchName: "Kopi Nuri Concat",
    memberName: "Dewi Lestari",
    memberCode: "MBR-TEST05",
    memberPhone: "081400112233",
    reason: "Member menekan tombol Hubungi SM Outlet",
    messages: [],
  });
  const waEmptyMemberText =
    extractWaUrl(waEmptyMemberBody, "6281400112233").searchParams.get("text") ?? "";
  assert.equal(
    waEmptyMemberText,
    "Halo Kak Dewi Lestari, saya Store Manager Kopi Nuri Concat (Kopi Nuri Indonesia). Menindaklanjuti permintaan Kakak melalui menu Chat di Portal Member. Ada yang bisa kami bantu, Kak?",
    "Tanpa pesan Member, draf harus memakai kalimat pembuka umum yang sopan"
  );
  assert.ok(
    !waEmptyMemberText.includes("tombol"),
    "Draf pembuka umum tidak boleh menyebut alasan internal tombol"
  );

  // Penyaringan Ringkasan percakapan: buang SYSTEM dan pesan gangguan sementara AI sebelum mengambil 6 baris terakhir
  const waFilteredSummaryBody = buildSmEscalationMessage({
    brandName: "Kopi Nuri Indonesia",
    branchName: "Kopi Nuri Concat",
    memberName: "Bagus",
    memberCode: "MBR-TEST06",
    memberPhone: "081512345678",
    reason: "Eskalasi manual setelah AI error",
    messages: [
      { sender: "MEMBER", content: "Pesan lama 0" },
      { sender: "MEMBER", content: "Pesan valid 1" },
      { sender: "AI", content: GEMINI_TEMPORARY_ERROR_REPLY },
      { sender: "AI", content: "Balasan valid 2" },
      { sender: "SYSTEM", content: "Info sistem internal" },
      { sender: "MEMBER", content: "Pesan valid 3" },
      { sender: "AI", content: "Balasan valid 4" },
      { sender: "MEMBER", content: "Pesan valid 5" },
      { sender: "AI", content: GEMINI_TEMPORARY_ERROR_REPLY },
      { sender: "AI", content: "Balasan valid 6" },
    ],
  });
  const summarySection = waFilteredSummaryBody.split("Ringkasan percakapan:\n")[1]?.split("\n\nSilakan hubungi")[0] ?? "";
  assert.ok(
    !summarySection.includes("gangguan sementara") &&
      !summarySection.includes("Info sistem internal") &&
      !summarySection.includes("Pesan lama 0"),
    "Ringkasan percakapan harus menyaring pesan SYSTEM dan pesan gangguan sementara AI sebelum mengambil 6 baris terakhir"
  );
  for (const expectedLine of [
    "Pesan valid 1",
    "Balasan valid 2",
    "Pesan valid 3",
    "Balasan valid 4",
    "Pesan valid 5",
    "Balasan valid 6",
  ]) {
    assert.ok(
      summarySection.includes(expectedLine),
      `Ringkasan percakapan harus tetap memuat 6 pesan relevan terakhir (${expectedLine})`
    );
  }

  const waOnlyErrorBody = buildSmEscalationMessage({
    brandName: "Kopi Nuri Indonesia",
    branchName: "Kopi Nuri Concat",
    memberName: "Bagus",
    memberCode: "MBR-TEST06",
    memberPhone: "081512345678",
    reason: "Eskalasi manual",
    messages: [
      { sender: "SYSTEM", content: "Pesan sistem" },
      { sender: "AI", content: GEMINI_TEMPORARY_ERROR_REPLY },
    ],
  });
  assert.ok(
    waOnlyErrorBody.includes("• Member meminta tindak lanjut langsung dari Store Manager."),
    "Jika hanya ada pesan SYSTEM dan gangguan sementara AI, ringkasan harus memakai fallback standar"
  );
  assert.ok(
    !waOnlyErrorBody.includes("gangguan sementara"),
    "Pesan gangguan sementara AI tidak boleh muncul di notifikasi SM"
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

    // 2e. Simulasi kegagalan API Gemini lewat sendMemberChatMessage -> sesi tetap OPEN, 0 panggilan WA
    waCalls = [];
    const prevDbGeminiKey = process.env.GEMINI_API_KEY;
    const origDbFetch = globalThis.fetch;
    process.env.GEMINI_API_KEY = "test-db-gemini-key";
    globalThis.fetch = (async () =>
      new Response("Service Unavailable", { status: 503 })) as typeof fetch;
    try {
      await new Promise((r) => setTimeout(r, 2100));
      const resTechErr = await sendMemberChatMessage({
        memberId: member.id,
        message: "Bagaimana cara pakai QR Member?",
        waSender: spyWaSender,
      });
      assert.equal(resTechErr.session.status, "OPEN", "Error teknis Gemini harus menjaga sesi tetap OPEN");
      assert.equal(resTechErr.escalated, false);
      assert.equal(waCalls.length, 0, "Error teknis Gemini tidak boleh mengirim WA ke SM");

      // 2f. GEMINI_API_KEY kosong + pertanyaan dasar -> dijawab FAQ lokal dinamis, sesi tetap OPEN, 0 WA
      delete process.env.GEMINI_API_KEY;
      await new Promise((r) => setTimeout(r, 2100));
      const resLocalFaq = await sendMemberChatMessage({
        memberId: member.id,
        message: "Apa saja daftar Reward yang tersedia?",
        waSender: spyWaSender,
      });
      assert.equal(resLocalFaq.session.status, "OPEN", "FAQ lokal harus menjaga sesi tetap OPEN");
      assert.equal(resLocalFaq.escalated, false);
      assert.equal(waCalls.length, 0, "FAQ lokal tidak boleh mengirim WA ke SM");
      const lastAiMsg = resLocalFaq.session.messages
        .filter((m) => m.sender === "AI")
        .at(-1);
      assert.ok(
        lastAiMsg?.content.includes(`${testRewardPrefix} Tumbler Uji`),
        "FAQ lokal melalui sendMemberChatMessage harus memakai katalog Reward dinamis"
      );

      // 2g. GEMINI_API_KEY kosong + permintaan eksplisit ke SM -> eskalasi WA SM
      await new Promise((r) => setTimeout(r, 2100));
      const resLocalEsc = await sendMemberChatMessage({
        memberId: member.id,
        message: "Tolong hubungkan saya dengan Store Manager outlet.",
        waSender: spyWaSender,
      });
      assert.equal(resLocalEsc.session.status, "ESCALATED");
      assert.equal(resLocalEsc.escalated, true);
      assert.equal(waCalls.length, 1);
    } finally {
      globalThis.fetch = origDbFetch;
      if (prevDbGeminiKey === undefined) {
        delete process.env.GEMINI_API_KEY;
      } else {
        process.env.GEMINI_API_KEY = prevDbGeminiKey;
      }
    }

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
