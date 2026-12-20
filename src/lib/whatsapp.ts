import dns from "node:dns/promises";
import net from "node:net";
import prisma from "@/lib/prisma";
import { normalizePhone } from "@/lib/phone";
import { WaStatus } from "@prisma/client";

function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();
  // Handle IPv4-mapped IPv6 e.g. ::ffff:127.0.0.1 or hex ::ffff:7f00:1
  if (normalized.startsWith("::ffff:")) {
    const rest = normalized.slice(7);
    if (net.isIPv4(rest)) return isPrivateOrReservedIp(rest);
    return true;
  }

  if (net.isIPv4(normalized)) {
    const parts = normalized.split(".").map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmark
    if (a >= 224) return true; // multicast & reserved
    return false;
  }

  if (net.isIPv6(normalized)) {
    if (normalized === "::" || normalized === "::1") return true;
    if (normalized.startsWith("fe8") || normalized.startsWith("fe9") || normalized.startsWith("fea") || normalized.startsWith("feb")) {
      return true; // fe80::/10 link-local
    }
    if (normalized.startsWith("fc") || normalized.startsWith("fd")) {
      return true; // fc00::/7 ULA
    }
    if (normalized.startsWith("ff")) {
      return true; // multicast
    }
    return false;
  }

  return true;
}

/**
 * Validasi keamanan URL WAGateway: hanya izinkan HTTPS publik (blokir localhost, IP privat, link-local, dan redirect).
 */
export async function validateSafeGatewayBaseUrl(rawUrl: string): Promise<string> {
  const trimmed = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Base URL WAGateway tidak valid");
  }

  if (parsed.protocol !== "https:") {
    throw new Error("Base URL WAGateway wajib menggunakan HTTPS");
  }
  if (parsed.username || parsed.password) {
    throw new Error("Base URL WAGateway tidak boleh mengandung kredensial");
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    throw new Error("Host Base URL WAGateway tidak diizinkan");
  }

  // Tolak IP literal secara langsung agar SSRF berbasis IP mentah selalu diblokir
  if (net.isIP(host) !== 0) {
    throw new Error("Base URL WAGateway harus berupa domain publik, bukan alamat IP");
  }

  const allowedEnv = process.env.WA_GATEWAY_ALLOWED_HOSTS?.trim();
  if (allowedEnv) {
    const allowed = allowedEnv
      .split(",")
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean);
    if (allowed.length > 0 && !allowed.includes(host)) {
      throw new Error("Host Base URL WAGateway tidak ada dalam daftar yang diizinkan");
    }
  }

  const resolved = await dns.lookup(host, { all: true }).catch(() => null);
  if (!resolved || resolved.length === 0) {
    throw new Error("Domain Base URL WAGateway gagal di-resolve DNS");
  }
  for (const addr of resolved) {
    if (isPrivateOrReservedIp(addr.address)) {
      throw new Error("Domain Base URL WAGateway mengarah ke jaringan privat/internal");
    }
  }

  return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, "");
}

export type WaProviderType = "gateway" | "meta";

export interface SendTemplateOptions {
  memberId?: string;
  brandId?: string;
  brandSlug?: string;
  provider?: string | null;
  baseUrl?: string | null;
  deviceId?: string | null;
  dryRun?: boolean;
  customBody?: string;
}

export interface SendTemplateResult {
  success: boolean;
  status: WaStatus;
  provider: WaProviderType;
  dryRun: boolean;
  to: string;
  templateName: string;
  previewMessage: string;
  waMessageId?: string;
  error?: string;
}

export function resolveWaProvider(override?: string | null): WaProviderType {
  const raw = (override || process.env.WA_PROVIDER || "gateway")
    .trim()
    .toLowerCase();
  return raw === "meta" ? "meta" : "gateway";
}

/**
 * Ambil API key WAGateway per brand dari environment variable (tidak pernah disimpan di DB/kode).
 * Contoh slug "kopi-nuri-indonesia" -> WA_GATEWAY_API_KEY_KOPI_NURI_INDONESIA, fallback WA_GATEWAY_API_KEY.
 */
export function resolveGatewayApiKey(brandSlug?: string): string | undefined {
  if (brandSlug) {
    const envSuffix = brandSlug
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "_");
    const scoped = process.env[`WA_GATEWAY_API_KEY_${envSuffix}`];
    if (scoped) return scoped;
  }
  return process.env.WA_GATEWAY_API_KEY;
}

export function resolveMetaCredentials(brandSlug?: string): {
  phoneNumberId?: string;
  accessToken?: string;
  apiVersion: string;
} {
  const suffix = brandSlug
    ? "_" + brandSlug.trim().toUpperCase().replace(/[^A-Z0-9]+/g, "_")
    : "";
  return {
    phoneNumberId:
      (suffix && process.env[`WA_PHONE_NUMBER_ID${suffix}`]) ||
      process.env.WA_PHONE_NUMBER_ID,
    accessToken:
      (suffix && process.env[`WA_ACCESS_TOKEN${suffix}`]) ||
      process.env.WA_ACCESS_TOKEN,
    apiVersion: process.env.WA_API_VERSION || "v21.0",
  };
}

/**
 * Bangun pratinjau isi pesan untuk log, WAGateway text body, dan tampilan admin
 */
export function buildTemplatePreview(
  templateName: string,
  params: string[] = []
): string {
  const recipient =
    params[0] && !params[0].includes("{{") ? params[0] : "Bestie Nuri";

  return `[${templateName}]
Halo, ${recipient}! 👋

Ke mana aja nih, sudah lama nggak kelihatan? Semoga selalu dalam keadaan baik dan sehat ya. Kami tunggu kedatangannya kembali di outlet. Ada beberapa promo menarik yang sudah menanti Bestie Nuri, lho! 😉

Yuk, mampir lagi dan nikmati keseruannya bareng kami. See you, Bestie! 💚

(Balas STOP untuk berhenti menerima pesan)`;
}

function buildGatewayMessageText(params: string[] = []): string {
  const recipient =
    params[0] && !params[0].includes("{{") ? params[0] : "Bestie Nuri";

  return `Halo, ${recipient}! 👋

Ke mana aja nih, sudah lama nggak kelihatan? Semoga selalu dalam keadaan baik dan sehat ya. Kami tunggu kedatangannya kembali di outlet. Ada beberapa promo menarik yang sudah menanti Bestie Nuri, lho! 😉

Yuk, mampir lagi dan nikmati keseruannya bareng kami. See you, Bestie! 💚

(Balas STOP untuk berhenti menerima pesan)`;
}

async function recordWaLog(params: {
  memberId?: string;
  brandId?: string;
  templateName: string;
  status: WaStatus;
  waMessageId?: string | null;
  error?: string | null;
}) {
  if (!params.memberId) return;
  let brandId = params.brandId;
  if (!brandId) {
    const member = await prisma.member.findUnique({
      where: { id: params.memberId },
      select: { brandId: true },
    });
    brandId = member?.brandId;
  }
  if (!brandId) return;

  await prisma.waMessageLog.create({
    data: {
      brandId,
      memberId: params.memberId,
      templateName: params.templateName,
      status: params.status,
      waMessageId: params.waMessageId ?? null,
      error: params.error ?? null,
    },
  });
}

/**
 * Driver 1 (Utama): WAGateway non-resmi (POST /messages/send)
 */
async function sendViaGatewayDriver(params: {
  normalizedTo: string;
  bodyText: string;
  brandSlug?: string;
  baseUrl?: string | null;
  deviceId?: string | null;
}): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  const apiKey = resolveGatewayApiKey(params.brandSlug);
  const rawBaseUrl =
    params.baseUrl ||
    process.env.WA_GATEWAY_URL ||
    "https://eatoreh-api.alifauzan.my.id/api/v1";

  if (!apiKey) {
    return {
      ok: false,
      error: "Konfigurasi WA_GATEWAY_API_KEY belum diisi di environment",
    };
  }

  let safeBaseUrl: string;
  try {
    safeBaseUrl = await validateSafeGatewayBaseUrl(rawBaseUrl);
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Base URL WAGateway tidak lolos validasi keamanan",
    };
  }

  const endpoint = safeBaseUrl.endsWith("/messages/send")
    ? safeBaseUrl
    : `${safeBaseUrl}/messages/send`;

  const deviceId = params.deviceId || process.env.WA_GATEWAY_DEVICE_ID || undefined;
  const toWithPlus = params.normalizedTo.startsWith("+")
    ? params.normalizedTo
    : `+${params.normalizedTo}`;

  const response = await fetch(endpoint, {
    method: "POST",
    redirect: "error",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      to: toWithPlus,
      type: "text",
      body: params.bodyText,
      ...(deviceId ? { device_id: deviceId } : {}),
    }),
  });

  const data = (await response.json().catch(() => ({}))) as {
    id?: string;
    message_id?: string;
    data?: { id?: string; message_id?: string };
    message?: string;
    error?: string | { message?: string };
  };

  if (!response.ok) {
    const errText =
      (typeof data.error === "string" ? data.error : data.error?.message) ||
      data.message ||
      `HTTP ${response.status}`;
    return { ok: false, error: errText };
  }

  const messageId =
    data.id || data.message_id || data.data?.id || data.data?.message_id;
  return { ok: true, messageId };
}

/**
 * Driver 2 (Cadangan): Meta WhatsApp Cloud API (Graph API)
 */
async function sendViaMetaDriver(params: {
  normalizedTo: string;
  templateName: string;
  templateParams: string[];
  brandSlug?: string;
}): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  const creds = resolveMetaCredentials(params.brandSlug);
  if (!creds.phoneNumberId || !creds.accessToken) {
    return {
      ok: false,
      error: "Konfigurasi WA_PHONE_NUMBER_ID atau WA_ACCESS_TOKEN belum diisi",
    };
  }

  const url = `https://graph.facebook.com/${creds.apiVersion}/${creds.phoneNumberId}/messages`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${creds.accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: params.normalizedTo,
      type: "template",
      template: {
        name: params.templateName,
        language: { code: "id" },
        components:
          params.templateParams.length > 0
            ? [
                {
                  type: "body",
                  parameters: params.templateParams.map((text) => ({
                    type: "text",
                    text: String(text),
                  })),
                },
              ]
            : [],
      },
    }),
  });

  const data = (await response.json().catch(() => ({}))) as {
    messages?: Array<{ id?: string }>;
    error?: { message?: string };
  };

  if (!response.ok) {
    return {
      ok: false,
      error: data?.error?.message || `HTTP ${response.status}`,
    };
  }

  return { ok: true, messageId: data?.messages?.[0]?.id };
}

/**
 * Kirim pesan WhatsApp melalui driver aktif ("gateway" = WAGateway utama, "meta" = Cloud API).
 * - Jika WA_DRY_RUN !== "false" (atau brand.waDryRun = true): tulis WaMessageLog SKIPPED tanpa call eksternal.
 */
export async function sendTemplate(
  to: string,
  templateName: string,
  params: string[],
  options?: SendTemplateOptions
): Promise<SendTemplateResult> {
  const normalizedTo = normalizePhone(to);
  const provider = resolveWaProvider(options?.provider);
  const isDryRun =
    process.env.WA_DRY_RUN !== "false" || options?.dryRun === true;
  const previewMessage =
    options?.customBody || buildTemplatePreview(templateName, params);

  if (isDryRun) {
    await recordWaLog({
      memberId: options?.memberId,
      brandId: options?.brandId,
      templateName,
      status: "SKIPPED",
      error: `DRY_RUN (${provider}) | ${previewMessage}`,
    });

    return {
      success: true,
      status: "SKIPPED",
      provider,
      dryRun: true,
      to: normalizedTo,
      templateName,
      previewMessage,
    };
  }

  try {
    const driverRes =
      provider === "meta"
        ? await sendViaMetaDriver({
            normalizedTo,
            templateName,
            templateParams: params,
            brandSlug: options?.brandSlug,
          })
        : await sendViaGatewayDriver({
            normalizedTo,
            bodyText: options?.customBody || buildGatewayMessageText(params),
            brandSlug: options?.brandSlug,
            baseUrl: options?.baseUrl,
            deviceId: options?.deviceId,
          });

    if (!driverRes.ok) {
      const safeError = driverRes.error || `Gagal kirim via ${provider}`;
      await recordWaLog({
        memberId: options?.memberId,
        brandId: options?.brandId,
        templateName,
        status: "FAILED",
        error: safeError,
      });

      return {
        success: false,
        status: "FAILED",
        provider,
        dryRun: false,
        to: normalizedTo,
        templateName,
        previewMessage,
        error: safeError,
      };
    }

    await recordWaLog({
      memberId: options?.memberId,
      brandId: options?.brandId,
      templateName,
      status: "SENT",
      waMessageId: driverRes.messageId ?? null,
    });

    return {
      success: true,
      status: "SENT",
      provider,
      dryRun: false,
      to: normalizedTo,
      templateName,
      previewMessage,
      waMessageId: driverRes.messageId,
    };
  } catch (err) {
    const safeError =
      err instanceof Error ? err.message : `Gagal menghubungi ${provider}`;
    await recordWaLog({
      memberId: options?.memberId,
      brandId: options?.brandId,
      templateName,
      status: "FAILED",
      error: safeError,
    });

    return {
      success: false,
      status: "FAILED",
      provider,
      dryRun: false,
      to: normalizedTo,
      templateName,
      previewMessage,
      error: safeError,
    };
  }
}
