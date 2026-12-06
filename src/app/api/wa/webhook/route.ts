import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { normalizePhone } from "@/lib/phone";

/**
 * Verifikasi webhook Meta WhatsApp Cloud API (jika memakai driver Meta)
 */
export async function GET(req: NextRequest) {
  const mode = req.nextUrl.searchParams.get("hub.mode");
  const token = req.nextUrl.searchParams.get("hub.verify_token");
  const challenge = req.nextUrl.searchParams.get("hub.challenge");

  const expectedToken =
    process.env.WA_WEBHOOK_VERIFY_TOKEN || "kopi-nuri-wa-verify-token";

  if (mode === "subscribe" && token === expectedToken && challenge) {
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
    const rawBody = (await req.json()) as MetaWebhookPayload & GatewayWebhookPayload;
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
