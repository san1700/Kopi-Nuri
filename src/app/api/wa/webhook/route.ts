import { createHash, createHmac, timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { normalizePhone } from "@/lib/phone";

function safeSecretEqual(a: string, b: string): boolean {
  const hashA = createHash("sha256").update(a, "utf8").digest();
  const hashB = createHash("sha256").update(b, "utf8").digest();
  return timingSafeEqual(hashA, hashB);
}

/**
 * Verifikasi autentikasi request webhook WhatsApp (Meta HMAC SHA-256 atau WAGateway secret/HMAC).
 */
function verifyWebhookRequest(req: NextRequest, rawText: string): {
  ok: boolean;
  status: 401 | 503;
  error?: string;
} {
  const metaSig = req.headers.get("x-hub-signature-256")?.trim();
  if (metaSig) {
    const appSecret =
      process.env.WA_META_APP_SECRET?.trim() || process.env.WA_APP_SECRET?.trim();
    if (!appSecret) {
      return {
        ok: false,
        status: 503,
        error: "WA_META_APP_SECRET belum dikonfigurasi",
      };
    }
    const expectedSig =
      "sha256=" + createHmac("sha256", appSecret).update(rawText, "utf8").digest("hex");
    if (!safeSecretEqual(metaSig.toLowerCase(), expectedSig.toLowerCase())) {
      return { ok: false, status: 401, error: "Unauthorized" };
    }
    return { ok: true, status: 401 };
  }

  const gwSecret =
    process.env.WA_GATEWAY_WEBHOOK_SECRET?.trim() ||
    process.env.WA_WEBHOOK_SECRET?.trim();
  if (!gwSecret) {
    return {
      ok: false,
      status: 503,
      error: "WA_GATEWAY_WEBHOOK_SECRET belum dikonfigurasi",
    };
  }

  const gwHmacHeader =
    req.headers.get("x-webhook-signature")?.trim() ||
    req.headers.get("x-signature-256")?.trim();
  if (gwHmacHeader) {
    const expectedHex = createHmac("sha256", gwSecret)
      .update(rawText, "utf8")
      .digest("hex");
    const normalizedHeader = gwHmacHeader.replace(/^sha256=/i, "").toLowerCase();
    if (safeSecretEqual(normalizedHeader, expectedHex.toLowerCase())) {
      return { ok: true, status: 401 };
    }
    return { ok: false, status: 401, error: "Unauthorized" };
  }

  const authHeader = req.headers.get("authorization")?.trim();
  const bearerToken = authHeader?.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : null;
  const headerSecret = req.headers.get("x-webhook-secret")?.trim() || bearerToken;

  if (!headerSecret || !safeSecretEqual(headerSecret, gwSecret)) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }

  return { ok: true, status: 401 };
}

/**
 * Verifikasi webhook Meta WhatsApp Cloud API (jika memakai driver Meta)
 */
export async function GET(req: NextRequest) {
  const mode = req.nextUrl.searchParams.get("hub.mode");
  const token = req.nextUrl.searchParams.get("hub.verify_token");
  const challenge = req.nextUrl.searchParams.get("hub.challenge");

  const expectedToken = process.env.WA_WEBHOOK_VERIFY_TOKEN?.trim();
  if (!expectedToken) {
    return NextResponse.json(
      { error: "WA_WEBHOOK_VERIFY_TOKEN belum dikonfigurasi" },
      { status: 503 }
    );
  }

  if (
    mode === "subscribe" &&
    token &&
    safeSecretEqual(token, expectedToken) &&
    challenge
  ) {
    return new NextResponse(challenge, { status: 200 });
  }

  return NextResponse.json({ error: "Forbidden" }, { status: 403 });
}

interface MetaWebhookPayload {
  entry?: Array<{
    changes?: Array<{
      value?: {
        messages?: Array<{
          from?: string;
          type?: string;
          text?: { body?: string };
        }>;
      };
    }>;
  }>;
}

interface GatewayWebhookPayload {
  event?: string;
  data?: {
    id?: string;
    message_id?: string;
    wa_message_id?: string;
    error?: string;
    from?: string;
    to?: string;
    body?: string;
    text?: string;
  };
  from?: string;
  body?: string;
  text?: string;
  message_id?: string;
}

/**
 * Terima webhook dari WAGateway (event status & pesan masuk STOP) maupun Meta Cloud API:
 * - WAGateway: message.sent / message.failed memperbarui WaMessageLog; pesan "STOP" menonaktifkan waOptIn
 * - Meta: pesan "STOP" menonaktifkan waOptIn
 */
export async function POST(req: NextRequest) {
  try {
    const rawText = await req.text();
    const authCheck = verifyWebhookRequest(req, rawText);
    if (!authCheck.ok) {
      return NextResponse.json(
        { error: authCheck.error || "Unauthorized" },
        { status: authCheck.status }
      );
    }

    const rawBody = JSON.parse(rawText) as MetaWebhookPayload & GatewayWebhookPayload;
    const optOutPhones: string[] = [];

    // 1. Cek payload Meta Cloud API
    for (const entry of rawBody.entry ?? []) {
      for (const change of entry.changes ?? []) {
        for (const msg of change.value?.messages ?? []) {
          const text = msg.text?.body?.trim().toUpperCase();
          if (msg.from && text && (text === "STOP" || text.startsWith("STOP "))) {
            optOutPhones.push(normalizePhone(msg.from));
          }
        }
      }
    }

    // 2. Cek payload WAGateway (status pengiriman & pesan masuk jika dikirim)
    const gwEvent = rawBody.event?.toLowerCase();
    const gwMessageId =
      rawBody.data?.message_id || rawBody.data?.wa_message_id || rawBody.data?.id || rawBody.message_id;

    if (gwEvent === "message.sent" && gwMessageId) {
      await prisma.waMessageLog.updateMany({
        where: { waMessageId: gwMessageId },
        data: { status: "SENT" },
      });
    } else if (gwEvent === "message.failed" && gwMessageId) {
      await prisma.waMessageLog.updateMany({
        where: { waMessageId: gwMessageId },
        data: {
          status: "FAILED",
          error: rawBody.data?.error || "Gagal dikirim oleh WAGateway",
        },
      });
    }

    const gwFrom = rawBody.data?.from || rawBody.from;
    const gwText = (rawBody.data?.body || rawBody.data?.text || rawBody.body || rawBody.text)
      ?.trim()
      .toUpperCase();
    if (gwFrom && gwText && (gwText === "STOP" || gwText.startsWith("STOP "))) {
      optOutPhones.push(normalizePhone(gwFrom));
    }

    if (optOutPhones.length > 0) {
      await prisma.member.updateMany({
        where: { phone: { in: optOutPhones } },
        data: { waOptIn: false },
      });
    }

    return NextResponse.json({
      received: true,
      event: rawBody.event ?? (rawBody.entry ? "meta" : "unknown"),
      optedOutCount: optOutPhones.length,
    });
  } catch {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }
}
