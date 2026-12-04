import prisma from "@/lib/prisma";
import { getSettingNumber, SETTING_KEYS } from "@/lib/settings";
import { RewardCategory, Shift } from "@prisma/client";
import QRCode from "qrcode";

// Karakter tidak ambigu untuk voucher code (tanpa O, 0, I, 1)
export const UNAMBIGUOUS_CHARS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

const REQUIRED_BUNDLE_SLOTS: RewardCategory[] = ["DRINK", "SNACK", "FOOD"];

/**
 * Ambil awal hari ini (00:00:00 WIB) sebagai UTC Date
 */
export function getWibTodayStart(): Date {
  const wibDateStr = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const [y, m, d] = wibDateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 0, 0, 0) - 7 * 60 * 60 * 1000);
}

/**
 * Hitung jumlah penukaran aktif (tidak dibatalkan) member pada hari ini (WIB)
 */
export async function getMemberTodayRedemptionStatus(memberId: string) {
  const todayStart = getWibTodayStart();
  const [todayCount, rawDailyLimit] = await Promise.all([
    prisma.redemption.count({
      where: {
        memberId,
        createdAt: { gte: todayStart },
        status: { not: "CANCELLED" },
      },
    }),
    getSettingNumber(SETTING_KEYS.REDEEM_DAILY_LIMIT).catch(() => 0),
  ]);

  // Nilai <= 0 atau tidak valid berarti tanpa batas harian
  const dailyLimit =
    Number.isFinite(rawDailyLimit) && rawDailyLimit > 0 ? rawDailyLimit : 0;

  return {
    todayCount,
    dailyLimit,
    limitReached: dailyLimit > 0 && todayCount >= dailyLimit,
  };
}

/**
 * Generate voucher code: KN-XXXXXX (6 karakter unik dan tidak ambigu)
 */
export function generateVoucherCode(): string {
  let result = "KN-";
  for (let i = 0; i < 6; i++) {
    const randomIndex = Math.floor(Math.random() * UNAMBIGUOUS_CHARS.length);
    result += UNAMBIGUOUS_CHARS[randomIndex];
  }
  return result;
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
  shift?: Shift;
  bundleSelections?: BundleSelectionInput[];
}

/**
 * Logika Inti Penukaran Reward (Transactional & Atomic)
 * - Mengunci baris Member (FOR UPDATE) agar aman dari 2 kasir bersamaan
 * - Validasi batas penukaran harian (Setting: redeem_daily_limit)
 * - Cek saldo ulang di dalam transaksi & minimal penukaran (Setting: redeem_min_points)
 * - SINGLE: validasi item aktif dan decrement stok jika terbatas
 * - BUNDLE: validasi tepat 3 slot (DRINK, SNACK, FOOD), semua aktif & isBundleOption=true
 * - MERCH: validasi stok > 0 dan decrement atomik
 * - Langsung menandai Redemption USED + menerbitkan voucher & ledger REDEEM negatif
 */
export async function executeRedeemReward(params: ExecuteRedeemParams) {
  const { memberId, rewardId, actorId, shift, bundleSelections } = params;

  const [redeemMinPoints, redeemDailyLimit] = await Promise.all([
    getSettingNumber(SETTING_KEYS.REDEEM_MIN_POINTS).catch(() => 100),
    getSettingNumber(SETTING_KEYS.REDEEM_DAILY_LIMIT).catch(() => 0),
  ]);

  const hasDailyLimit = Number.isFinite(redeemDailyLimit) && redeemDailyLimit > 0;
  const todayStart = getWibTodayStart();

  const result = await prisma.$transaction(
    async (tx) => {
      // Kunci baris member untuk mencegah race condition saldo negatif antar 2 tab kasir
      await tx.$executeRaw`SELECT id FROM "Member" WHERE id = ${memberId} FOR UPDATE`;

      // 1. Cek Member
      const member = await tx.member.findUnique({
        where: { id: memberId },
        select: { id: true, name: true, code: true, isActive: true },
      });

      if (!member) throw new Error("Member tidak ditemukan");
      if (!member.isActive) throw new Error("Member sedang nonaktif");

      // 2. Cek batas penukaran harian (lewati sepenuhnya jika redeem_daily_limit <= 0 atau tidak ada)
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

      // 3. Cek Saldo Ulang di dalam transaksi
      const balanceAgg = await tx.pointLedger.aggregate({
        where: { memberId },
        _sum: { points: true },
      });
      const currentBalance = balanceAgg._sum.points ?? 0;

      if (currentBalance < redeemMinPoints) {
        throw new Error(
          `Minimal saldo untuk penukaran adalah ${redeemMinPoints} poin (saldo member saat ini: ${currentBalance} poin)`
        );
      }

      // 4. Cek Reward utama
      const reward = await tx.reward.findUnique({
        where: { id: rewardId },
      });

      if (!reward) throw new Error("Reward tidak ditemukan");
      if (!reward.isActive) throw new Error("Reward ini sedang tidak aktif");
      if (reward.kind === "SINGLE" && !reward.isRedeemableAlone) {
        throw new Error(
          "Item ini hanya bisa ditukar sebagai bagian dari Paket 1000 Poin"
        );
      }

      // Validasi kecukupan poin (ambil dari Reward.pointsCost, tidak di-hardcode)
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

        for (const sel of selections) {
          const item = rewardMap.get(sel.rewardId);
          if (!item) {
            throw new Error("Item pilihan paket tidak ditemukan.");
          }
          if (!item.isActive) {
            throw new Error(`Item pilihan "${item.name}" sedang nonaktif.`);
          }
          if (!item.isBundleOption) {
            throw new Error(
              `Item "${item.name}" tidak termasuk daftar pilihan paket.`
            );
          }
          if (item.category !== sel.slot) {
            throw new Error(
              `Item "${item.name}" bukan kategori ${sel.slot}.`
            );
          }

          if (item.stock !== null) {
            const dec = await tx.reward.updateMany({
              where: { id: item.id, stock: { gt: 0 } },
              data: { stock: { decrement: 1 } },
            });
            if (dec.count === 0) {
              throw new Error(`Stok item paket "${item.name}" telah habis.`);
            }
          }

          chosenItemsToCreate.push({
            rewardId: item.id,
            slot: sel.slot,
            name: item.name,
          });
        }
      } else {
        // SINGLE atau MERCH: validasi stok jika terbatas (MERCH wajib punya stok > 0)
        if (reward.kind === "MERCH" && reward.stock === null) {
          throw new Error(
            `Merchandise "${reward.name}" harus memiliki batas stok.`
          );
        }

        if (reward.stock !== null) {
          const dec = await tx.reward.updateMany({
            where: { id: rewardId, stock: { gt: 0 } },
            data: { stock: { decrement: 1 } },
          });
          if (dec.count === 0) {
            throw new Error(`Stok untuk reward "${reward.name}" telah habis`);
          }
        }
      }

      // 6. Generate Voucher Code Unik
      let voucherCode = "";
      let attempts = 0;
      while (attempts < 10) {
        attempts++;
        const candidate = generateVoucherCode();
        const existing = await tx.redemption.findUnique({
          where: { voucherCode: candidate },
        });
        if (!existing) {
          voucherCode = candidate;
          break;
        }
      }

      if (!voucherCode) {
        throw new Error("Gagal mengalokasikan kode voucher unik. Silakan coba lagi.");
      }

      const now = new Date();

      // 7. Buat Redemption (langsung USED karena diserahkan saat transaksi penukaran)
      const redemption = await tx.redemption.create({
        data: {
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
      timeout: 15000,
    }
  );

  const qrDataUrl = await generateVoucherQrDataUrl(result.redemption.voucherCode);

  return {
    redemption: result.redemption,
    newBalance: result.newBalance,
    qrDataUrl,
  };
}

export interface ExecuteCancelRedemptionParams {
  redemptionId: string;
  actorId: string;
  reason: string;
}

/**
 * Pembatalan Penukaran oleh ADMIN (Alasan Wajib)
 * - Tidak pernah mengedit/menghapus entri ledger lama
 * - Membuat entri PointLedger baru tipe ADJUST bernilai positif (+pointsSpent)
 * - Mengembalikan stok reward / item paket jika memiliki batas stok
 * - Menandai Redemption berstatus CANCELLED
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

    const redemption = await tx.redemption.findUnique({
      where: { id: params.redemptionId },
      include: {
        reward: true,
        items: { include: { reward: true } },
      },
    });

    if (!redemption) {
      throw new Error("Data penukaran tidak ditemukan");
    }

    if (redemption.status === "CANCELLED") {
      throw new Error("Penukaran ini sudah dibatalkan sebelumnya");
    }

    const now = new Date();

    // 1. Tandai Redemption dibatalkan
    const updated = await tx.redemption.update({
      where: { id: redemption.id },
      data: {
        status: "CANCELLED",
        cancelledAt: now,
        cancelledById: params.actorId,
        cancelReason: reason,
      },
    });

    // 2. Kembalikan stok jika reward utama atau item paket memiliki stok terbatas
    if (redemption.reward.stock !== null) {
      await tx.reward.update({
        where: { id: redemption.rewardId },
        data: { stock: { increment: 1 } },
      });
    }

    for (const item of redemption.items) {
      if (item.reward.stock !== null) {
        await tx.reward.update({
          where: { id: item.rewardId },
          data: { stock: { increment: 1 } },
        });
      }
    }

    // 3. Buat entri PointLedger pembalik (ADJUST positif)
    await tx.pointLedger.create({
      data: {
        memberId: redemption.memberId,
        points: redemption.pointsSpent,
        type: "ADJUST",
        createdById: params.actorId,
        note: `Pembatalan penukaran ${redemption.voucherCode} (${redemption.reward.name}): ${reason}`,
        createdAt: now,
      },
    });

    return { success: true, redemption: updated };
  });
}

/**
 * Cari detail voucher berdasarkan kode
 */
export async function getVoucherDetailByCode(voucherCode: string) {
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
        },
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
          reward: {
            select: {
              id: true,
              name: true,
              category: true,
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

  const qrDataUrl = await generateVoucherQrDataUrl(voucher.voucherCode);

  return {
    success: true,
    voucher: {
      ...voucher,
      qrDataUrl,
    },
  };
}

export interface ExecuteValidateVoucherParams {
  voucherCode: string;
  actorId?: string;
}

/**
 * Validasi dan tandai voucher USED
 * Tolak jika sudah USED atau CANCELLED
 */
export async function executeValidateVoucher(params: ExecuteValidateVoucherParams) {
  const cleanCode = params.voucherCode.trim().toUpperCase();

  return await prisma.$transaction(async (tx) => {
    const voucher = await tx.redemption.findUnique({
      where: { voucherCode: cleanCode },
      include: {
        usedBy: { select: { name: true } },
        reward: { select: { name: true } },
      },
    });

    if (!voucher) {
      throw new Error(`Voucher dengan kode "${cleanCode}" tidak ditemukan`);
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

    const now = new Date();
    const updated = await tx.redemption.update({
      where: { id: voucher.id },
      data: {
        status: "USED",
        usedAt: now,
        usedById: params.actorId,
      },
    });

    return {
      success: true,
      voucher: updated,
    };
  });
}
