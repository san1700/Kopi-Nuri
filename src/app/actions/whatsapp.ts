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
import { getSettingNumber, SETTING_KEYS } from "@/lib/settings";
import { WaStatus } from "@prisma/client";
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

export async function getWhatsappDashboardData(params?: {
  brandId?: string;
  status?: string;
  page?: number;
}) {
  await requireGM();

  const brands = await prisma.brand.findMany({
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
    select: {
      id: true,
      slug: true,
      name: true,
      isActive: true,
      waProvider: true,
      waBaseUrl: true,
      waDeviceId: true,
      waTemplateComeback: true,
      waDryRun: true,
    },
  });

  const selectedBrand =
    (params?.brandId && brands.find((b) => b.id === params.brandId)) ||
    brands.find((b) => b.slug === "kopi-nuri-indonesia") ||
    brands[0];

  if (!selectedBrand) {
    throw new Error("Data brand tidak ditemukan");
  }

  const page = Math.max(1, params?.page ?? 1);
  const pageSize = 20;
  const skip = (page - 1) * pageSize;

  const validStatuses: WaStatus[] = ["QUEUED", "SENT", "FAILED", "SKIPPED"];
  const statusFilter =
    params?.status && validStatuses.includes(params.status as WaStatus)
      ? (params.status as WaStatus)
      : undefined;

  const baseWhere = { brandId: selectedBrand.id };
  const where = statusFilter ? { ...baseWhere, status: statusFilter } : baseWhere;

  const [
    logs,
    totalCount,
    sentCount,
    skippedCount,
    failedCount,
    queuedCount,
    optInCount,
    inactiveDays,
    cooldownDays,
  ] = await Promise.all([
    prisma.waMessageLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: pageSize,
      include: {
        member: {
          select: {
            code: true,
            name: true,
            phone: true,
            waOptIn: true,
          },
        },
      },
    }),
    prisma.waMessageLog.count({ where }),
    prisma.waMessageLog.count({ where: { ...baseWhere, status: "SENT" } }),
    prisma.waMessageLog.count({ where: { ...baseWhere, status: "SKIPPED" } }),
    prisma.waMessageLog.count({ where: { ...baseWhere, status: "FAILED" } }),
    prisma.waMessageLog.count({ where: { ...baseWhere, status: "QUEUED" } }),
    prisma.member.count({
      where: { brandId: selectedBrand.id, isActive: true, waOptIn: true },
    }),
    getSettingNumber(SETTING_KEYS.WA_INACTIVE_DAYS, selectedBrand.id).catch(
      () => 3
    ),
    getSettingNumber(SETTING_KEYS.WA_COOLDOWN_DAYS, selectedBrand.id).catch(
      () => 7
    ),
  ]);

  const provider = resolveWaProvider(selectedBrand.waProvider);
  const templateName =
    selectedBrand.waTemplateComeback ||
    process.env.WA_TEMPLATE_COMEBACK ||
    "comeback_template";
  const envDryRun = process.env.WA_DRY_RUN !== "false";
  const effectiveDryRun = envDryRun || selectedBrand.waDryRun;
  const hasGatewayKey = Boolean(resolveGatewayApiKey(selectedBrand.slug));
  const metaCreds = resolveMetaCredentials(selectedBrand.slug);
  const hasMetaCredentials = Boolean(
    metaCreds.phoneNumberId && metaCreds.accessToken
  );

  return {
    brands,
    selectedBrand,
    config: {
      provider,
      dryRun: effectiveDryRun,
      envDryRun,
      brandDryRun: selectedBrand.waDryRun,
      templateName,
      baseUrl:
        selectedBrand.waBaseUrl ||
        process.env.WA_GATEWAY_URL ||
        "https://eatoreh-api.alifauzan.my.id/api/v1",
      deviceId: selectedBrand.waDeviceId || process.env.WA_GATEWAY_DEVICE_ID || "",
      apiVersion: metaCreds.apiVersion,
      hasCredentials: provider === "gateway" ? hasGatewayKey : hasMetaCredentials,
      hasGatewayKey,
      hasMetaCredentials,
      inactiveDays,
      cooldownDays,
      templatePreview: buildTemplatePreview(templateName, ["Bestie Nuri"]),
    },
    stats: {
      sentCount,
      skippedCount,
      failedCount,
      queuedCount,
      optInCount,
    },
    logs,
    pagination: {
      page,
      pageSize,
      totalCount,
      totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
    },
  };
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
        reason: `Update konfigurasi WA ${updated.name} (provider=${updated.waProvider}, dryRun=${updated.waDryRun})`,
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
