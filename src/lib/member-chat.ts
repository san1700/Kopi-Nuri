import prisma from "@/lib/prisma";
import { recordAuditLog } from "@/lib/audit";
import { normalizePhone } from "@/lib/phone";
import { getMemberBalance, getMemberLevelInfo } from "@/lib/points";
import { getAllSettings } from "@/lib/settings";
import { sendTemplate, type SendTemplateResult } from "@/lib/whatsapp";
import { ChatMessageSender, ChatSessionStatus, RewardCategory, RewardKind } from "@prisma/client";

export interface AiReplyResult {
  reply: string;
  needsEscalation: boolean;
  escalationReason: string | null;
}

export type MemberChatAiResponder = (input: {
  systemPrompt: string;
  history: Array<{ role: "user" | "model"; text: string }>;
  userMessage: string;
}) => Promise<AiReplyResult>;

export type MemberChatWaSender = typeof sendTemplate;

export interface MemberChatContext {
  brandName: string;
  branchName: string;
  branchAddress?: string | null;
  memberName: string;
  balance: number;
  level: string;
  settings: Record<string, string>;
  rewards: Array<{
    name: string;
    pointsCost: number;
    kind: RewardKind;
    category: RewardCategory | null;
    description: string | null;
  }>;
}

const DEFAULT_FALLBACK_REPLY =
  "Maaf, asisten AI sedang belum bisa menjawab pertanyaan ini secara otomatis. Pesan Anda telah kami teruskan ke Store Manager outlet terkait agar dapat segera dihubungi melalui WhatsApp.";

/**
 * Validasi & normalisasi input nomor WhatsApp SM Outlet (mengembalikan null jika dikosongkan).
 */
export function normalizeSmPhoneInput(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim() ?? "";
  if (!trimmed) return null;

  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 16) {
    throw new Error("Nomor WhatsApp SM tidak valid (minimal 8 digit, maksimal 16 digit)");
  }

  const normalized = normalizePhone(trimmed);
  if (normalized.length < 9 || normalized.length > 16) {
    throw new Error("Nomor WhatsApp SM tidak valid (gunakan format 08xx atau 628xx)");
  }

  return normalized;
}

/**
 * Bangun system prompt resmi Gemini API berbasis konteks Brand, Outlet, Setting, dan Reward.
 */
export function buildMemberChatSystemPrompt(ctx: MemberChatContext): string {
  const rupiahUnit = Number(ctx.settings.earn_rupiah_unit ?? "10000");
  const pointsPerUnit = Number(ctx.settings.earn_points_per_unit ?? "5");
  const signupBonus = Number(ctx.settings.signup_bonus ?? "10");
  const redeemMin = Number(ctx.settings.redeem_min_points ?? "100");
  const silverMin = Number(ctx.settings.level_silver_min ?? "0");
  const goldMin = Number(ctx.settings.level_gold_min ?? "500");
  const platinumMin = Number(ctx.settings.level_platinum_min ?? "1500");

  const rewardLines =
    ctx.rewards.length > 0
      ? ctx.rewards
          .map((r) => {
            const detail = r.description ? ` (${r.description})` : "";
            return `- ${r.name}: ${r.pointsCost} poin [${r.kind}${r.category ? `/${r.category}` : ""}]${detail}`;
          })
          .join("\n")
      : "- Belum ada reward aktif yang terdaftar.";

  return [
    `Kamu adalah asisten layanan pelanggan resmi untuk brand "${ctx.brandName}" pada outlet "${ctx.branchName}"${
      ctx.branchAddress ? ` (${ctx.branchAddress})` : ""
    }.`,
    `Kamu sedang melayani member bernama "${ctx.memberName}" (Level saat ini: ${ctx.level}, saldo saat ini: ${ctx.balance} poin).`,
    "",
    "Aturan poin resmi Brand:",
    `- Perolehan poin: setiap belanja kelipatan penuh Rp ${rupiahUnit.toLocaleString("id-ID")} mendapat ${pointsPerUnit} poin (sisa di bawah kelipatan hangus).`,
    `- Bonus daftar member baru: ${signupBonus} poin.`,
    `- Minimal poin untuk menukar reward: ${redeemMin} poin.`,
    `- Ambang Level Member (berdasarkan akumulasi poin yang pernah diperoleh, tidak turun saat tukar): Silver >= ${silverMin}, Gold >= ${goldMin}, Platinum >= ${platinumMin}.`,
    "",
    "Katalog reward aktif Brand:",
    rewardLines,
    "",
    "Tugas dan aturan menjawab:",
    "1. Jawablah selalu dalam Bahasa Indonesia yang ramah, sopan, hangat, dan ringkas.",
    "2. Hanya gunakan fakta dari konteks di atas. DILARANG mengarang harga menu, promo tidak tertulis, jam buka yang tidak diketahui, atau kebijakan khusus outlet.",
    "3. Untuk saran atau kritik umum, ucapkan terima kasih dengan empati. Jika saran/kritik berupa keluhan serius tentang layanan/produk/pesanan/kebersihan atau butuh tindak lanjut di lokasi, setel needsEscalation = true.",
    "4. Setel needsEscalation = true apabila:",
    "   - Pertanyaan tidak bisa dijawab pasti dari data di atas (mis. cek struk hilang, poin belum masuk, refund, komplain pesanan/kualitas, stok spesifik di luar katalog, kerja sama, lowongan).",
    "   - Member secara eksplisit meminta berbicara dengan Store Manager / SM / staf / manusia.",
    "5. Kembalikan respons HANYA dalam format JSON valid tanpa teks tambahan di luar JSON:",
    '   {"reply": string, "needsEscalation": boolean, "escalationReason": string | null}',
  ].join("\n");
}

/**
 * Parse respons JSON terstruktur dari Gemini API secara aman.
 */
export function parseGeminiChatResponse(rawText: string): AiReplyResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return {
      reply: DEFAULT_FALLBACK_REPLY,
      needsEscalation: true,
      escalationReason: "Respons AI kosong",
    };
  }

  const unfenced = trimmed
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    const parsed = JSON.parse(unfenced) as {
      reply?: unknown;
      needsEscalation?: unknown;
      escalationReason?: unknown;
    };

    if (typeof parsed.reply === "string" && parsed.reply.trim().length > 0) {
      return {
        reply: parsed.reply.trim(),
        needsEscalation: Boolean(parsed.needsEscalation),
        escalationReason:
          typeof parsed.escalationReason === "string" && parsed.escalationReason.trim()
            ? parsed.escalationReason.trim()
            : null,
      };
    }
  } catch {
    // Jika model mengembalikan teks biasa non-JSON, tampilkan langsung tanpa crash
  }

  return {
    reply: unfenced,
    needsEscalation: false,
    escalationReason: null,
  };
}

/**
 * Panggil Gemini REST API dengan fallback aman jika GEMINI_API_KEY kosong atau gagal.
 */
export async function callGeminiChatResponder(input: {
  systemPrompt: string;
  history: Array<{ role: "user" | "model"; text: string }>;
  userMessage: string;
}): Promise<AiReplyResult> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      reply: DEFAULT_FALLBACK_REPLY,
      needsEscalation: true,
      escalationReason: "GEMINI_API_KEY belum dikonfigurasi",
    };
  }

  const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const contents = [
    ...input.history.map((h) => ({
      role: h.role,
      parts: [{ text: h.text }],
    })),
    {
      role: "user" as const,
      parts: [{ text: input.userMessage }],
    },
  ];

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: input.systemPrompt }],
        },
        contents,
        generationConfig: {
          temperature: 0.4,
          responseMimeType: "application/json",
        },
      }),
    });

    if (!response.ok) {
      return {
        reply: DEFAULT_FALLBACK_REPLY,
        needsEscalation: true,
        escalationReason: `Gemini API HTTP ${response.status}`,
      };
    }

    const data = (await response.json().catch(() => null)) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{ text?: string }>;
        };
      }>;
    } | null;

    const text = data?.candidates?.[0]?.content?.parts
      ?.map((p) => p.text ?? "")
      .join("")
      .trim();

    if (!text) {
      return {
        reply: DEFAULT_FALLBACK_REPLY,
        needsEscalation: true,
        escalationReason: "Gemini API tidak mengembalikan teks jawaban",
      };
    }

    return parseGeminiChatResponse(text);
  } catch {
    return {
      reply: DEFAULT_FALLBACK_REPLY,
      needsEscalation: true,
      escalationReason: "Gagal terhubung ke layanan Gemini API",
    };
  }
}

/**
 * Susun isi pesan WhatsApp satu arah ke SM Outlet berisi nama Member, ringkasan chat, dan tautan wa.me/.
 */
export function buildSmEscalationMessage(params: {
  brandName: string;
  branchName: string;
  memberName: string;
  memberCode: string;
  memberPhone: string;
  reason: string;
  messages: Array<{ sender: string; content: string }>;
}): string {
  const normalizedMemberPhone = normalizePhone(params.memberPhone);
  const recentLines = params.messages
    .filter((m) => m.sender !== "SYSTEM")
    .slice(-6)
    .map((m) => {
      const label = m.sender === "MEMBER" ? "Member" : "AI";
      const compact = m.content.replace(/\s+/g, " ").trim();
      const clipped = compact.length > 220 ? `${compact.slice(0, 217)}...` : compact;
      return `• ${label}: ${clipped}`;
    });

  const summaryBlock =
    recentLines.length > 0
      ? recentLines.join("\n")
      : "• Member meminta tindak lanjut langsung dari Store Manager.";

  return [
    `Halo Store Manager *${params.branchName}* (${params.brandName}),`,
    "",
    "Ada masukan/pertanyaan Member dari Portal Member yang membutuhkan tindak lanjut:",
    `• Nama Member: *${params.memberName}* (${params.memberCode})`,
    `• Alasan Eskalasi: ${params.reason}`,
    "",
    "Ringkasan percakapan:",
    summaryBlock,
    "",
    "Silakan hubungi Member langsung melalui WhatsApp:",
    `https://wa.me/${normalizedMemberPhone}`,
  ].join("\n");
}

/**
 * GM mengatur atau menghapus nomor WhatsApp Store Manager (smPhone) pada satu Outlet.
 */
export async function updateOutletSmPhone(params: {
  branchId: string;
  smPhone: string | null | undefined;
  actorId: string;
}) {
  const normalizedSmPhone = normalizeSmPhoneInput(params.smPhone);

  const [actor, branch] = await Promise.all([
    prisma.user.findUnique({
      where: { id: params.actorId },
      select: { id: true, role: true, isActive: true },
    }),
    prisma.branch.findUnique({
      where: { id: params.branchId },
      select: { id: true, name: true, brandId: true, smPhone: true },
    }),
  ]);
  if (!actor || !actor.isActive || actor.role !== "GM") {
    throw new Error("Akses ditolak: hanya GM aktif yang dapat mengatur nomor WA SM");
  }
  if (!branch) {
    throw new Error("Outlet tidak ditemukan");
  }

  const updated = await prisma.$transaction(async (tx) => {
    const next = await tx.branch.update({
      where: { id: branch.id },
      data: { smPhone: normalizedSmPhone },
      select: { id: true, name: true, brandId: true, smPhone: true },
    });

    await recordAuditLog(
      {
        brandId: branch.brandId,
        branchId: branch.id,
        actorId: params.actorId,
        action: "BRANCH_SM_PHONE_UPDATE",
        targetType: "Branch",
        targetId: branch.id,
        reason: normalizedSmPhone
          ? `Atur nomor WA SM outlet ${branch.name} ke ${normalizedSmPhone}`
          : `Hapus nomor WA SM outlet ${branch.name}`,
        metadata: {
          previousSmPhone: branch.smPhone,
          newSmPhone: normalizedSmPhone,
        },
      },
      tx
    );

    return next;
  });

  return updated;
}

async function loadActiveMemberForChat(memberId: string) {
  const member = await prisma.member.findUnique({
    where: { id: memberId },
    select: {
      id: true,
      code: true,
      name: true,
      phone: true,
      isActive: true,
      brandId: true,
      branchId: true,
      brand: {
        select: {
          id: true,
          slug: true,
          name: true,
          logoUrl: true,
          primaryColor: true,
          waProvider: true,
          waBaseUrl: true,
          waDeviceId: true,
          waDryRun: true,
        },
      },
      branch: {
        select: {
          id: true,
          name: true,
          address: true,
          smPhone: true,
        },
      },
    },
  });

  if (!member || !member.isActive) {
    throw new Error("Member tidak ditemukan atau tidak aktif");
  }

  return member;
}

async function loadSessionWithMessages(sessionId: string) {
  return prisma.memberChatSession.findUnique({
    where: { id: sessionId },
    include: {
      messages: {
        orderBy: { createdAt: "asc" },
      },
    },
  });
}

async function performSessionEscalation(params: {
  sessionId: string;
  member: Awaited<ReturnType<typeof loadActiveMemberForChat>>;
  reason: string;
  waSender: MemberChatWaSender;
}): Promise<{
  session: NonNullable<Awaited<ReturnType<typeof loadSessionWithMessages>>>;
  alreadyEscalated: boolean;
  waResult: SendTemplateResult | null;
  warning: string | null;
}> {
  const cleanReason =
    params.reason.trim().slice(0, 500) ||
    "Member membutuhkan tindak lanjut Store Manager";

  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
  const recentEscalationCount = await prisma.memberChatSession.count({
    where: {
      memberId: params.member.id,
      status: ChatSessionStatus.ESCALATED,
      escalatedAt: { gte: oneHourAgo },
    },
  });
  if (recentEscalationCount >= 3) {
    throw new Error(
      "Batas eskalasi ke Store Manager per jam tercapai (maksimal 3 kali). Silakan tunggu beberapa saat."
    );
  }

  // Kunci transisi OPEN -> ESCALATED secara atomik sebelum mengirim WA agar tidak dobel
  const claimed = await prisma.memberChatSession.updateMany({
    where: {
      id: params.sessionId,
      memberId: params.member.id,
      status: ChatSessionStatus.OPEN,
    },
    data: {
      status: ChatSessionStatus.ESCALATED,
      escalatedAt: new Date(),
      escalationReason: cleanReason,
    },
  });

  if (claimed.count !== 1) {
    const existingSession = await loadSessionWithMessages(params.sessionId);
    if (!existingSession) {
      throw new Error("Sesi chat tidak ditemukan");
    }
    return {
      session: existingSession,
      alreadyEscalated: true,
      waResult: null,
      warning: null,
    };
  }

  // Re-fetch Branch.smPhone & Brand WA config terbaru tepat sebelum kirim WA (anti stale snapshot race)
  const freshMember = await loadActiveMemberForChat(params.member.id);
  const smPhone = freshMember.branch.smPhone?.trim() || null;

  const currentMessages = await prisma.memberChatMessage.findMany({
    where: { sessionId: params.sessionId },
    orderBy: { createdAt: "asc" },
    select: { sender: true, content: true },
  });

  let waResult: SendTemplateResult | null = null;
  let warning: string | null = null;

  if (smPhone) {
    const body = buildSmEscalationMessage({
      brandName: freshMember.brand.name,
      branchName: freshMember.branch.name,
      memberName: freshMember.name,
      memberCode: freshMember.code,
      memberPhone: freshMember.phone,
      reason: cleanReason,
      messages: currentMessages,
    });

    waResult = await params.waSender(
      smPhone,
      "member_chat_escalation",
      [freshMember.name, freshMember.branch.name],
      {
        memberId: freshMember.id,
        brandId: freshMember.brand.id,
        brandSlug: freshMember.brand.slug,
        provider: freshMember.brand.waProvider,
        baseUrl: freshMember.brand.waBaseUrl,
        deviceId: freshMember.brand.waDeviceId,
        dryRun: freshMember.brand.waDryRun,
        customBody: body,
      }
    );

    if (!waResult.success) {
      warning =
        waResult.error ||
        "Notifikasi WhatsApp ke SM outlet gagal dikirim, tetapi laporan Anda tetap tercatat.";
    }
  } else {
    warning = "Nomor WhatsApp SM outlet belum diatur oleh GM.";
  }

  await prisma.$transaction(async (tx) => {
    await tx.memberChatSession.update({
      where: { id: params.sessionId },
      data: {
        escalatedToPhone: smPhone,
      },
    });

    await tx.memberChatMessage.create({
      data: {
        sessionId: params.sessionId,
        sender: ChatMessageSender.SYSTEM,
        content: smPhone
          ? `Percakapan telah diteruskan ke Store Manager ${freshMember.branch.name}. SM akan menghubungi Anda melalui WhatsApp.`
          : `Percakapan ditandai perlu tindak lanjut Store Manager ${freshMember.branch.name} (nomor WA SM belum diatur).`,
        needsEscalation: true,
      },
    });
  });

  const updatedSession = await loadSessionWithMessages(params.sessionId);
  if (!updatedSession) {
    throw new Error("Sesi chat tidak ditemukan setelah eskalasi");
  }

  return {
    session: updatedSession,
    alreadyEscalated: false,
    waResult,
    warning,
  };
}

/**
 * Ambil status & riwayat percakapan terakhir Member untuk halaman /member/chat.
 */
export async function getMemberChatState(memberId: string) {
  const member = await loadActiveMemberForChat(memberId);

  const latestSession = await prisma.memberChatSession.findFirst({
    where: { memberId: member.id },
    orderBy: { updatedAt: "desc" },
    include: {
      messages: {
        orderBy: { createdAt: "asc" },
      },
    },
  });

  return {
    brand: {
      id: member.brand.id,
      slug: member.brand.slug,
      name: member.brand.name,
      logoUrl: member.brand.logoUrl,
      primaryColor: member.brand.primaryColor,
    },
    branch: {
      id: member.branch.id,
      name: member.branch.name,
      hasSmPhone: Boolean(member.branch.smPhone?.trim()),
    },
    member: {
      id: member.id,
      name: member.name,
      code: member.code,
    },
    session: latestSession,
  };
}

/**
 * Mulai sesi percakapan baru (status OPEN) untuk Member.
 */
export async function startNewMemberChatSession(memberId: string) {
  const member = await loadActiveMemberForChat(memberId);

  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
  const recentSessions = await prisma.memberChatSession.findMany({
    where: {
      memberId: member.id,
      createdAt: { gte: oneHourAgo },
    },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });

  if (recentSessions.length >= 5) {
    throw new Error(
      "Terlalu banyak sesi percakapan baru dalam 1 jam terakhir. Gunakan sesi yang ada atau coba lagi nanti."
    );
  }
  if (
    recentSessions[0] &&
    Date.now() - recentSessions[0].createdAt.getTime() < 10 * 1000
  ) {
    throw new Error("Tunggu beberapa detik sebelum memulai sesi percakapan baru.");
  }

  return prisma.memberChatSession.create({
    data: {
      brandId: member.brandId,
      branchId: member.branchId,
      memberId: member.id,
      status: ChatSessionStatus.OPEN,
    },
    include: {
      messages: {
        orderBy: { createdAt: "asc" },
      },
    },
  });
}

/**
 * Proses pesan saran/kritik/pertanyaan Member, panggil AI, dan eskalasi WA SM bila AI menyatakan perlu tindak lanjut.
 */
export async function sendMemberChatMessage(params: {
  memberId: string;
  message: string;
  sessionId?: string;
  aiResponder?: MemberChatAiResponder;
  waSender?: MemberChatWaSender;
}) {
  const trimmedMessage = params.message.trim();
  if (!trimmedMessage) {
    throw new Error("Pesan tidak boleh kosong");
  }
  if (trimmedMessage.length > 2000) {
    throw new Error("Pesan maksimal 2.000 karakter");
  }

  const member = await loadActiveMemberForChat(params.memberId);

  const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000);
  const recentMessages = await prisma.memberChatMessage.findMany({
    where: {
      sender: ChatMessageSender.MEMBER,
      createdAt: { gte: fiveMinAgo },
      session: { memberId: member.id },
    },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });

  if (recentMessages.length >= 15) {
    throw new Error(
      "Batas pengiriman pesan chat sementara tercapai (maksimal 15 pesan per 5 menit)."
    );
  }
  if (
    recentMessages[0] &&
    Date.now() - recentMessages[0].createdAt.getTime() < 2000
  ) {
    throw new Error("Pesan terlalu cepat. Tunggu sebentar sebelum mengirim lagi.");
  }

  let session = params.sessionId
    ? await prisma.memberChatSession.findFirst({
        where: {
          id: params.sessionId,
          memberId: member.id,
          status: ChatSessionStatus.OPEN,
        },
        include: { messages: { orderBy: { createdAt: "asc" } } },
      })
    : null;

  if (!session) {
    session = await prisma.memberChatSession.findFirst({
      where: {
        memberId: member.id,
        status: ChatSessionStatus.OPEN,
      },
      orderBy: { updatedAt: "desc" },
      include: { messages: { orderBy: { createdAt: "asc" } } },
    });
  }

  if (!session) {
    session = await prisma.memberChatSession.create({
      data: {
        brandId: member.brandId,
        branchId: member.branchId,
        memberId: member.id,
        status: ChatSessionStatus.OPEN,
      },
      include: { messages: { orderBy: { createdAt: "asc" } } },
    });
  }

  const history = session.messages
    .filter((m) => m.sender === ChatMessageSender.MEMBER || m.sender === ChatMessageSender.AI)
    .slice(-12)
    .map((m) => ({
      role: (m.sender === ChatMessageSender.MEMBER ? "user" : "model") as "user" | "model",
      text: m.content,
    }));

  await prisma.memberChatMessage.create({
    data: {
      sessionId: session.id,
      sender: ChatMessageSender.MEMBER,
      content: trimmedMessage,
    },
  });

  const [settings, rewards, balance, levelInfo] = await Promise.all([
    getAllSettings(member.brandId),
    prisma.reward.findMany({
      where: { brandId: member.brandId, isActive: true },
      orderBy: [{ pointsCost: "asc" }, { name: "asc" }],
      select: {
        name: true,
        pointsCost: true,
        kind: true,
        category: true,
        description: true,
      },
    }),
    getMemberBalance(member.id),
    getMemberLevelInfo(member.id, member.brandId),
  ]);

  const systemPrompt = buildMemberChatSystemPrompt({
    brandName: member.brand.name,
    branchName: member.branch.name,
    branchAddress: member.branch.address,
    memberName: member.name,
    balance,
    level: levelInfo.level,
    settings,
    rewards,
  });

  const responder = params.aiResponder ?? callGeminiChatResponder;
  const aiResult = await responder({
    systemPrompt,
    history,
    userMessage: trimmedMessage,
  });

  await prisma.$transaction(async (tx) => {
    await tx.memberChatMessage.create({
      data: {
        sessionId: session.id,
        sender: ChatMessageSender.AI,
        content: aiResult.reply,
        needsEscalation: aiResult.needsEscalation,
      },
    });
    await tx.memberChatSession.update({
      where: { id: session.id },
      data: { updatedAt: new Date() },
    });
  });

  if (aiResult.needsEscalation) {
    const escalation = await performSessionEscalation({
      sessionId: session.id,
      member,
      reason: aiResult.escalationReason || "Asisten AI menyarankan tindak lanjut SM Outlet",
      waSender: params.waSender ?? sendTemplate,
    });

    return {
      session: escalation.session,
      escalated: true,
      waResult: escalation.waResult,
      warning: escalation.warning,
    };
  }

  const latest = await loadSessionWithMessages(session.id);
  if (!latest) {
    throw new Error("Sesi chat tidak ditemukan");
  }

  return {
    session: latest,
    escalated: false,
    waResult: null,
    warning: null,
  };
}

/**
 * Eskalasi manual oleh Member melalui tombol "Hubungi SM Outlet".
 */
export async function escalateMemberChatToSm(params: {
  memberId: string;
  sessionId?: string;
  reason?: string;
  waSender?: MemberChatWaSender;
}) {
  const member = await loadActiveMemberForChat(params.memberId);

  let session = params.sessionId
    ? await prisma.memberChatSession.findFirst({
        where: { id: params.sessionId, memberId: member.id },
        include: { messages: { orderBy: { createdAt: "asc" } } },
      })
    : null;

  if (!session) {
    session = await prisma.memberChatSession.findFirst({
      where: { memberId: member.id },
      orderBy: { updatedAt: "desc" },
      include: { messages: { orderBy: { createdAt: "asc" } } },
    });
  }

  if (!session) {
    session = await prisma.memberChatSession.create({
      data: {
        brandId: member.brandId,
        branchId: member.branchId,
        memberId: member.id,
        status: ChatSessionStatus.OPEN,
      },
      include: { messages: { orderBy: { createdAt: "asc" } } },
    });
  }

  if (session.status === ChatSessionStatus.ESCALATED) {
    return {
      session,
      alreadyEscalated: true,
      waResult: null,
      warning: null,
    };
  }

  const escalation = await performSessionEscalation({
    sessionId: session.id,
    member,
    reason: params.reason?.trim() || "Member memilih tombol Hubungi SM Outlet",
    waSender: params.waSender ?? sendTemplate,
  });

  return {
    session: escalation.session,
    alreadyEscalated: escalation.alreadyEscalated,
    waResult: escalation.waResult,
    warning: escalation.warning,
  };
}
