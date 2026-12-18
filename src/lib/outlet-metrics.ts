import prisma from "@/lib/prisma";

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

export const REPEAT_VISIT_DAILY_TARGET = 5;

export type RepeatVisitAlertStatus = "RED" | "YELLOW" | "GREEN";

export interface DailyRepeatVisitSummary {
  date: string;
  count: number;
  target: number;
  status: RepeatVisitAlertStatus;
  label: string;
}

export interface OutletDailyRepeatVisitsResult {
  branchId: string;
  from: string;
  to: string;
  target: number;
  days: DailyRepeatVisitSummary[];
  greenDaysCount: number;
  totalRepeatVisits: number;
}

export interface RepeatVisitTransactionInput {
  memberId: string;
  createdAt: Date;
  memberCreatedAt: Date;
}

/**
 * Konversi Date/string menjadi tanggal kalender Asia/Jakarta (YYYY-MM-DD).
 */
export function toWibDateString(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  const wib = new Date(d.getTime() + WIB_OFFSET_MS);
  const y = wib.getUTCFullYear();
  const m = String(wib.getUTCMonth() + 1).padStart(2, "0");
  const day = String(wib.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Rentang UTC start/end untuk satu tanggal kalender WIB (00:00:00.000 - 23:59:59.999 WIB).
 */
export function getWibDayBounds(dateStr: string): { start: Date; end: Date } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw new Error(`Format tanggal WIB tidak valid: ${dateStr}`);
  }
  const [y, m, d] = dateStr.split("-").map(Number);
  const start = new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0) - WIB_OFFSET_MS);
  const end = new Date(Date.UTC(y, m - 1, d, 23, 59, 59, 999) - WIB_OFFSET_MS);
  return { start, end };
}

/**
 * Daftar tanggal YYYY-MM-DD inklusif dari fromStr sampai toStr.
 */
export function enumerateWibDates(fromStr: string, toStr: string): string[] {
  if (fromStr > toStr) return [];
  const [fy, fm, fd] = fromStr.split("-").map(Number);
  const [ty, tm, td] = toStr.split("-").map(Number);
  const cur = new Date(Date.UTC(fy, fm - 1, fd));
  const end = new Date(Date.UTC(ty, tm - 1, td));
  const dates: string[] = [];

  while (cur.getTime() <= end.getTime()) {
    const y = cur.getUTCFullYear();
    const m = String(cur.getUTCMonth() + 1).padStart(2, "0");
    const d = String(cur.getUTCDate()).padStart(2, "0");
    dates.push(`${y}-${m}-${d}`);
    cur.setUTCDate(cur.getUTCDate() + 1);
  }

  return dates;
}

/**
 * Klasifikasi status peringatan target harian kunjungan ulang (Merah 0-2, Kuning 3-4, Hijau >=5).
 */
export function classifyRepeatVisitAlert(count: number): RepeatVisitAlertStatus {
  const safe = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  if (safe >= REPEAT_VISIT_DAILY_TARGET) return "GREEN";
  if (safe >= 3) return "YELLOW";
  return "RED";
}

export function getRepeatAlertLabel(status: RepeatVisitAlertStatus): string {
  switch (status) {
    case "GREEN":
      return "Hijau";
    case "YELLOW":
      return "Kuning";
    case "RED":
      return "Merah";
  }
}

/**
 * Hitung jumlah member unik yang melakukan kunjungan ulang per tanggal WIB.
 * Kunjungan ulang = transaksi non-void pada tanggal WIB di mana member sudah terdaftar
 * atau memiliki transaksi non-void sebelum tanggal tersebut (tidak menghitung hari pertama daftar).
 */
export function computeDailyRepeatVisitsFromTransactions(
  transactions: RepeatVisitTransactionInput[],
  priorTxDateByMember?: Map<string, string>
): Map<string, number> {
  const earliestDateByMember = new Map<string, string>(priorTxDateByMember);

  for (const tx of transactions) {
    const txDate = toWibDateString(tx.createdAt);
    const existing = earliestDateByMember.get(tx.memberId);
    if (!existing || txDate < existing) {
      earliestDateByMember.set(tx.memberId, txDate);
    }
  }

  const returningMembersByDate = new Map<string, Set<string>>();

  for (const tx of transactions) {
    const txDate = toWibDateString(tx.createdAt);
    const regDate = toWibDateString(tx.memberCreatedAt);
    const earliestTxDate = earliestDateByMember.get(tx.memberId);

    const isReturningMember =
      regDate < txDate || (earliestTxDate !== undefined && earliestTxDate < txDate);

    if (!isReturningMember) continue;

    let set = returningMembersByDate.get(txDate);
    if (!set) {
      set = new Set<string>();
      returningMembersByDate.set(txDate, set);
    }
    set.add(tx.memberId);
  }

  const counts = new Map<string, number>();
  for (const [date, set] of returningMembersByDate.entries()) {
    counts.set(date, set.size);
  }
  return counts;
}

/**
 * Ambil ringkasan kunjungan ulang harian untuk satu outlet pada rentang tanggal WIB [from, to].
 */
export async function getOutletDailyRepeatVisits(params: {
  branchId: string;
  from: string;
  to: string;
}): Promise<OutletDailyRepeatVisitsResult> {
  const { branchId, from, to } = params;
  const { start } = getWibDayBounds(from);
  const { end } = getWibDayBounds(to);

  const transactions = await prisma.transaction.findMany({
    where: {
      branchId,
      isVoided: false,
      createdAt: { gte: start, lte: end },
    },
    select: {
      memberId: true,
      createdAt: true,
      member: { select: { createdAt: true } },
    },
  });

  // Cek transaksi non-void sebelum `from` hanya untuk member yang baru tercatat >= `from`
  const candidateMemberIds = Array.from(
    new Set(
      transactions
        .filter((tx) => toWibDateString(tx.member.createdAt) >= from)
        .map((tx) => tx.memberId)
    )
  );

  const priorTxDateByMember = new Map<string, string>();
  if (candidateMemberIds.length > 0) {
    const priorGroups = await prisma.transaction.groupBy({
      by: ["memberId"],
      where: {
        branchId,
        isVoided: false,
        memberId: { in: candidateMemberIds },
        createdAt: { lt: start },
      },
      _min: { createdAt: true },
    });

    for (const g of priorGroups) {
      if (g._min.createdAt) {
        priorTxDateByMember.set(g.memberId, toWibDateString(g._min.createdAt));
      }
    }
  }

  const countsByDate = computeDailyRepeatVisitsFromTransactions(
    transactions.map((tx) => ({
      memberId: tx.memberId,
      createdAt: tx.createdAt,
      memberCreatedAt: tx.member.createdAt,
    })),
    priorTxDateByMember
  );

  const dates = enumerateWibDates(from, to);
  const days: DailyRepeatVisitSummary[] = dates.map((date) => {
    const count = countsByDate.get(date) ?? 0;
    const status = classifyRepeatVisitAlert(count);
    return {
      date,
      count,
      target: REPEAT_VISIT_DAILY_TARGET,
      status,
      label: getRepeatAlertLabel(status),
    };
  });

  const greenDaysCount = days.filter((d) => d.status === "GREEN").length;
  const totalRepeatVisits = days.reduce((acc, d) => acc + d.count, 0);

  return {
    branchId,
    from,
    to,
    target: REPEAT_VISIT_DAILY_TARGET,
    days,
    greenDaysCount,
    totalRepeatVisits,
  };
}

/**
 * Ambil status peringatan kunjungan ulang hari ini (WIB) untuk satu outlet.
 */
export async function getOutletTodayRepeatVisitAlert(
  branchId: string,
  now: Date = new Date()
): Promise<DailyRepeatVisitSummary> {
  const todayStr = toWibDateString(now);
  const result = await getOutletDailyRepeatVisits({
    branchId,
    from: todayStr,
    to: todayStr,
  });

  return (
    result.days[0] ?? {
      date: todayStr,
      count: 0,
      target: REPEAT_VISIT_DAILY_TARGET,
      status: "RED",
      label: getRepeatAlertLabel("RED"),
    }
  );
}
