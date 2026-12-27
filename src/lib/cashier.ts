import prisma from "@/lib/prisma";
import { formatPhoneDisplay } from "@/lib/phone";
import { getSettingNumber, SETTING_KEYS } from "@/lib/settings";
import {
  resolveBranchScope,
  resolveBrandScope,
  type AuthenticatedStaff,
} from "@/lib/staff-scope";

export interface MemberHit {
  id: string;
  code: string;
  name: string;
  phoneMasked: string;
}

export interface RecentServed {
  id: string;
  kind: "EARN" | "REDEEM";
  memberName: string;
  detail: string;
  points: number;
  at: Date;
}

export interface WaitingVoucher {
  voucherCode: string;
  rewardName: string;
  memberName: string;
  createdAt: Date;
}

export interface CashierRules {
  earnUnit: number;
  earnPoints: number;
  redeemMin: number;
}

function outletScope(user: AuthenticatedStaff) {
  const brandId = resolveBrandScope(user);
  const branchId = resolveBranchScope(user);
  if (!brandId || !branchId) throw new Error("Akses ditolak: akun tidak terikat ke outlet");
  return { brandId, branchId };
}

/** Sisakan 3 digit terakhir: +62 812-••••-•890 */
export function maskPhone(phone: string): string {
  const shown = formatPhoneDisplay(phone);
  let digitsAfter = shown.replace(/\D/g, "").length;
  let index = 0;
  return shown.replace(/\d/g, (d) => {
    index += 1;
    digitsAfter -= 1;
    return index <= 5 || digitsAfter < 3 ? d : "•";
  });
}

/** Cari Member aktif berdasarkan nama, hanya di Brand staf. */
export async function searchMembersByName(
  user: AuthenticatedStaff,
  query: string
): Promise<MemberHit[]> {
  const { brandId } = outletScope(user);
  // Buang % dan _ supaya tidak menjadi wildcard pencarian
  const name = query.replace(/[^\p{L}\p{N}\s'.-]/gu, "").trim().slice(0, 60);
  if (name.length < 3) return [];

  const members = await prisma.member.findMany({
    where: { brandId, isActive: true, name: { contains: name, mode: "insensitive" } },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    take: 5,
    select: { id: true, code: true, name: true, phone: true },
  });
  return members.map(({ phone, ...m }) => ({ ...m, phoneMasked: maskPhone(phone) }));
}

/** Transaksi dan penukaran terakhir di outlet staf. */
export async function queryRecentServed(
  user: AuthenticatedStaff,
  take = 5
): Promise<RecentServed[]> {
  const scope = outletScope(user);
  const [transactions, redemptions] = await Promise.all([
    prisma.transaction.findMany({
      where: { ...scope, isVoided: false },
      orderBy: { createdAt: "desc" },
      take,
      select: {
        id: true,
        amount: true,
        pointsEarned: true,
        createdAt: true,
        member: { select: { name: true } },
      },
    }),
    prisma.redemption.findMany({
      where: { ...scope, status: "USED", usedAt: { not: null } },
      orderBy: { usedAt: "desc" },
      take,
      select: {
        id: true,
        pointsSpent: true,
        usedAt: true,
        member: { select: { name: true } },
        reward: { select: { name: true } },
      },
    }),
  ]);

  return [
    ...transactions.map((t) => ({
      id: t.id,
      kind: "EARN" as const,
      memberName: t.member.name,
      detail: `Rp ${t.amount.toLocaleString("id-ID")}`,
      points: t.pointsEarned,
      at: t.createdAt,
    })),
    ...redemptions.map((r) => ({
      id: r.id,
      kind: "REDEEM" as const,
      memberName: r.member.name,
      detail: r.reward.name,
      points: -r.pointsSpent,
      at: r.usedAt!,
    })),
  ]
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, take);
}

/** Voucher belum dipakai milik Member outlet staf, terbaru dulu. */
export async function queryWaitingVouchers(
  user: AuthenticatedStaff,
  take = 10
): Promise<{ total: number; items: WaitingVoucher[] }> {
  const where = {
    ...outletScope(user),
    status: "UNUSED" as const,
    member: { isActive: true },
  };
  const [total, rows] = await Promise.all([
    prisma.redemption.count({ where }),
    prisma.redemption.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take,
      select: {
        voucherCode: true,
        createdAt: true,
        member: { select: { name: true } },
        reward: { select: { name: true } },
      },
    }),
  ]);
  return {
    total,
    items: rows.map((r) => ({
      voucherCode: r.voucherCode,
      rewardName: r.reward.name,
      memberName: r.member.name,
      createdAt: r.createdAt,
    })),
  };
}

export async function queryCashierRules(user: AuthenticatedStaff): Promise<CashierRules> {
  const { brandId } = outletScope(user);
  const [earnUnit, earnPoints, redeemMin] = await Promise.all([
    getSettingNumber(SETTING_KEYS.EARN_RUPIAH_UNIT, brandId),
    getSettingNumber(SETTING_KEYS.EARN_POINTS_PER_UNIT, brandId),
    getSettingNumber(SETTING_KEYS.REDEEM_MIN_POINTS, brandId),
  ]);
  return { earnUnit, earnPoints, redeemMin };
}
