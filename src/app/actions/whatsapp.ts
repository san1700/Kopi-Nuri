"use server";

import prisma from "@/lib/prisma";
import { requireGM } from "@/lib/auth-guard";
import { recordAuditLog } from "@/lib/audit";
import { normalizePhone } from "@/lib/phone";
import {
  buildTemplatePreview,
  resolveGatewayApiKey,
  resolveMetaCredentials,
  resolveWaProvider,
  sendTemplate,
  validateSafeGatewayBaseUrl,
} from "@/lib/whatsapp";
import { getAllSettings, SETTING_KEYS } from "@/lib/settings";
import { saveBrandSettings } from "@/lib/brand-settings";
import type { Prisma, WaStatus } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";

const TestWhatsappSchema = z.object({
  brandId: z.string().min(1, "Brand wajib dipilih"),
  phone: z.string().trim().min(8, "Nomor HP minimal 8 digit"),
  name: z.string().trim().min(1, "Nama uji wajib diisi").default("Sahabat Nuri"),
  points: z.string().trim().regex(/^\d+$/, "Poin harus berupa angka").default("120"),
});

const BrandWaConfigSchema = z.object({
  brandId: z.string().min(1),
  waProvider: z.enum(["gateway", "meta"]),
  waBaseUrl: z.string().trim().optional(),
  waDeviceId: z.string().trim().optional(),
  waTemplateComeback: z.string().trim().min(1).default("comeback_template"),
  waDryRun: z.boolean(),
});

/** Data halaman WhatsApp satu Brand (KHUSUS GM). `null` kalau Brand tidak ada. */
export async function getWhatsappData(brandId: string) {
  await requireGM();

  const brand = await prisma.brand.findUnique({
    where: { id: brandId },
    select: {
      id: true,
      slug: true,
      name: true,
      waProvider: true,
      waBaseUrl: true,
      waDeviceId: true,
      waTemplateComeback: true,
      waDryRun: true,
      branches: {
        orderBy: [{ isActive: "desc" }, { name: "asc" }],
        select: { id: true, name: true, isActive: true, smPhone: true },
      },
    },
  });
  if (!brand) return null;

  const since = new Date(Date.now() - 30 * 86_400_000);
  const [statusRows, optInCount, memberCount, settings] = await Promise.all([
    prisma.waMessageLog.groupBy({
      by: ["status"],
      where: { brandId, createdAt: { gte: since } },
      _count: true,
    }),
    prisma.member.count({ where: { brandId, isActive: true, waOptIn: true } }),
    prisma.member.count({ where: { brandId, isActive: true } }),
    getAllSettings(brandId),
  ]);
  const counts = { SENT: 0, SKIPPED: 0, FAILED: 0, QUEUED: 0 };
  for (const row of statusRows) counts[row.status] = row._count;

  const provider = resolveWaProvider(brand.waProvider);
  const templateName =
    brand.waTemplateComeback || process.env.WA_TEMPLATE_COMEBACK || "comeback_template";
  const meta = resolveMetaCredentials(brand.slug);

  return {
    brand: { id: brand.id, name: brand.name },
    outlets: brand.branches,
    connection: {
      provider,
      /** Yang tersimpan di Brand; kosong berarti memakai bawaan server. */
      waBaseUrl: brand.waBaseUrl ?? "",
      waDeviceId: brand.waDeviceId ?? "",
      templateName,
      brandDryRun: brand.waDryRun,
      /** Server mengunci semua Brand ke mode simulasi. */
      envDryRun: process.env.WA_DRY_RUN !== "false",
      hasCredentials:
        provider === "gateway"
          ? Boolean(resolveGatewayApiKey(brand.slug))
          : Boolean(meta.phoneNumberId && meta.accessToken),
    },
    comeback: {
      enabled: settings[SETTING_KEYS.WA_ENABLE_COMEBACK] !== "false",
      inactiveDays: settings[SETTING_KEYS.WA_INACTIVE_DAYS],
      cooldownDays: settings[SETTING_KEYS.WA_COOLDOWN_DAYS],
      preview: buildTemplatePreview(templateName, ["Bestie Nuri"]),
    },
    stats: { counts, optInCount, memberCount },
  };
}

export type WhatsappData = NonNullable<Awaited<ReturnType<typeof getWhatsappData>>>;

/** Log pengiriman pesan satu Brand (KHUSUS GM). */
export async function getWaLogs(params: {
  brandId: string;
  search?: string;
  /** Kosong berarti semua. */
  statuses?: WaStatus[];
  page?: number;
  limit?: number;
}) {
  await requireGM();
  const page = Math.max(1, params.page ?? 1);
  const limit = Math.min(100, Math.max(1, params.limit ?? 15));
  const search = params.search?.trim();
  const contains = { contains: search, mode: "insensitive" as const };
  const digits = search?.replace(/\D/g, "").replace(/^0/, "62");
  const where: Prisma.WaMessageLogWhereInput = {
    brandId: params.brandId,
    ...(params.statuses?.length ? { status: { in: params.statuses } } : {}),
    ...(search
      ? {
          member: {
            OR: [
              { name: contains },
              { code: contains },
              ...(digits ? [{ phone: { contains: digits } }] : []),
            ],
          },
        }
      : {}),
  };
  const [totalCount, items] = await Promise.all([
    prisma.waMessageLog.count({ where }),
    prisma.waMessageLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
      include: { member: { select: { code: true, name: true, phone: true } } },
    }),
  ]);
  return { items, totalCount };
}

const ComebackSchema = z.object({
  wa_enable_comeback: z.enum(["true", "false"]),
  wa_inactive_days: z.coerce.number().int().min(1, "Minimal 1 hari tidak datang"),
  wa_cooldown_days: z.coerce.number().int().min(1, "Jeda antar pesan minimal 1 hari"),
});

/** Sakelar dan jadwal ajakan kembali satu Brand (KHUSUS GM). */
export async function updateComebackAction(
  brandId: string,
  raw: { enabled: boolean; inactiveDays: string; cooldownDays: string }
) {
  const actor = await requireGM();
  const parsed = ComebackSchema.safeParse({
    wa_enable_comeback: String(raw.enabled),
    wa_inactive_days: raw.inactiveDays,
    wa_cooldown_days: raw.cooldownDays,
  });
  if (!parsed.success) {
    return { success: false as const, error: parsed.error.issues[0].message };
  }
  await saveBrandSettings({
    actorId: actor.id,
    brandId,
    title: "Ubah ajakan kembali",
    values: parsed.data,
  });
  revalidatePath("/admin/whatsapp");
  return { success: true as const };
}

export async function updateBrandWaConfig(input: {
  brandId: string;
  waProvider: "gateway" | "meta";
  waBaseUrl?: string;
  waDeviceId?: string;
  waTemplateComeback?: string;
  waDryRun: boolean;
}) {
  const actor = await requireGM();
  const parsed = BrandWaConfigSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0].message };
  }

  let validatedBaseUrl: string | null = null;
  if (parsed.data.waBaseUrl) {
    try {
      validatedBaseUrl = await validateSafeGatewayBaseUrl(parsed.data.waBaseUrl);
    } catch (err) {
      return {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : "Base URL WAGateway tidak valid",
      };
    }
  }

  await prisma.$transaction(async (tx) => {
    const dbActor = await tx.user.findUnique({
      where: { id: actor.id },
      select: { id: true, role: true, isActive: true },
    });
    if (!dbActor || !dbActor.isActive || dbActor.role !== "GM") {
      throw new Error("Akses ditolak: akun GM tidak aktif");
    }

    const updated = await tx.brand.update({
      where: { id: parsed.data.brandId },
      data: {
        waProvider: parsed.data.waProvider,
        waBaseUrl: validatedBaseUrl,
        waDeviceId: parsed.data.waDeviceId || null,
        waTemplateComeback: parsed.data.waTemplateComeback,
        waDryRun: parsed.data.waDryRun,
      },
    });

    await recordAuditLog(
      {
        brandId: updated.id,
        actorId: actor.id,
        action: "WA_CONFIG_UPDATE",
        targetType: "Brand",
        targetId: updated.id,
        reason: `Ubah sambungan WhatsApp ${updated.name}: ${
          updated.waProvider === "meta" ? "Meta Cloud API" : "WAGateway"
        }, ${updated.waDryRun ? "mode simulasi" : "kirim sungguhan"}`,
      },
      tx
    );
  });

  revalidatePath("/admin/whatsapp");
  return { success: true };
}

export async function sendTestWhatsapp(formData: FormData) {
  const actor = await requireGM();

  const dbActor = await prisma.user.findUnique({
    where: { id: actor.id },
    select: { id: true, role: true, isActive: true },
  });
  if (!dbActor || !dbActor.isActive || dbActor.role !== "GM") {
    return {
      success: false,
      error: "Akses ditolak: akun GM tidak aktif",
    };
  }

  const parsed = TestWhatsappSchema.safeParse({
    brandId: formData.get("brandId"),
    phone: formData.get("phone"),
    name: formData.get("name") || "Sahabat Nuri",
    points: formData.get("points") || "120",
  });

  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0].message,
    };
  }

  const brand = await prisma.brand.findUnique({
    where: { id: parsed.data.brandId },
    select: {
      id: true,
      slug: true,
      waProvider: true,
      waBaseUrl: true,
      waDeviceId: true,
      waTemplateComeback: true,
      waDryRun: true,
    },
  });

  if (!brand) {
    return { success: false, error: "Brand tidak ditemukan" };
  }

  const normalizedPhone = normalizePhone(parsed.data.phone);
  const templateName =
    brand.waTemplateComeback ||
    process.env.WA_TEMPLATE_COMEBACK ||
    "comeback_template";

  const member = await prisma.member.findUnique({
    where: { brandId_phone: { brandId: brand.id, phone: normalizedPhone } },
    select: { id: true, name: true },
  });

  const result = await sendTemplate(
    normalizedPhone,
    templateName,
    [parsed.data.name, parsed.data.points],
    {
      brandId: brand.id,
      brandSlug: brand.slug,
      provider: brand.waProvider,
      baseUrl: brand.waBaseUrl,
      deviceId: brand.waDeviceId,
      dryRun: brand.waDryRun,
      ...(member ? { memberId: member.id } : {}),
    }
  );

  revalidatePath("/admin/whatsapp");

  return {
    success: result.success,
    status: result.status,
    provider: result.provider,
    dryRun: result.dryRun,
    to: result.to,
    previewMessage: result.previewMessage,
    waMessageId: result.waMessageId,
    loggedToMember: Boolean(member),
    error: result.error,
  };
}
