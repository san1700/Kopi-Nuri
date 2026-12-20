import { randomInt } from "crypto";
import prisma from "@/lib/prisma";
import { getSettingNumber, SETTING_KEYS } from "@/lib/settings";
import { recordAuditLog } from "@/lib/audit";
import { getWibDayBounds, toWibDateString } from "@/lib/format";
import { RewardCategory, RewardKind, Shift } from "@prisma/client";
import QRCode from "qrcode";

// Karakter tidak ambigu untuk voucher code (tanpa O, 0, I, 1)
export const UNAMBIGUOUS_CHARS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

const REQUIRED_BUNDLE_SLOTS: RewardCategory[] = ["DRINK", "SNACK", "FOOD"];

/**
 * Ambil awal hari ini (00:00:00 WIB) sebagai UTC Date
 */
export function getWibTodayStart(): Date {
  return getWibDayBounds(toWibDateString(new Date())).start;
}

/**
 * Hitung jumlah penukaran aktif (tidak dibatalkan) member pada hari ini (WIB), scoped per brand
 */
export async function getMemberTodayRedemptionStatus(
  memberId: string,
  brandId?: string
) {
  const resolvedBrandId =
    brandId ??
    (
      await prisma.member.findUnique({
        where: { id: memberId },
        select: { brandId: true },
      })
    )?.brandId;

  const todayStart = getWibTodayStart();
  const [todayCount, rawDailyLimit] = await Promise.all([
    prisma.redemption.count({
      where: {
        memberId,
        createdAt: { gte: todayStart },
        status: { not: "CANCELLED" },
      },
    }),
    resolvedBrandId
      ? getSettingNumber(SETTING_KEYS.REDEEM_DAILY_LIMIT, resolvedBrandId).catch(
          () => 0
        )
      : Promise.resolve(0),
  ]);

  const dailyLimit =
    Number.isFinite(rawDailyLimit) && rawDailyLimit > 0 ? rawDailyLimit : 0;

  return {
    todayCount,
    dailyLimit,
    limitReached: dailyLimit > 0 && todayCount >= dailyLimit,
  };
}

/**
 * Generate voucher code: <prefix>XXXXXX (6 karakter unik dan tidak ambigu)
 */
export function generateVoucherCode(prefix = "KN-"): string {
  let result = prefix;
  for (let i = 0; i < 6; i++) {
    const randomIndex = randomInt(0, UNAMBIGUOUS_CHARS.length);
    result += UNAMBIGUOUS_CHARS[randomIndex];
  }
  return result;
}

type RedemptionTx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

async function allocateUniqueVoucherCode(
  tx: RedemptionTx,
  prefix = "KN-"
): Promise<string> {
  for (let attempts = 0; attempts < 10; attempts++) {
    const candidate = generateVoucherCode(prefix);
    const existing = await tx.redemption.findUnique({
      where: { voucherCode: candidate },
      select: { id: true },
    });
    if (!existing) return candidate;
  }
  throw new Error("Gagal mengalokasikan kode voucher unik. Silakan coba lagi.");
}

async function validateBundleSelections(
  tx: RedemptionTx,
  brandId: string,
  bundleSelections?: BundleSelectionInput[]
) {
  const selections = bundleSelections ?? [];
  if (selections.length !== 3) {
    throw new Error(
      "Paket wajib memilih tepat 3 item (1 Minuman, 1 Snack, dan 1 Makanan)."
    );
  }

  const seenSlots = new Set<RewardCategory>();
  for (const sel of selections) {
    if (!REQUIRED_BUNDLE_SLOTS.includes(sel.slot)) {
      throw new Error(`Kategori slot paket tidak valid: ${sel.slot}`);
    }
    if (seenSlots.has(sel.slot)) {
      throw new Error(`Slot ${sel.slot} dipilih lebih dari satu kali.`);
    }
    seenSlots.add(sel.slot);
  }

  for (const reqSlot of REQUIRED_BUNDLE_SLOTS) {
    if (!seenSlots.has(reqSlot)) {
      throw new Error(`Pilihan slot ${reqSlot} belum diisi.`);
    }
  }

  const selectedIds = selections.map((s) => s.rewardId);
  const selectedRewards = await tx.reward.findMany({
    where: { id: { in: selectedIds } },
  });
  const rewardMap = new Map(selectedRewards.map((r) => [r.id, r]));

  const chosenItemsToCreate: Array<{
    rewardId: string;
    slot: RewardCategory;
    name: string;
  }> = [];
  const stockItemsToDecrement: Array<{ id: string; name: string }> = [];

  for (const sel of selections) {
    const item = rewardMap.get(sel.rewardId);
    if (!item) {
      throw new Error("Item pilihan paket tidak ditemukan.");
    }
    if (item.brandId !== brandId) {
      throw new Error(`Item pilihan "${item.name}" bukan milik brand ini.`);
    }
    if (!item.isActive) {
      throw new Error(`Item pilihan "${item.name}" sedang nonaktif.`);
    }
    if (!item.isBundleOption) {
      throw new Error(`Item "${item.name}" tidak termasuk daftar pilihan paket.`);
    }
    if (item.category !== sel.slot) {
      throw new Error(`Item "${item.name}" bukan kategori ${sel.slot}.`);
    }

    if (item.stock !== null) {
      if (item.stock <= 0) {
        throw new Error(`Stok item paket "${item.name}" telah habis.`);
      }
      stockItemsToDecrement.push({ id: item.id, name: item.name });
    }

    chosenItemsToCreate.push({
      rewardId: item.id,
      slot: sel.slot,
      name: item.name,
    });
  }

  return { chosenItemsToCreate, stockItemsToDecrement };
}

/**
 * Generate QR code kecil untuk voucher
 */
export async function generateVoucherQrDataUrl(code: string): Promise<string> {
  return await QRCode.toDataURL(code.trim().toUpperCase(), {
    errorCorrectionLevel: "M",
    margin: 3,
    width: 200,
    color: {
      dark: "#000000",
      light: "#FFFFFF",
    },
  });
}

export interface BundleSelectionInput {
  slot: RewardCategory;
  rewardId: string;
}

export interface ExecuteRedeemParams {
  memberId: string;
  rewardId: string;
  actorId?: string;
  actorBranchId?: string | null;
  shift?: Shift;
  bundleSelections?: BundleSelectionInput[];
}

/**
 * Logika Inti Penukaran Reward (Transactional & Atomic, scoped per Brand & Outlet)
 */
export async function executeRedeemReward(params: ExecuteRedeemParams) {
  const { memberId, rewardId, actorId, shift, bundleSelections } = params;
  const todayStart = getWibTodayStart();

  const result = await prisma.$transaction(
    async (tx) => {
      // Kunci baris member untuk mencegah race condition saldo negatif antar 2 tab kasir
      await tx.$executeRaw`SELECT id FROM "Member" WHERE id = ${memberId} FOR UPDATE`;

      // 1. Cek Member, Staf, Reward, dan Saldo secara paralel (1 roundtrip)
      const [member, actor, reward, balanceAgg] = await Promise.all([
        tx.member.findUnique({
          where: { id: memberId },
          select: {
            id: true,
            name: true,
            code: true,
            brandId: true,
            branchId: true,
            isActive: true,
          },
        }),
        actorId
          ? tx.user.findUnique({
              where: { id: actorId },
              select: {
                id: true,
                role: true,
                isActive: true,
                brandId: true,
                branchId: true,
              },
            })
          : Promise.resolve(null),
        tx.reward.findUnique({
          where: { id: rewardId },
        }),
        tx.pointLedger.aggregate({
          where: { memberId },
          _sum: { points: true },
        }),
      ]);

      if (!member) throw new Error("Member tidak ditemukan");
      if (!member.isActive) throw new Error("Member sedang nonaktif");

      // Tentukan outlet penukaran & validasi kewenangan brand/outlet (tolak GM)
      let txBranchId = params.actorBranchId || member.branchId;
      if (actorId) {
        if (!actor || !actor.isActive) {
          throw new Error("Akun staf tidak valid atau sedang nonaktif");
        }
        if (actor.role === "GM" || (actor.role !== "SM" && actor.role !== "CASHIER")) {
          throw new Error(
            "Akses ditolak: role GM tidak diperbolehkan melakukan penukaran reward"
          );
        }
        if (!actor.branchId || !actor.brandId) {
          throw new Error("Akun staf belum terikat ke outlet");
        }
        if (params.actorBranchId && actor.branchId !== params.actorBranchId) {
          throw new Error("Akses ditolak: Anda tidak dapat menukar reward di outlet lain");
        }
        if (actor.brandId !== member.brandId) {
          throw new Error("Member bukan milik brand outlet Anda");
        }
        txBranchId = actor.branchId;
      }

      // 2. Validasi outlet + baca Setting brand secara paralel (1 roundtrip)
      const [branch, redeemMinPoints, redeemDailyLimit] = await Promise.all([
        tx.branch.findUnique({
          where: { id: txBranchId },
          select: { id: true, brandId: true },
        }),
        getSettingNumber(SETTING_KEYS.REDEEM_MIN_POINTS, member.brandId, tx).catch(
          () => 100
        ),
        getSettingNumber(SETTING_KEYS.REDEEM_DAILY_LIMIT, member.brandId, tx).catch(
          () => 0
        ),
      ]);
      if (!branch || branch.brandId !== member.brandId) {
        throw new Error("Outlet penukaran tidak sesuai dengan brand member");
      }

      const hasDailyLimit =
        Number.isFinite(redeemDailyLimit) && redeemDailyLimit > 0;

      if (hasDailyLimit) {
        const todayCount = await tx.redemption.count({
          where: {
            memberId,
            createdAt: { gte: todayStart },
            status: { not: "CANCELLED" },
          },
        });
        if (todayCount >= redeemDailyLimit) {
          throw new Error(
            `Batas penukaran harian tercapai (${todayCount}/${redeemDailyLimit} kali hari ini). Silakan coba lagi besok.`
          );
        }
      }

      // 3. Cek Saldo
      const currentBalance = balanceAgg._sum.points ?? 0;

      if (currentBalance < redeemMinPoints) {
        throw new Error(
          `Minimal saldo untuk penukaran adalah ${redeemMinPoints} poin (saldo member saat ini: ${currentBalance} poin)`
        );
      }

      // 4. Validasi Reward utama (harus milik brand yang sama)
      if (!reward) throw new Error("Reward tidak ditemukan");
      if (reward.brandId !== member.brandId) {
        throw new Error("Reward ini bukan milik brand member");
      }
      if (!reward.isActive) throw new Error("Reward ini sedang tidak aktif");
      if (reward.kind === "SINGLE" && !reward.isRedeemableAlone) {
        throw new Error(
          "Item ini hanya bisa ditukar sebagai bagian dari Paket 1000 Poin"
        );
      }

      // Validasi kecukupan poin (ambil dari Reward.pointsCost)
      if (currentBalance < reward.pointsCost) {
        const shortage = reward.pointsCost - currentBalance;
        throw new Error(
          `Saldo poin tidak mencukupi untuk reward ini (kurang ${shortage} poin)`
        );
      }

      // 5. Validasi berdasarkan jenis reward (SINGLE | BUNDLE | MERCH)
      const chosenItemsToCreate: Array<{
        rewardId: string;
        slot: RewardCategory;
        name: string;
      }> = [];

      if (reward.kind === "BUNDLE") {
        const validated = await validateBundleSelections(
          tx,
          member.brandId,
          bundleSelections
        );
        chosenItemsToCreate.push(...validated.chosenItemsToCreate);

        if (validated.stockItemsToDecrement.length > 0) {
          const results = await Promise.all(
            validated.stockItemsToDecrement.map((it) =>
              tx.reward.updateMany({
                where: { id: it.id, stock: { gt: 0 } },
                data: { stock: { decrement: 1 } },
              })
            )
          );
          results.forEach((dec, idx) => {
            if (dec.count === 0) {
              throw new Error(
                `Stok item paket "${validated.stockItemsToDecrement[idx].name}" telah habis.`
              );
            }
          });
        }
      } else if (reward.kind === "MERCH") {
        // Merchandise cek stok per outlet dulu jika ada, fallback ke Reward.stock
        const outletStock = await tx.branchRewardStock.findUnique({
          where: { branchId_rewardId: { branchId: txBranchId, rewardId } },
        });

        if (outletStock) {
          const dec = await tx.branchRewardStock.updateMany({
            where: { id: outletStock.id, stock: { gt: 0 } },
            data: { stock: { decrement: 1 } },
          });
          if (dec.count === 0) {
            throw new Error(
              `Stok outlet untuk merchandise "${reward.name}" telah habis`
            );
          }
        } else {
          if (reward.stock === null) {
            throw new Error(
              `Merchandise "${reward.name}" harus memiliki batas stok.`
            );
          }
          const dec = await tx.reward.updateMany({
            where: { id: rewardId, stock: { gt: 0 } },
            data: { stock: { decrement: 1 } },
          });
          if (dec.count === 0) {
            throw new Error(`Stok untuk reward "${reward.name}" telah habis`);
          }
        }
      } else if (reward.stock !== null) {
        const dec = await tx.reward.updateMany({
          where: { id: rewardId, stock: { gt: 0 } },
          data: { stock: { decrement: 1 } },
        });
        if (dec.count === 0) {
          throw new Error(`Stok untuk reward "${reward.name}" telah habis`);
        }
      }

      // 6. Generate Voucher Code Unik
      const voucherCode = await allocateUniqueVoucherCode(tx, "KN-");

      const now = new Date();

      // 7. Buat Redemption
      const redemption = await tx.redemption.create({
        data: {
          brandId: member.brandId,
          branchId: txBranchId,
          memberId,
          rewardId,
          pointsSpent: reward.pointsCost,
          voucherCode,
          status: "USED",
          shift: shift ?? null,
          usedAt: now,
          usedById: actorId ?? null,
          createdAt: now,
          ...(chosenItemsToCreate.length > 0
            ? {
                items: {
                  create: chosenItemsToCreate.map((it) => ({
                    rewardId: it.rewardId,
                    slot: it.slot,
                  })),
                },
              }
            : {}),
        },
        include: {
          reward: true,
          member: true,
          items: {
            include: {
              reward: { select: { id: true, name: true, category: true } },
            },
          },
        },
      });

      const noteText =
        chosenItemsToCreate.length > 0
          ? `Penukaran paket ${reward.name}: ${chosenItemsToCreate
              .map((i) => i.name)
              .join(", ")}`
          : `Penukaran reward: ${reward.name}`;

      // 8. Buat PointLedger tipe REDEEM bernilai negatif
      await tx.pointLedger.create({
        data: {
          brandId: member.brandId,
          branchId: txBranchId,
          memberId,
          points: -reward.pointsCost,
          type: "REDEEM",
          redemptionId: redemption.id,
          createdById: actorId,
          note: noteText,
          createdAt: now,
        },
      });

      // 9. Validasi Akhir: Pastikan saldo TIDAK PERNAH negatif
      const finalBalanceAgg = await tx.pointLedger.aggregate({
        where: { memberId },
        _sum: { points: true },
      });
      const finalBalance = finalBalanceAgg._sum.points ?? 0;

      if (finalBalance < 0) {
        throw new Error(
          `Penukaran ditolak: Saldo poin tidak boleh menjadi negatif (saldo akhir: ${finalBalance})`
        );
      }

      return {
        redemption,
        newBalance: finalBalance,
      };
    },
    {
      maxWait: 15000,
      timeout: 45000,
    }
  );

  const qrDataUrl = await generateVoucherQrDataUrl(result.redemption.voucherCode);

  return {
    redemption: result.redemption,
    newBalance: result.newBalance,
    qrDataUrl,
  };
}

export interface CreateMemberVoucherParams {
  memberId: string;
  rewardId: string;
  bundleSelections?: BundleSelectionInput[];
}

/**
 * Pembuatan Voucher Mandiri oleh Member (status UNUSED, memotong poin di PointLedger secara atomik,
 * dan tidak memotong stok outlet sampai kasir melakukan ACC di outlet tujuan).
 */
export async function createMemberVoucher(params: CreateMemberVoucherParams) {
  const { memberId, rewardId, bundleSelections } = params;
  const todayStart = getWibTodayStart();

  const result = await prisma.$transaction(
    async (tx) => {
      // Kunci baris member untuk mencegah race condition double-click / saldo negatif
      await tx.$executeRaw`SELECT id FROM "Member" WHERE id = ${memberId} FOR UPDATE`;

      const [member, reward, balanceAgg] = await Promise.all([
        tx.member.findUnique({
          where: { id: memberId },
          select: {
            id: true,
            name: true,
            code: true,
            brandId: true,
            branchId: true,
            isActive: true,
          },
        }),
        tx.reward.findUnique({ where: { id: rewardId } }),
        tx.pointLedger.aggregate({
          where: { memberId },
          _sum: { points: true },
        }),
      ]);

      if (!member) throw new Error("Member tidak ditemukan");
      if (!member.isActive) throw new Error("Member sedang nonaktif");

      const [branch, redeemMinPoints, redeemDailyLimit] = await Promise.all([
        tx.branch.findUnique({
          where: { id: member.branchId },
          select: { id: true, brandId: true, isActive: true },
        }),
        getSettingNumber(SETTING_KEYS.REDEEM_MIN_POINTS, member.brandId, tx).catch(
          () => 100
        ),
        getSettingNumber(SETTING_KEYS.REDEEM_DAILY_LIMIT, member.brandId, tx).catch(
          () => 0
        ),
      ]);

      if (!branch || branch.brandId !== member.brandId) {
        throw new Error("Outlet terdaftar tidak sesuai dengan brand member");
      }
      if (!branch.isActive) {
        throw new Error("Outlet terdaftar sedang nonaktif");
      }

      if (Number.isFinite(redeemDailyLimit) && redeemDailyLimit > 0) {
        const todayCount = await tx.redemption.count({
          where: {
            memberId,
            createdAt: { gte: todayStart },
            status: { not: "CANCELLED" },
          },
        });
        if (todayCount >= redeemDailyLimit) {
          throw new Error(
            `Batas pembuatan voucher harian tercapai (${todayCount}/${redeemDailyLimit} kali hari ini). Silakan coba lagi besok.`
          );
        }
      }

      const currentBalance = balanceAgg._sum.points ?? 0;
      if (currentBalance < redeemMinPoints) {
        throw new Error(
          `Minimal saldo untuk penukaran adalah ${redeemMinPoints} poin (saldo Anda saat ini: ${currentBalance} poin)`
        );
      }

      if (!reward) throw new Error("Reward tidak ditemukan");
      if (reward.brandId !== member.brandId) {
        throw new Error("Reward ini bukan milik brand Anda");
      }
      if (!reward.isActive) throw new Error("Reward ini sedang tidak aktif");
      if (reward.kind === "SINGLE" && !reward.isRedeemableAlone) {
        throw new Error(
          "Item ini hanya bisa dipilih sebagai bagian dari Paket 1000 Poin"
        );
      }

      if (currentBalance < reward.pointsCost) {
        const shortage = reward.pointsCost - currentBalance;
        throw new Error(
          `Saldo poin tidak mencukupi untuk reward ini (kurang ${shortage} poin)`
        );
      }

      let chosenItemsToCreate: Array<{
        rewardId: string;
        slot: RewardCategory;
        name: string;
      }> = [];

      if (reward.kind === "BUNDLE") {
        const validated = await validateBundleSelections(
          tx,
          member.brandId,
          bundleSelections
        );
        chosenItemsToCreate = validated.chosenItemsToCreate;
      } else if (reward.kind !== "MERCH" && reward.stock !== null && reward.stock <= 0) {
        throw new Error(`Stok untuk reward "${reward.name}" telah habis`);
      }

      const voucherCode = await allocateUniqueVoucherCode(tx, "VCR-");
      const now = new Date();

      const redemption = await tx.redemption.create({
        data: {
          brandId: member.brandId,
          branchId: member.branchId,
          memberId,
          rewardId,
          pointsSpent: reward.pointsCost,
          voucherCode,
          status: "UNUSED",
          shift: null,
          usedAt: null,
          usedById: null,
          createdAt: now,
          ...(chosenItemsToCreate.length > 0
            ? {
                items: {
                  create: chosenItemsToCreate.map((it) => ({
                    rewardId: it.rewardId,
                    slot: it.slot,
                  })),
                },
              }
            : {}),
        },
        include: {
          reward: true,
          member: true,
          items: {
            include: {
              reward: { select: { id: true, name: true, category: true } },
            },
          },
        },
      });

      const noteText =
        chosenItemsToCreate.length > 0
          ? `Voucher paket ${reward.name}: ${chosenItemsToCreate
              .map((i) => i.name)
              .join(", ")}`
          : `Voucher reward: ${reward.name}`;

      await tx.pointLedger.create({
        data: {
          brandId: member.brandId,
          branchId: member.branchId,
          memberId,
          points: -reward.pointsCost,
          type: "REDEEM",
          redemptionId: redemption.id,
          createdById: null,
          note: noteText,
          createdAt: now,
        },
      });

      const finalBalanceAgg = await tx.pointLedger.aggregate({
        where: { memberId },
        _sum: { points: true },
      });
      const finalBalance = finalBalanceAgg._sum.points ?? 0;

      if (finalBalance < 0) {
        throw new Error(
          `Pembuatan voucher ditolak: Saldo poin tidak boleh menjadi negatif (saldo akhir: ${finalBalance})`
        );
      }

      return {
        redemption,
        newBalance: finalBalance,
      };
    },
    {
      maxWait: 15000,
      timeout: 45000,
    }
  );

  const qrDataUrl = await generateVoucherQrDataUrl(result.redemption.voucherCode);

  return {
    redemption: result.redemption,
    newBalance: result.newBalance,
    qrDataUrl,
  };
}

export interface CancelMemberVoucherParams {
  memberId: string;
  redemptionId: string;
}

/**
 * Pembatalan mandiri Voucher berstatus UNUSED oleh Member.
 * Mengubah status menjadi CANCELLED dan mengembalikan poin lewat entri ADJUST kompensasi di PointLedger.
 */
export async function cancelMemberVoucher(params: CancelMemberVoucherParams) {
  const { memberId, redemptionId } = params;

  return await prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT id FROM "Member" WHERE id = ${memberId} FOR UPDATE`;
      await tx.$executeRaw`SELECT id FROM "Redemption" WHERE id = ${redemptionId} FOR UPDATE`;

      const [member, redemption] = await Promise.all([
        tx.member.findUnique({
          where: { id: memberId },
          select: { id: true, isActive: true },
        }),
        tx.redemption.findUnique({
          where: { id: redemptionId },
          include: {
            reward: { select: { id: true, name: true } },
          },
        }),
      ]);

      if (!member || !member.isActive) {
        throw new Error("Akun member tidak ditemukan atau sedang nonaktif");
      }
      if (!redemption) {
        throw new Error("Voucher tidak ditemukan");
      }
      if (redemption.memberId !== memberId) {
        throw new Error("Akses ditolak: Voucher ini bukan milik Anda");
      }
      if (redemption.status === "CANCELLED") {
        throw new Error("Voucher ini sudah dibatalkan sebelumnya");
      }
      if (redemption.status !== "UNUSED") {
        throw new Error(
          "Voucher yang sudah digunakan di kasir tidak dapat dibatalkan sendiri"
        );
      }

      const now = new Date();

      const [updated] = await Promise.all([
        tx.redemption.update({
          where: { id: redemption.id },
          data: {
            status: "CANCELLED",
            cancelledAt: now,
            cancelledById: null,
            cancelReason: "Dibatalkan oleh member",
          },
        }),
        tx.pointLedger.create({
          data: {
            brandId: redemption.brandId,
            branchId: redemption.branchId,
            memberId: redemption.memberId,
            points: redemption.pointsSpent,
            type: "ADJUST",
            createdById: null,
            note: `Pembatalan voucher mandiri ${redemption.voucherCode} (${redemption.reward.name})`,
            createdAt: now,
          },
        }),
      ]);

      const balanceAgg = await tx.pointLedger.aggregate({
        where: { memberId: redemption.memberId },
        _sum: { points: true },
      });

      return {
        success: true as const,
        redemption: updated,
        newBalance: balanceAgg._sum.points ?? 0,
      };
    },
    { maxWait: 10000, timeout: 20000 }
  );
}

export interface ExecuteCancelRedemptionParams {
  redemptionId: string;
  actorId: string;
  reason: string;
  actorBranchId?: string | null;
}

/**
 * Pembatalan Penukaran oleh Kasir/SM (Alasan Wajib) + Catat AuditLog
 */
export async function executeCancelRedemption(
  params: ExecuteCancelRedemptionParams
) {
  const reason = params.reason.trim();
  if (reason.length < 3) {
    throw new Error("Alasan pembatalan wajib diisi (minimal 3 karakter)");
  }

  return await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT id FROM "Redemption" WHERE id = ${params.redemptionId} FOR UPDATE`;

    const [actor, redemption] = await Promise.all([
      tx.user.findUnique({
        where: { id: params.actorId },
        select: {
          id: true,
          role: true,
          isActive: true,
          brandId: true,
          branchId: true,
        },
      }),
      tx.redemption.findUnique({
        where: { id: params.redemptionId },
        include: {
          reward: true,
          items: { include: { reward: true } },
        },
      }),
    ]);

    if (!actor || !actor.isActive || (actor.role !== "SM" && actor.role !== "CASHIER")) {
      throw new Error(
        "Akses ditolak: pembatalan penukaran hanya diperbolehkan untuk Kasir atau Store Manager (SM) outlet yang aktif"
      );
    }

    if (!actor.branchId) {
      throw new Error("Akses ditolak: akun staf tidak terikat ke outlet");
    }

    if (!redemption) {
      throw new Error("Data penukaran tidak ditemukan");
    }

    if (
      redemption.branchId !== actor.branchId ||
      (params.actorBranchId && redemption.branchId !== params.actorBranchId)
    ) {
      throw new Error(
        "Akses ditolak: Anda hanya dapat membatalkan penukaran outlet sendiri"
      );
    }

    if (redemption.status === "CANCELLED") {
      throw new Error("Penukaran ini sudah dibatalkan sebelumnya");
    }

    if (redemption.status === "UNUSED") {
      throw new Error(
        "Voucher berstatus UNUSED belum ditukar di kasir dan belum memotong stok; pembatalan dilakukan oleh member sendiri."
      );
    }

    const now = new Date();

    // Cek apakah MERCH memakai BranchRewardStock outlet
    const outletStock =
      redemption.reward.kind === "MERCH"
        ? await tx.branchRewardStock.findUnique({
            where: {
              branchId_rewardId: {
                branchId: redemption.branchId,
                rewardId: redemption.rewardId,
              },
            },
          })
        : null;

    // Jalankan update redemption, pengembalian stok, PointLedger pembalik, dan AuditLog paralel
    const [updated] = await Promise.all([
      tx.redemption.update({
        where: { id: redemption.id },
        data: {
          status: "CANCELLED",
          cancelledAt: now,
          cancelledById: params.actorId,
          cancelReason: reason,
        },
      }),
      outletStock
        ? tx.branchRewardStock.update({
            where: { id: outletStock.id },
            data: { stock: { increment: 1 } },
          })
        : redemption.reward.stock !== null
        ? tx.reward.update({
            where: { id: redemption.rewardId },
            data: { stock: { increment: 1 } },
          })
        : Promise.resolve(),
      ...redemption.items
        .filter((item) => item.reward.stock !== null)
        .map((item) =>
          tx.reward.update({
            where: { id: item.rewardId },
            data: { stock: { increment: 1 } },
          })
        ),
      tx.pointLedger.create({
        data: {
          brandId: redemption.brandId,
          branchId: redemption.branchId,
          memberId: redemption.memberId,
          points: redemption.pointsSpent,
          type: "ADJUST",
          createdById: params.actorId,
          note: `Pembatalan penukaran ${redemption.voucherCode} (${redemption.reward.name}): ${reason}`,
          createdAt: now,
        },
      }),
      recordAuditLog(
        {
          brandId: redemption.brandId,
          branchId: redemption.branchId,
          actorId: params.actorId,
          action: "REDEMPTION_CANCEL",
          targetType: "Redemption",
          targetId: redemption.id,
          reason,
          metadata: {
            voucherCode: redemption.voucherCode,
            rewardName: redemption.reward.name,
            pointsRestored: redemption.pointsSpent,
            actorRole: actor.role,
          },
        },
        tx
      ),
    ]);

    return { success: true, redemption: updated };
  }, { maxWait: 10000, timeout: 20000 });
}

export interface VoucherOutletStockStatus {
  branchId: string | null;
  availableStock: number | null;
  source: "OUTLET" | "GLOBAL" | "UNLIMITED";
  isAvailable: boolean;
  insufficientReason: string | null;
}

type StockReader = Pick<typeof prisma, "branchRewardStock">;

interface VoucherStockTarget {
  rewardId: string;
  reward: {
    name: string;
    kind: RewardKind;
    stock: number | null;
  };
  items: Array<{
    reward: {
      name: string;
      stock: number | null;
    };
  }>;
}

/**
 * Pemeriksa ketersediaan stok outlet terpadu untuk voucher (digunakan bersama oleh
 * getVoucherDetailByCode dan executeValidateVoucher). Untuk MERCH wajib mengecek
 * BranchRewardStock pada targetBranchId tanpa fallback ke Reward.stock global.
 */
async function checkVoucherOutletStock(
  db: StockReader,
  voucher: VoucherStockTarget,
  targetBranchId: string | null
): Promise<{
  outletStock: VoucherOutletStockStatus;
  branchRewardStockId: string | null;
}> {
  if (voucher.reward.kind === "MERCH") {
    const branchStock = targetBranchId
      ? await db.branchRewardStock.findUnique({
          where: {
            branchId_rewardId: {
              branchId: targetBranchId,
              rewardId: voucher.rewardId,
            },
          },
          select: { id: true, stock: true },
        })
      : null;

    const availableStock = branchStock?.stock ?? 0;
    const isAvailable = availableStock > 0;
    return {
      branchRewardStockId: branchStock?.id ?? null,
      outletStock: {
        branchId: targetBranchId,
        availableStock,
        source: "OUTLET",
        isAvailable,
        insufficientReason: isAvailable
          ? null
          : branchStock
            ? `Stok outlet untuk merchandise "${voucher.reward.name}" telah habis.`
            : `Stok outlet untuk merchandise "${voucher.reward.name}" belum tersedia (habis).`,
      },
    };
  }

  if (voucher.reward.kind === "BUNDLE") {
    const outItems = voucher.items.filter(
      (it) => it.reward.stock !== null && it.reward.stock <= 0
    );
    return {
      branchRewardStockId: null,
      outletStock:
        outItems.length > 0
          ? {
              branchId: targetBranchId,
              availableStock: 0,
              source: "GLOBAL",
              isAvailable: false,
              insufficientReason: `Stok item paket "${outItems
                .map((it) => it.reward.name)
                .join(", ")}" telah habis.`,
            }
          : {
              branchId: targetBranchId,
              availableStock: null,
              source: "UNLIMITED",
              isAvailable: true,
              insufficientReason: null,
            },
    };
  }

  if (voucher.reward.stock !== null) {
    const isAvailable = voucher.reward.stock > 0;
    return {
      branchRewardStockId: null,
      outletStock: {
        branchId: targetBranchId,
        availableStock: voucher.reward.stock,
        source: "GLOBAL",
        isAvailable,
        insufficientReason: isAvailable
          ? null
          : `Stok untuk reward "${voucher.reward.name}" telah habis.`,
      },
    };
  }

  return {
    branchRewardStockId: null,
    outletStock: {
      branchId: targetBranchId,
      availableStock: null,
      source: "UNLIMITED",
      isAvailable: true,
      insufficientReason: null,
    },
  };
}

/**
 * Cari detail voucher berdasarkan kode (dengan opsi filter brand & pengecekan stok outlet)
 */
export async function getVoucherDetailByCode(
  voucherCode: string,
  options?: { brandId?: string | null; branchId?: string | null }
) {
  const cleanCode = voucherCode.trim().toUpperCase();
  if (!cleanCode) {
    return { success: false, error: "Harap masukkan kode voucher" };
  }

  const voucher = await prisma.redemption.findUnique({
    where: { voucherCode: cleanCode },
    include: {
      member: {
        select: {
          id: true,
          code: true,
          name: true,
          phone: true,
          isActive: true,
        },
      },
      branch: {
        select: {
          id: true,
          name: true,
        },
      },
      reward: {
        select: {
          id: true,
          name: true,
          description: true,
          pointsCost: true,
          kind: true,
          stock: true,
          category: true,
        },
      },
      items: {
        include: {
          reward: {
            select: {
              id: true,
              name: true,
              category: true,
              stock: true,
            },
          },
        },
      },
      usedBy: {
        select: {
          id: true,
          name: true,
        },
      },
      cancelledBy: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  });

  if (!voucher) {
    return {
      success: false,
      error: `Voucher dengan kode "${cleanCode}" tidak ditemukan`,
    };
  }

  if (!voucher.member.isActive) {
    return {
      success: false,
      error: "Member pemilik voucher ini sedang dinonaktifkan",
    };
  }

  if (options?.brandId && voucher.brandId !== options.brandId) {
    return {
      success: false,
      error: "Voucher bukan milik brand outlet Anda",
    };
  }

  const targetBranchId = options?.branchId ?? null;
  const { outletStock } = await checkVoucherOutletStock(
    prisma,
    voucher,
    targetBranchId
  );

  const qrDataUrl = await generateVoucherQrDataUrl(voucher.voucherCode);

  return {
    success: true,
    voucher: {
      ...voucher,
      outletStock,
      qrDataUrl,
    },
  };
}

export interface ExecuteValidateVoucherParams {
  voucherCode: string;
  actorId: string;
  actorBrandId?: string | null;
  actorBranchId?: string | null;
  shift?: Shift;
}

/**
 * Validasi dan ACC Voucher oleh Kasir/SM di Outlet penukaran (USED + potong stok outlet secara atomik)
 */
export async function executeValidateVoucher(
  params: ExecuteValidateVoucherParams
) {
  const cleanCode = params.voucherCode.trim().toUpperCase();
  if (!cleanCode) {
    throw new Error("Harap masukkan kode voucher");
  }
  if (!params.actorId) {
    throw new Error("Akun staf tidak valid");
  }

  return await prisma.$transaction(
    async (tx) => {
      // Kunci baris Redemption berdasarkan voucherCode untuk mencegah ACC ganda paralel
      await tx.$executeRaw`SELECT id FROM "Redemption" WHERE "voucherCode" = ${cleanCode} FOR UPDATE`;

      const [actor, voucher] = await Promise.all([
        tx.user.findUnique({
          where: { id: params.actorId },
          select: {
            id: true,
            role: true,
            isActive: true,
            brandId: true,
            branchId: true,
          },
        }),
        tx.redemption.findUnique({
          where: { voucherCode: cleanCode },
          include: {
            member: { select: { id: true, isActive: true } },
            usedBy: { select: { name: true } },
            reward: true,
            items: {
              include: {
                reward: true,
              },
            },
          },
        }),
      ]);

      if (!actor || !actor.isActive) {
        throw new Error("Akun staf tidak valid atau sedang nonaktif");
      }
      if (actor.role === "GM" || (actor.role !== "SM" && actor.role !== "CASHIER")) {
        throw new Error(
          "Akses ditolak: role GM tidak diperbolehkan memvalidasi voucher"
        );
      }
      if (!actor.brandId || !actor.branchId) {
        throw new Error("Akun staf belum terikat ke outlet");
      }
      if (params.actorBrandId && actor.brandId !== params.actorBrandId) {
        throw new Error("Akses ditolak: Brand staf tidak sesuai");
      }
      if (params.actorBranchId && actor.branchId !== params.actorBranchId) {
        throw new Error(
          "Akses ditolak: Anda tidak dapat memvalidasi voucher di outlet lain"
        );
      }

      if (!voucher) {
        throw new Error(`Voucher dengan kode "${cleanCode}" tidak ditemukan`);
      }

      if (!voucher.member.isActive) {
        throw new Error("Member pemilik voucher ini sedang dinonaktifkan");
      }

      if (voucher.brandId !== actor.brandId) {
        throw new Error("Akses ditolak: Voucher bukan milik brand outlet Anda");
      }

      if (voucher.status === "CANCELLED") {
        throw new Error(
          `Voucher "${cleanCode}" (${voucher.reward.name}) telah DIBATALKAN dan tidak dapat digunakan.`
        );
      }

      if (voucher.status === "USED") {
        const formattedDate = voucher.usedAt
          ? new Date(voucher.usedAt).toLocaleString("id-ID", {
              timeZone: "Asia/Jakarta",
            })
          : "sebelumnya";
        throw new Error(
          `Voucher "${cleanCode}" (${voucher.reward.name}) SUDAH DIGUNAKAN pada ${formattedDate} oleh ${
            voucher.usedBy?.name || "Kasir"
          }. Voucher tidak dapat dipakai lagi!`
        );
      }

      const targetBranchId = actor.branchId;
      const targetBranch = await tx.branch.findUnique({
        where: { id: targetBranchId },
        select: { id: true, brandId: true, isActive: true },
      });
      if (!targetBranch || targetBranch.brandId !== voucher.brandId) {
        throw new Error("Outlet penukaran tidak sesuai dengan brand voucher");
      }
      if (!targetBranch.isActive) {
        throw new Error("Outlet penukaran sedang nonaktif");
      }

      // Validasi & kurangi stok outlet / reward sesuai jenis reward
      const { outletStock, branchRewardStockId } = await checkVoucherOutletStock(
        tx,
        voucher,
        targetBranchId
      );
      if (!outletStock.isAvailable) {
        throw new Error(
          outletStock.insufficientReason ??
            `Stok untuk reward "${voucher.reward.name}" telah habis`
        );
      }

      if (voucher.reward.kind === "MERCH") {
        const dec = await tx.branchRewardStock.updateMany({
          where: { id: branchRewardStockId!, stock: { gt: 0 } },
          data: { stock: { decrement: 1 } },
        });
        if (dec.count === 0) {
          throw new Error(
            `Stok outlet untuk merchandise "${voucher.reward.name}" telah habis`
          );
        }
      } else if (voucher.reward.kind === "BUNDLE") {
        const limitedItems = voucher.items.filter((it) => it.reward.stock !== null);
        if (limitedItems.length > 0) {
          const results = await Promise.all(
            limitedItems.map((it) =>
              tx.reward.updateMany({
                where: { id: it.rewardId, stock: { gt: 0 } },
                data: { stock: { decrement: 1 } },
              })
            )
          );
          results.forEach((dec, idx) => {
            if (dec.count === 0) {
              throw new Error(
                `Stok item paket "${limitedItems[idx].reward.name}" telah habis.`
              );
            }
          });
        }
      } else if (voucher.reward.stock !== null) {
        const dec = await tx.reward.updateMany({
          where: { id: voucher.rewardId, stock: { gt: 0 } },
          data: { stock: { decrement: 1 } },
        });
        if (dec.count === 0) {
          throw new Error(`Stok untuk reward "${voucher.reward.name}" telah habis`);
        }
      }

      const now = new Date();
      const updated = await tx.redemption.update({
        where: { id: voucher.id },
        data: {
          status: "USED",
          branchId: targetBranchId,
          usedAt: now,
          usedById: actor.id,
          shift: params.shift ?? null,
        },
        include: {
          member: {
            select: { id: true, code: true, name: true, phone: true },
          },
          branch: {
            select: { id: true, name: true },
          },
          reward: {
            select: {
              id: true,
              name: true,
              description: true,
              pointsCost: true,
              kind: true,
            },
          },
          items: {
            include: {
              reward: { select: { id: true, name: true, category: true } },
            },
          },
          usedBy: {
            select: { id: true, name: true },
          },
        },
      });

      return {
        success: true,
        voucher: updated,
      };
    },
    { maxWait: 10000, timeout: 20000 }
  );
}
