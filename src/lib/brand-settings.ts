import prisma from "@/lib/prisma";
import { recordAuditLog } from "@/lib/audit";
import { settingLabel, settingValue, type SettingChange } from "@/lib/brand-settings-fields";
import { TOTAL_EARNED_LEDGER_WHERE, resolveLevelFromThresholds } from "@/lib/points";
import { SETTING_KEYS, getAllSettings } from "@/lib/settings";

const LEVEL_RANK = { Silver: 0, Gold: 1, Platinum: 2 } as const;

/** Nilai lama dan baru untuk pengaturan yang benar-benar berubah. */
export function diffSettings(
  current: Record<string, string>,
  next: Record<string, string | number>
): SettingChange[] {
  return Object.entries(next)
    .map(([key, value]) => ({ key, from: current[key] ?? "", to: String(value) }))
    .filter((c) => c.from !== c.to);
}

/** Perubahan yang akan terjadi, termasuk jumlah member yang naik atau turun level. */
export async function previewBrandSettings(
  brandId: string,
  next: Record<string, string | number>
) {
  const current = await getAllSettings(brandId);
  const changes = diffSettings(current, next);
  let up = 0;
  let down = 0;
  if (
    changes.some(
      (c) => c.key === SETTING_KEYS.LEVEL_GOLD_MIN || c.key === SETTING_KEYS.LEVEL_PLATINUM_MIN
    )
  ) {
    const thresholds = (map: Record<string, string | number>) => ({
      goldMin: Number(map[SETTING_KEYS.LEVEL_GOLD_MIN]),
      platinumMin: Number(map[SETTING_KEYS.LEVEL_PLATINUM_MIN]),
    });
    const before = thresholds(current);
    const after = thresholds({ ...current, ...next });
    // Member tanpa mutasi selalu Silver, jadi tidak perlu dihitung
    const totals = await prisma.pointLedger.groupBy({
      by: ["memberId"],
      where: { brandId, ...TOTAL_EARNED_LEDGER_WHERE },
      _sum: { points: true },
    });
    for (const { _sum } of totals) {
      const total = _sum.points ?? 0;
      const move =
        LEVEL_RANK[resolveLevelFromThresholds(total, after)] -
        LEVEL_RANK[resolveLevelFromThresholds(total, before)];
      if (move > 0) up += 1;
      if (move < 0) down += 1;
    }
  }
  return { changes, up, down };
}

/** Simpan pengaturan satu Brand; nilai lama dan baru ikut tercatat di log audit. */
export async function saveBrandSettings(params: {
  actorId: string;
  brandId: string;
  /** Awal kalimat di log audit, misalnya "Ubah aturan poin". */
  title: string;
  values: Record<string, string | number>;
}) {
  const { actorId, brandId, title, values } = params;
  return prisma.$transaction(async (tx) => {
    const actor = await tx.user.findUnique({
      where: { id: actorId },
      select: { isActive: true, role: true },
    });
    if (!actor || !actor.isActive || actor.role !== "GM") {
      throw new Error("Akses ditolak: akun GM tidak aktif");
    }
    const brand = await tx.brand.findUnique({ where: { id: brandId }, select: { name: true } });
    if (!brand) throw new Error("Brand tidak ditemukan");

    const changes = diffSettings(await getAllSettings(brandId, tx), values);
    if (changes.length === 0) return changes;

    for (const { key, to } of changes) {
      await tx.setting.upsert({
        where: { brandId_key: { brandId, key } },
        update: { value: to },
        create: { brandId, key, value: to },
      });
    }
    await recordAuditLog(
      {
        brandId,
        actorId,
        action: "SETTING_UPDATE",
        targetType: "Brand",
        targetId: brandId,
        reason: `${title} ${brand.name}: ${changes
          .map((c) => `${settingLabel(c.key)} ${settingValue(c.from)} → ${settingValue(c.to)}`)
          .join("; ")}`,
        metadata: { changes: changes.map((c) => ({ ...c })) },
      },
      tx
    );
    return changes;
  });
}
