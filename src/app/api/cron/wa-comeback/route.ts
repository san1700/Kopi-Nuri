import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getSetting, getSettingNumber, SETTING_KEYS } from "@/lib/settings";
import { getMemberBalance } from "@/lib/points";
import { resolveWaProvider, sendTemplate } from "@/lib/whatsapp";

const MAX_SEND_GATEWAY = 15;
const MAX_SEND_META = 25;
const DELAY_GATEWAY_MS = 3000; // Jeda lebih aman untuk WA Web non-official
const DELAY_META_MS = 250;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getCurrentWibHour(): number {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Jakarta",
    hour: "numeric",
    hour12: false,
  });
  const hour = Number(formatter.format(new Date()));
  return hour === 24 ? 0 : hour;
}

async function handleComebackCron(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = req.headers.get("authorization");

  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const isEnvDryRun = process.env.WA_DRY_RUN !== "false";
  const wibHour = getCurrentWibHour();
  const forceWindow =
    req.nextUrl.searchParams.get("forceWindow") === "true" && isEnvDryRun;

  if ((wibHour < 9 || wibHour >= 20) && !forceWindow) {
    return NextResponse.json({
      ok: true,
      skipped: true,
      reason: `Di luar jam kirim wajar (09:00-20:00 WIB). Jam WIB saat ini: ${wibHour}:00`,
      wibHour,
    });
  }

  const activeBrands = await prisma.brand.findMany({
    where: { isActive: true },
    orderBy: { name: "asc" },
  });

  const brandResults: Array<{
    brandSlug: string;
    provider: string;
    dryRun: boolean;
    processed: number;
    sent: number;
    skipped: number;
    failed: number;
    reason?: string;
  }> = [];

  for (const brand of activeBrands) {
    const isComebackEnabled =
      (await getSetting(SETTING_KEYS.WA_ENABLE_COMEBACK, brand.id)) !== "false";
    const provider = resolveWaProvider(brand.waProvider);

    if (!isComebackEnabled) {
      brandResults.push({
        brandSlug: brand.slug,
        provider,
        dryRun: isEnvDryRun || brand.waDryRun,
        processed: 0,
        sent: 0,
        skipped: 0,
        failed: 0,
        reason: "Dinonaktifkan di Pengaturan brand",
      });
      continue;
    }

    const [inactiveDays, cooldownDays] = await Promise.all([
      getSettingNumber(SETTING_KEYS.WA_INACTIVE_DAYS, brand.id).catch(() => 3),
      getSettingNumber(SETTING_KEYS.WA_COOLDOWN_DAYS, brand.id).catch(() => 7),
    ]);

    const now = new Date();
    const inactiveCutoff = new Date(
      now.getTime() - inactiveDays * 24 * 60 * 60 * 1000
    );
    const cooldownCutoff = new Date(
      now.getTime() - cooldownDays * 24 * 60 * 60 * 1000
    );

    const maxSend = provider === "gateway" ? MAX_SEND_GATEWAY : MAX_SEND_META;
    const delayMs = provider === "gateway" ? DELAY_GATEWAY_MS : DELAY_META_MS;

    const rawCandidates = await prisma.member.findMany({
      where: {
        brandId: brand.id,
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
      orderBy: { createdAt: "asc" },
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

    const candidates = rawCandidates
      .filter((member) => {
        const baseline = member.lastVisitAt ?? member.createdAt;
        if (baseline > inactiveCutoff) return false;
        if (member.lastWaSentAt && member.lastWaSentAt >= baseline) return false;
        if (member.lastWaSentAt && member.lastWaSentAt >= cooldownCutoff) return false;
        return true;
      })
      .slice(0, maxSend);

    const templateName =
      brand.waTemplateComeback ||
      process.env.WA_TEMPLATE_COMEBACK ||
      "comeback_template";

    let sent = 0;
    let skipped = 0;
    let failed = 0;

    for (let i = 0; i < candidates.length; i++) {
      const member = candidates[i];

      // Verifikasi ulang status isActive, waOptIn, cooldown, dan config brand tepat sebelum kirim (anti-TOCTOU)
      const [freshMember, freshBrand] = await Promise.all([
        prisma.member.findUnique({
          where: { id: member.id },
          select: {
            isActive: true,
            waOptIn: true,
            createdAt: true,
            lastVisitAt: true,
            lastWaSentAt: true,
          },
        }),
        prisma.brand.findUnique({
          where: { id: brand.id },
          select: {
            isActive: true,
            waProvider: true,
            waBaseUrl: true,
            waDeviceId: true,
            waDryRun: true,
          },
        }),
      ]);

      if (!freshMember || !freshMember.isActive || !freshMember.waOptIn) {
        continue;
      }
      if (!freshBrand || !freshBrand.isActive) {
        continue;
      }
      const freshBaseline = freshMember.lastVisitAt ?? freshMember.createdAt;
      if (
        freshBaseline > inactiveCutoff ||
        (freshMember.lastWaSentAt && freshMember.lastWaSentAt >= freshBaseline) ||
        (freshMember.lastWaSentAt && freshMember.lastWaSentAt >= cooldownCutoff)
      ) {
        continue;
      }

      const balance = await getMemberBalance(member.id);

      const result = await sendTemplate(
        member.phone,
        templateName,
        [member.name, String(balance)],
        {
          memberId: member.id,
          brandId: brand.id,
          brandSlug: brand.slug,
          provider: freshBrand.waProvider,
          baseUrl: freshBrand.waBaseUrl,
          deviceId: freshBrand.waDeviceId,
          dryRun: freshBrand.waDryRun,
        }
      );

      if (result.status === "SENT") {
        sent++;
        await prisma.member.update({
          where: { id: member.id },
          data: { lastWaSentAt: new Date() },
        });
      } else if (result.status === "SKIPPED") {
        skipped++;
        await prisma.member.update({
          where: { id: member.id },
          data: { lastWaSentAt: new Date() },
        });
      } else {
        failed++;
      }

      if (i < candidates.length - 1) {
        await sleep(delayMs);
      }
    }

    brandResults.push({
      brandSlug: brand.slug,
      provider,
      dryRun: isEnvDryRun || brand.waDryRun,
      processed: candidates.length,
      sent,
      skipped,
      failed,
    });
  }

  return NextResponse.json({
    ok: true,
    wibHour,
    brands: brandResults,
  });
}

export async function GET(req: NextRequest) {
  return handleComebackCron(req);
}

export async function POST(req: NextRequest) {
  return handleComebackCron(req);
}
