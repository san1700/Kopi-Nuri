import prisma from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { recordAuditLog } from "@/lib/audit";
import { escapeCsv } from "@/lib/csv";
import { formatCsvDateTime, pagedCsv, type CsvExport } from "@/lib/csv-stream";
import { buildLedgerWhere, type GetLedgerParams } from "@/lib/gm-drilldown";
import type { AuthenticatedStaff } from "@/lib/staff-scope";

const TYPE_LABEL = {
  EARN: "Belanja",
  BONUS: "Bonus daftar",
  REDEEM: "Tukar",
  ADJUST: "Koreksi",
} as const;

/**
 * Siapkan ekspor CSV riwayat poin: SEMUA baris yang cocok dengan filter, dibaca bertahap.
 * Nomor HP tidak disertakan untuk Kasir. Setiap ekspor dicatat di AuditLog.
 */
export async function prepareLedgerExport(
  user: AuthenticatedStaff,
  params: GetLedgerParams,
  batchSize = 1000
): Promise<CsvExport> {
  // Baris yang masuk setelah ekspor dimulai tidak ikut, supaya jumlahnya tetap
  const where: Prisma.PointLedgerWhereInput = {
    AND: [buildLedgerWhere(user, params), { createdAt: { lte: new Date() } }],
  };
  const count = await prisma.pointLedger.count({ where });

  await recordAuditLog({
    brandId: user.brandId ?? params.brandId ?? null,
    branchId: user.branchId ?? params.branchId ?? null,
    actorId: user.id,
    action: "LEDGER_EXPORT",
    targetType: "PointLedger",
    targetId: "CSV",
    reason: `Ekspor riwayat poin (${count} baris)`,
    metadata: {
      count,
      types: params.types?.length ? params.types : "ALL",
      shifts: params.shifts?.length ? params.shifts : "ALL",
      startDate: params.startDate ?? null,
      endDate: params.endDate ?? null,
      search: params.search?.trim() || null,
    },
  });

  const withPhone = user.role !== "CASHIER";

  const chunks = pagedCsv({
    batchSize,
    header: [
      "Waktu (WIB)",
      "Outlet",
      "Kode Member",
      "Nama Member",
      ...(withPhone ? ["No HP"] : []),
      "Jenis",
      "Poin",
      "Nominal (Rp)",
      "Shift",
      "Reward",
      "Kode Voucher",
      "Catatan",
      "Petugas",
    ],
    fetchPage: (page) =>
      prisma.pointLedger.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        ...page,
        include: {
          branch: { select: { name: true } },
          member: { select: { code: true, name: true, phone: true } },
          transaction: { select: { amount: true, shift: true } },
          redemption: {
            select: { voucherCode: true, shift: true, reward: { select: { name: true } } },
          },
          createdBy: { select: { name: true } },
        },
      }),
    toRow: (row) => [
      escapeCsv(formatCsvDateTime(row.createdAt)),
      escapeCsv(row.branch.name),
      escapeCsv(row.member.code),
      escapeCsv(row.member.name),
      ...(withPhone ? [escapeCsv(row.member.phone)] : []),
      TYPE_LABEL[row.type],
      row.points,
      row.transaction?.amount ?? "",
      row.transaction?.shift ?? row.redemption?.shift ?? "",
      escapeCsv(row.redemption?.reward.name),
      escapeCsv(row.redemption?.voucherCode),
      escapeCsv(row.note),
      escapeCsv(row.createdBy?.name ?? "Sistem"),
    ],
  });

  return { count, chunks };
}
