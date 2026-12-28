import { Shift, VoucherStatus, type Prisma } from "@prisma/client";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { recordAuditLog } from "@/lib/audit";
import { escapeCsv } from "@/lib/csv";
import { formatCsvDateTime, pagedCsv, type CsvExport } from "@/lib/csv-stream";
import { getWibDayBounds } from "@/lib/format";
import {
  resolveBranchScope,
  resolveBrandScope,
  type AuthenticatedStaff,
} from "@/lib/staff-scope";

export const SHIFTS = ["PAGI", "SIANG", "MALAM"] as const satisfies readonly Shift[];

const id = z.string().min(1).max(64);

/** Filter bersama tabel, rekap, dan ekspor Laporan. Daftar kosong berarti semua. */
export const reportFilterSchema = z.object({
  startDate: z.iso.date(),
  endDate: z.iso.date(),
  shifts: z.array(z.enum(Shift)).max(10).optional(),
  search: z.string().max(100).optional(),
  txStatus: z.array(z.enum(["ACTIVE", "VOID"])).max(2).optional(),
  cashierIds: z.array(id).max(100).optional(),
  voucherStatus: z.array(z.enum(VoucherStatus)).max(10).optional(),
  brandId: id.optional(),
  branchId: id.optional(),
  /** Hanya baris terpilih; hak akses outlet tetap berlaku. */
  ids: z.array(id).min(1).max(100).optional(),
});
export type ReportFilter = z.infer<typeof reportFilterSchema>;

export const reportListSchema = reportFilterSchema.extend({
  page: z.number().int().min(1).optional(),
  limit: z.number().int().min(1).max(100).optional(),
  sort: z.enum(["createdAt", "amount"]).optional(),
  dir: z.enum(["asc", "desc"]).optional(),
});
export type ReportListParams = z.infer<typeof reportListSchema>;

function assertManager(user: AuthenticatedStaff) {
  if (user.role !== "GM" && user.role !== "SM") {
    throw new Error("Akses ditolak: hanya GM atau SM yang diizinkan");
  }
}

function scopeAndPeriod(user: AuthenticatedStaff, f: ReportFilter) {
  assertManager(user);
  const brandId = resolveBrandScope(user, f.brandId);
  const branchId = resolveBranchScope(user, f.branchId);
  return {
    ...(brandId ? { brandId } : {}),
    ...(branchId ? { branchId } : {}),
    createdAt: {
      gte: getWibDayBounds(f.startDate).start,
      lte: getWibDayBounds(f.endDate).end,
    },
  };
}

function memberSearch(search: string): Prisma.MemberWhereInput {
  return {
    OR: [
      { name: { contains: search, mode: "insensitive" } },
      { code: { contains: search, mode: "insensitive" } },
      { phone: { contains: search } },
    ],
  };
}

function transactionWhere(
  user: AuthenticatedStaff,
  f: ReportFilter
): Prisma.TransactionWhereInput {
  const search = f.search?.trim();
  return {
    ...scopeAndPeriod(user, f),
    ...(f.shifts?.length ? { shift: { in: f.shifts } } : {}),
    ...(f.cashierIds?.length ? { cashierId: { in: f.cashierIds } } : {}),
    ...(f.txStatus?.length === 1 ? { isVoided: f.txStatus[0] === "VOID" } : {}),
    ...(f.ids ? { id: { in: f.ids } } : {}),
    ...(search ? { member: memberSearch(search) } : {}),
  };
}

function redemptionWhere(
  user: AuthenticatedStaff,
  f: ReportFilter
): Prisma.RedemptionWhereInput {
  const search = f.search?.trim();
  return {
    ...scopeAndPeriod(user, f),
    ...(f.shifts?.length ? { shift: { in: f.shifts } } : {}),
    ...(f.voucherStatus?.length ? { status: { in: f.voucherStatus } } : {}),
    ...(f.ids ? { id: { in: f.ids } } : {}),
    ...(search
      ? {
          OR: [
            { member: memberSearch(search) },
            { voucherCode: { contains: search, mode: "insensitive" as const } },
            { reward: { name: { contains: search, mode: "insensitive" as const } } },
          ],
        }
      : {}),
  };
}

function paging(params: ReportListParams) {
  const page = params.page ?? 1;
  const take = params.limit ?? 15;
  return { page, take, skip: (page - 1) * take };
}

export async function queryTransactionList(
  user: AuthenticatedStaff,
  params: ReportListParams
) {
  const { page, take, skip } = paging(params);
  const where = transactionWhere(user, params);
  const dir = params.dir ?? "desc";
  const [totalCount, items] = await Promise.all([
    prisma.transaction.count({ where }),
    prisma.transaction.findMany({
      where,
      orderBy: [{ [params.sort ?? "createdAt"]: dir }, { id: dir }],
      skip,
      take,
      select: {
        id: true,
        shift: true,
        amount: true,
        pointsEarned: true,
        isVoided: true,
        voidedAt: true,
        voidReason: true,
        createdAt: true,
        member: { select: { code: true, name: true, phone: true } },
        cashier: { select: { name: true } },
        voidedBy: { select: { name: true } },
        branch: { select: { name: true } },
      },
    }),
  ]);
  return { items, totalCount, totalPages: Math.ceil(totalCount / take), page };
}

export async function queryRedemptionList(
  user: AuthenticatedStaff,
  params: ReportListParams
) {
  const { page, take, skip } = paging(params);
  const where = redemptionWhere(user, params);
  const dir = params.dir ?? "desc";
  const [totalCount, items] = await Promise.all([
    prisma.redemption.count({ where }),
    prisma.redemption.findMany({
      where,
      orderBy: [{ createdAt: dir }, { id: dir }],
      skip,
      take,
      select: {
        id: true,
        voucherCode: true,
        pointsSpent: true,
        status: true,
        shift: true,
        createdAt: true,
        usedAt: true,
        cancelledAt: true,
        cancelReason: true,
        member: { select: { code: true, name: true, phone: true } },
        reward: { select: { name: true } },
        usedBy: { select: { name: true } },
        cancelledBy: { select: { name: true } },
        branch: { select: { name: true } },
        items: { select: { slot: true, reward: { select: { name: true } } } },
      },
    }),
  ]);
  return { items, totalCount, totalPages: Math.ceil(totalCount / take), page };
}

export type ReportTransaction = Awaited<
  ReturnType<typeof queryTransactionList>
>["items"][number];
export type ReportRedemption = Awaited<
  ReturnType<typeof queryRedemptionList>
>["items"][number];

export interface RewardUsage {
  rewardId: string;
  name: string;
  category: string | null;
  singleCount: number;
  bundleCount: number;
  totalCount: number;
  byShift: Record<Shift, number>;
}

/**
 * Rekap satu periode penuh, tanpa void dan pembatalan. Kartu per shift tidak ikut
 * filter shift supaya ketiganya bisa dibandingkan; pemakaian item ikut.
 */
export async function queryReportSummary(user: AuthenticatedStaff, f: ReportFilter) {
  const scope = scopeAndPeriod(user, f);
  const activeRedemption: Prisma.RedemptionWhereInput = {
    ...scope,
    status: { not: "CANCELLED" },
  };
  const inShift: Prisma.RedemptionWhereInput = {
    ...activeRedemption,
    ...(f.shifts?.length ? { shift: { in: f.shifts } } : {}),
  };

  const [txGroups, redemptionGroups, singles, bundleItems, cashiers] = await Promise.all([
    prisma.transaction.groupBy({
      by: ["shift"],
      where: { ...scope, isVoided: false },
      _count: true,
      _sum: { amount: true, pointsEarned: true },
    }),
    prisma.redemption.groupBy({
      by: ["shift"],
      where: activeRedemption,
      _count: true,
      _sum: { pointsSpent: true },
    }),
    prisma.redemption.groupBy({
      by: ["rewardId", "shift"],
      where: {
        AND: [
          inShift,
          { OR: [{ reward: { kind: { not: "BUNDLE" } } }, { items: { none: {} } }] },
        ],
      },
      _count: true,
    }),
    prisma.redemptionItem.findMany({
      where: { redemption: { ...inShift, reward: { kind: "BUNDLE" } } },
      select: { rewardId: true, redemption: { select: { shift: true } } },
    }),
    prisma.user.findMany({
      where: { transactions: { some: scope } },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);

  const usage = new Map<string, RewardUsage>();
  function add(
    rewardId: string,
    shift: Shift | null,
    field: "singleCount" | "bundleCount",
    n: number
  ) {
    let entry = usage.get(rewardId);
    if (!entry) {
      entry = {
        rewardId,
        name: "",
        category: null,
        singleCount: 0,
        bundleCount: 0,
        totalCount: 0,
        byShift: { PAGI: 0, SIANG: 0, MALAM: 0 },
      };
      usage.set(rewardId, entry);
    }
    entry[field] += n;
    entry.totalCount += n;
    if (shift) entry.byShift[shift] += n;
  }
  for (const row of singles) add(row.rewardId, row.shift, "singleCount", row._count);
  for (const row of bundleItems) add(row.rewardId, row.redemption.shift, "bundleCount", 1);

  const rewards = await prisma.reward.findMany({
    where: { id: { in: [...usage.keys()] } },
    select: { id: true, name: true, category: true },
  });
  for (const reward of rewards) {
    Object.assign(usage.get(reward.id)!, { name: reward.name, category: reward.category });
  }

  return {
    transactions: SHIFTS.map((shift) => {
      const g = txGroups.find((x) => x.shift === shift);
      return {
        shift,
        count: g?._count ?? 0,
        amount: g?._sum.amount ?? 0,
        points: g?._sum.pointsEarned ?? 0,
      };
    }),
    /** `shift: null` = voucher yang belum dipakai, jadi belum punya shift. */
    redemptions: [...SHIFTS, null].map((shift) => {
      const g = redemptionGroups.find((x) => x.shift === shift);
      return { shift, count: g?._count ?? 0, points: g?._sum.pointsSpent ?? 0 };
    }),
    rewardUsage: [...usage.values()].sort(
      (a, b) => b.totalCount - a.totalCount || a.name.localeCompare(b.name)
    ),
    cashiers,
  };
}
export type ReportSummary = Awaited<ReturnType<typeof queryReportSummary>>;

async function auditExport(
  user: AuthenticatedStaff,
  f: ReportFilter,
  what: { action: string; targetType: string; label: string; count: number }
) {
  await recordAuditLog({
    brandId: user.brandId ?? f.brandId ?? null,
    branchId: user.branchId ?? f.branchId ?? null,
    actorId: user.id,
    action: what.action,
    targetType: what.targetType,
    targetId: "CSV",
    reason: `Ekspor ${what.label} (${what.count} baris)`,
    metadata: {
      count: what.count,
      startDate: f.startDate,
      endDate: f.endDate,
      shifts: f.shifts?.length ? f.shifts : "ALL",
      search: f.search?.trim() || null,
      selectedOnly: Boolean(f.ids),
    },
  });
}

export async function prepareTransactionExport(
  user: AuthenticatedStaff,
  f: ReportFilter,
  batchSize?: number
): Promise<CsvExport> {
  // Baris yang masuk setelah ekspor dimulai tidak ikut, supaya jumlahnya tetap
  const where: Prisma.TransactionWhereInput = {
    AND: [transactionWhere(user, f), { createdAt: { lte: new Date() } }],
  };
  const count = await prisma.transaction.count({ where });
  await auditExport(user, f, {
    action: "TRANSACTION_EXPORT",
    targetType: "Transaction",
    label: "transaksi",
    count,
  });

  const recap = Object.fromEntries(
    SHIFTS.map((s) => [s, { count: 0, amount: 0, points: 0 }])
  ) as Record<Shift, { count: number; amount: number; points: number }>;

  const chunks = pagedCsv({
    batchSize,
    header: [
      "Waktu (WIB)",
      "Outlet",
      "Shift",
      "Kode Member",
      "Nama Member",
      "No HP",
      "Kasir",
      "Nominal (Rp)",
      "Poin Didapat",
      "Status",
      "Alasan Void",
    ],
    fetchPage: (page) =>
      prisma.transaction.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        ...page,
        include: {
          branch: { select: { name: true } },
          member: { select: { code: true, name: true, phone: true } },
          cashier: { select: { name: true } },
        },
      }),
    toRow: (tx) => {
      if (!tx.isVoided) {
        recap[tx.shift].count += 1;
        recap[tx.shift].amount += tx.amount;
        recap[tx.shift].points += tx.pointsEarned;
      }
      return [
        escapeCsv(formatCsvDateTime(tx.createdAt)),
        escapeCsv(tx.branch.name),
        tx.shift,
        escapeCsv(tx.member.code),
        escapeCsv(tx.member.name),
        escapeCsv(tx.member.phone),
        escapeCsv(tx.cashier.name),
        tx.amount,
        tx.pointsEarned,
        tx.isVoided ? "VOID" : "AKTIF",
        escapeCsv(tx.voidReason),
      ];
    },
    footer: () => [
      "",
      "RINGKASAN PER SHIFT,,,",
      "Shift,Jumlah Transaksi,Total Omzet (Rp),Total Poin",
      ...SHIFTS.map((s) => `${s},${recap[s].count},${recap[s].amount},${recap[s].points}`),
    ],
  });
  return { count, chunks };
}

const VOUCHER_STATUS_LABEL: Record<VoucherStatus, string> = {
  UNUSED: "BELUM DIPAKAI",
  USED: "SELESAI",
  CANCELLED: "DIBATALKAN",
};

export async function prepareRedemptionExport(
  user: AuthenticatedStaff,
  f: ReportFilter,
  batchSize?: number
): Promise<CsvExport> {
  const where: Prisma.RedemptionWhereInput = {
    AND: [redemptionWhere(user, f), { createdAt: { lte: new Date() } }],
  };
  const count = await prisma.redemption.count({ where });
  await auditExport(user, f, {
    action: "REDEMPTION_EXPORT",
    targetType: "Redemption",
    label: "penukaran",
    count,
  });

  const chunks = pagedCsv({
    batchSize,
    header: [
      "Waktu (WIB)",
      "Outlet",
      "Shift",
      "Kode Member",
      "Nama Member",
      "No HP",
      "Reward",
      "Isi Paket",
      "Kode Voucher",
      "Poin Dipakai",
      "Status",
      "Petugas",
      "Alasan Batal",
    ],
    fetchPage: (page) =>
      prisma.redemption.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        ...page,
        include: {
          branch: { select: { name: true } },
          member: { select: { code: true, name: true, phone: true } },
          reward: { select: { name: true } },
          usedBy: { select: { name: true } },
          items: { select: { reward: { select: { name: true } } } },
        },
      }),
    toRow: (r) => [
      escapeCsv(formatCsvDateTime(r.createdAt)),
      escapeCsv(r.branch.name),
      r.shift ?? "",
      escapeCsv(r.member.code),
      escapeCsv(r.member.name),
      escapeCsv(r.member.phone),
      escapeCsv(r.reward.name),
      escapeCsv(r.items.map((it) => it.reward.name).join(" + ")),
      escapeCsv(r.voucherCode),
      r.pointsSpent,
      VOUCHER_STATUS_LABEL[r.status],
      escapeCsv(r.usedBy?.name),
      escapeCsv(r.cancelReason),
    ],
  });
  return { count, chunks };
}
