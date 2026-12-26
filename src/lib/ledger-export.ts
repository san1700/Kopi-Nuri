import prisma from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { recordAuditLog } from "@/lib/audit";
import { escapeCsv } from "@/lib/csv";
import { buildLedgerWhere, type GetLedgerParams } from "@/lib/gm-drilldown";
import type { AuthenticatedStaff } from "@/lib/staff-scope";

const TYPE_LABEL = {
  EARN: "Belanja",
  BONUS: "Bonus daftar",
  REDEEM: "Tukar",
  ADJUST: "Koreksi",
} as const;

const wibDateTime = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

/**
 * Siapkan ekspor CSV riwayat poin: SEMUA baris yang cocok dengan filter, dibaca bertahap.
 * Nomor HP tidak disertakan untuk Kasir. Setiap ekspor dicatat di AuditLog.
 */
export async function prepareLedgerExport(
  user: AuthenticatedStaff,
  params: GetLedgerParams,
  batchSize = 1000
): Promise<{ count: number; chunks: AsyncGenerator<string> }> {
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
      startDate: params.startDate ?? null,
      endDate: params.endDate ?? null,
      search: params.search?.trim() || null,
    },
  });

  const withPhone = user.role !== "CASHIER";

  async function* chunks() {
    yield "\uFEFF" +
      [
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
      ].join(",") +
      "\r\n";

    let cursor: string | undefined;
    while (true) {
      const rows = await prisma.pointLedger.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: batchSize,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        include: {
          branch: { select: { name: true } },
          member: { select: { code: true, name: true, phone: true } },
          transaction: { select: { amount: true, shift: true } },
          redemption: {
            select: { voucherCode: true, shift: true, reward: { select: { name: true } } },
          },
          createdBy: { select: { name: true } },
        },
      });
      if (rows.length === 0) return;

      yield rows
        .map(
          (row) =>
            [
              escapeCsv(wibDateTime.format(row.createdAt)),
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
            ].join(",") + "\r\n"
        )
        .join("");

      if (rows.length < batchSize) return;
      cursor = rows[rows.length - 1].id;
    }
  }

  return { count, chunks: chunks() };
}
