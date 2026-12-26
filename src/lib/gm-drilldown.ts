import prisma from "@/lib/prisma";
import {
  resolveBrandScope,
  resolveBranchScope,
  type AuthenticatedStaff,
} from "@/lib/staff-scope";
import {
  TOTAL_EARNED_LEDGER_WHERE,
  getMemberBalance,
  getMemberLevel,
  resolveLevelFromThresholds,
  type MemberLevel,
} from "@/lib/points";
import { getWibDayBounds, toWibDateString } from "@/lib/format";
import { getSettingNumber, SETTING_KEYS } from "@/lib/settings";
import type { LedgerType, Prisma, Shift } from "@prisma/client";

export interface GmBrandCard {
  id: string;
  slug: string;
  name: string;
  logoUrl: string | null;
  primaryColor: string;
  isActive: boolean;
  outletCount: number;
  activeOutletCount: number;
  totalMembers: number;
  activeMembers: number;
  totalLedgerCount: number;
}

export interface GmOutletCard {
  id: string;
  slug: string;
  name: string;
  address: string | null;
  isActive: boolean;
  brandId: string;
  totalMembers: number;
  activeMembers: number;
  totalLedgerCount: number;
}

export interface GmOutletCardsResult {
  brand: {
    id: string;
    slug: string;
    name: string;
    logoUrl: string | null;
    primaryColor: string;
    isActive: boolean;
  };
  outlets: GmOutletCard[];
}

export interface TopMemberEntry {
  rank: number;
  id: string;
  code: string;
  name: string;
  phone: string;
  balance: number;
  totalEarned: number;
  level: MemberLevel;
}

export interface OutletSummaryAndTop10 {
  brand: {
    id: string;
    slug: string;
    name: string;
    logoUrl: string | null;
    primaryColor: string;
    isActive: boolean;
  };
  branch: {
    id: string;
    slug: string;
    name: string;
    address: string | null;
    isActive: boolean;
    brandId: string;
  };
  totalMembers: number;
  activeMembers: number;
  totalLedgerCount: number;
  top10Members: TopMemberEntry[];
}

export interface GetMembersParams {
  search?: string;
  page?: number;
  limit?: number;
  brandId?: string;
  branchId?: string;
  /** Daftar kosong = semua. */
  levels?: MemberLevel[];
  isActive?: boolean;
  visits?: VisitFilter[];
}

/** Kunjungan terakhir: dalam 3 hari, lebih lama dari itu, atau belum pernah. */
export type VisitFilter = "RECENT" | "IDLE" | "NEVER";
const RECENT_VISIT_DAYS = 3;

export interface GetLedgerParams {
  search?: string;
  /** Kosong = semua jenis mutasi. */
  types?: LedgerType[];
  shifts?: Shift[];
  startDate?: string;
  endDate?: string;
  brandId?: string;
  branchId?: string;
  page?: number;
  limit?: number;
}

function assertGM(user: AuthenticatedStaff): void {
  if (user.role !== "GM") {
    throw new Error("Akses ditolak: hanya GM yang diizinkan");
  }
}

/**
 * Ambil ringkasan kartu per Brand untuk navigasi tingkat 1 GM.
 */
export async function getGmBrandCardsForStaff(
  user: AuthenticatedStaff
): Promise<GmBrandCard[]> {
  assertGM(user);

  const [brands, branchRows, memberTotalRows, memberActiveRows, ledgerRows] =
    await Promise.all([
      prisma.brand.findMany({
        orderBy: [{ isActive: "desc" }, { name: "asc" }],
        select: {
          id: true,
          slug: true,
          name: true,
          logoUrl: true,
          primaryColor: true,
          isActive: true,
        },
      }),
      prisma.branch.findMany({
        select: { id: true, brandId: true, isActive: true },
      }),
      prisma.member.groupBy({
        by: ["brandId"],
        _count: { _all: true },
      }),
      prisma.member.groupBy({
        by: ["brandId"],
        where: { isActive: true },
        _count: { _all: true },
      }),
      prisma.pointLedger.groupBy({
        by: ["brandId"],
        _count: { _all: true },
      }),
    ]);

  const outletCountMap = new Map<string, { total: number; active: number }>();
  for (const br of branchRows) {
    const curr = outletCountMap.get(br.brandId) ?? { total: 0, active: 0 };
    curr.total += 1;
    if (br.isActive) curr.active += 1;
    outletCountMap.set(br.brandId, curr);
  }

  const memberTotalMap = new Map(
    memberTotalRows.map((r) => [r.brandId, r._count._all])
  );
  const memberActiveMap = new Map(
    memberActiveRows.map((r) => [r.brandId, r._count._all])
  );
  const ledgerMap = new Map(ledgerRows.map((r) => [r.brandId, r._count._all]));

  return brands.map((b) => {
    const outletAgg = outletCountMap.get(b.id) ?? { total: 0, active: 0 };
    return {
      id: b.id,
      slug: b.slug,
      name: b.name,
      logoUrl: b.logoUrl,
      primaryColor: b.primaryColor,
      isActive: b.isActive,
      outletCount: outletAgg.total,
      activeOutletCount: outletAgg.active,
      totalMembers: memberTotalMap.get(b.id) ?? 0,
      activeMembers: memberActiveMap.get(b.id) ?? 0,
      totalLedgerCount: ledgerMap.get(b.id) ?? 0,
    };
  });
}

/**
 * Ambil daftar kartu Outlet di bawah satu Brand untuk navigasi tingkat 2 GM.
 */
export async function getGmOutletCardsByBrandForStaff(
  user: AuthenticatedStaff,
  brandId: string
): Promise<GmOutletCardsResult> {
  assertGM(user);

  const brand = await prisma.brand.findUnique({
    where: { id: brandId },
    select: {
      id: true,
      slug: true,
      name: true,
      logoUrl: true,
      primaryColor: true,
      isActive: true,
    },
  });

  if (!brand) {
    throw new Error("Brand tidak ditemukan");
  }

  const [outlets, memberTotalRows, memberActiveRows, ledgerRows] =
    await Promise.all([
      prisma.branch.findMany({
        where: { brandId: brand.id },
        orderBy: [{ isActive: "desc" }, { name: "asc" }],
        select: {
          id: true,
          slug: true,
          name: true,
          address: true,
          isActive: true,
          brandId: true,
        },
      }),
      prisma.member.groupBy({
        by: ["branchId"],
        where: { brandId: brand.id },
        _count: { _all: true },
      }),
      prisma.member.groupBy({
        by: ["branchId"],
        where: { brandId: brand.id, isActive: true },
        _count: { _all: true },
      }),
      prisma.pointLedger.groupBy({
        by: ["branchId"],
        where: { brandId: brand.id },
        _count: { _all: true },
      }),
    ]);

  const memberTotalMap = new Map(
    memberTotalRows.map((r) => [r.branchId, r._count._all])
  );
  const memberActiveMap = new Map(
    memberActiveRows.map((r) => [r.branchId, r._count._all])
  );
  const ledgerMap = new Map(ledgerRows.map((r) => [r.branchId, r._count._all]));

  return {
    brand,
    outlets: outlets.map((o) => ({
      ...o,
      totalMembers: memberTotalMap.get(o.id) ?? 0,
      activeMembers: memberActiveMap.get(o.id) ?? 0,
      totalLedgerCount: ledgerMap.get(o.id) ?? 0,
    })),
  };
}

/**
 * Ambil ringkasan Total Member & Top 10 Member untuk 1 Outlet:
 * - GM: dapat melihat outlet mana saja
 * - SM: terkunci ke outlet miliknya sendiri (menolak outlet lain)
 * - CASHIER: ditolak (akses manajerial)
 */
export async function getOutletSummaryAndTop10ForStaff(
  user: AuthenticatedStaff,
  requestedBranchId?: string
): Promise<OutletSummaryAndTop10> {
  if (user.role !== "GM" && user.role !== "SM") {
    throw new Error("Akses ditolak: hanya GM atau SM yang diizinkan");
  }

  const targetBranchId =
    user.role === "GM"
      ? requestedBranchId && requestedBranchId !== "ALL"
        ? requestedBranchId
        : undefined
      : resolveBranchScope(user, requestedBranchId);

  if (!targetBranchId) {
    throw new Error("Outlet wajib dipilih");
  }

  const branch = await prisma.branch.findUnique({
    where: { id: targetBranchId },
    select: {
      id: true,
      slug: true,
      name: true,
      address: true,
      isActive: true,
      brandId: true,
      brand: {
        select: {
          id: true,
          slug: true,
          name: true,
          logoUrl: true,
          primaryColor: true,
          isActive: true,
        },
      },
    },
  });

  if (!branch) {
    throw new Error("Outlet tidak ditemukan");
  }

  const [
    totalMembers,
    activeMembersList,
    totalLedgerCount,
    balanceRows,
    earnedRows,
    goldMin,
    platinumMin,
  ] = await Promise.all([
    prisma.member.count({ where: { branchId: branch.id } }),
    prisma.member.findMany({
      where: { branchId: branch.id, isActive: true },
      select: {
        id: true,
        code: true,
        name: true,
        phone: true,
        createdAt: true,
      },
    }),
    prisma.pointLedger.count({ where: { branchId: branch.id } }),
    prisma.pointLedger.groupBy({
      by: ["memberId"],
      where: { member: { branchId: branch.id, isActive: true } },
      _sum: { points: true },
    }),
    prisma.pointLedger.groupBy({
      by: ["memberId"],
      where: {
        member: { branchId: branch.id, isActive: true },
        ...TOTAL_EARNED_LEDGER_WHERE,
      },
      _sum: { points: true },
    }),
    getSettingNumber(SETTING_KEYS.LEVEL_GOLD_MIN, branch.brandId),
    getSettingNumber(SETTING_KEYS.LEVEL_PLATINUM_MIN, branch.brandId),
  ]);

  const balanceMap = new Map(
    balanceRows.map((r) => [r.memberId, r._sum.points ?? 0])
  );
  const earnedMap = new Map(
    earnedRows.map((r) => [r.memberId, r._sum.points ?? 0])
  );

  // Urutkan berdasarkan akumulasi perolehan poin tertinggi agar konsisten dengan Level Member
  const ranked = activeMembersList
    .map((m) => {
      const totalEarned = earnedMap.get(m.id) ?? 0;
      const balance = balanceMap.get(m.id) ?? 0;
      const level = resolveLevelFromThresholds(totalEarned, {
        goldMin,
        platinumMin,
      });
      return {
        id: m.id,
        code: m.code,
        name: m.name,
        phone: m.phone,
        balance,
        totalEarned,
        level,
        createdAtMs: m.createdAt.getTime(),
      };
    })
    .sort((a, b) => {
      if (b.totalEarned !== a.totalEarned) return b.totalEarned - a.totalEarned;
      if (b.balance !== a.balance) return b.balance - a.balance;
      return a.createdAtMs - b.createdAtMs;
    })
    .slice(0, 10)
    .map((entry, idx) => ({
      rank: idx + 1,
      id: entry.id,
      code: entry.code,
      name: entry.name,
      phone: entry.phone,
      balance: entry.balance,
      totalEarned: entry.totalEarned,
      level: entry.level,
    }));

  return {
    brand: branch.brand,
    branch: {
      id: branch.id,
      slug: branch.slug,
      name: branch.name,
      address: branch.address,
      isActive: branch.isActive,
      brandId: branch.brandId,
    },
    totalMembers,
    activeMembers: activeMembersList.length,
    totalLedgerCount,
    top10Members: ranked,
  };
}

/** Level tidak disimpan di kolom, jadi dihitung dari Perolehan Poin tiap member. */
async function buildLevelWhere(
  brandId: string,
  levels: MemberLevel[]
): Promise<Prisma.MemberWhereInput> {
  const [goldMin, platinumMin, earned] = await Promise.all([
    getSettingNumber(SETTING_KEYS.LEVEL_GOLD_MIN, brandId),
    getSettingNumber(SETTING_KEYS.LEVEL_PLATINUM_MIN, brandId),
    // ponytail: membaca semua member brand; simpan level di kolom kalau member sudah puluhan ribu
    prisma.pointLedger.groupBy({
      by: ["memberId"],
      where: { member: { brandId }, ...TOTAL_EARNED_LEDGER_WHERE },
      _sum: { points: true },
    }),
  ]);
  const wanted = new Set(levels);
  const levelOf = (total: number) =>
    resolveLevelFromThresholds(total, { goldMin, platinumMin });
  // Member tanpa poin tidak muncul di `earned`, jadi yang disaring adalah level yang TIDAK dipilih
  if (wanted.has(levelOf(0))) {
    return {
      id: {
        notIn: earned.filter((e) => !wanted.has(levelOf(e._sum.points ?? 0))).map((e) => e.memberId),
      },
    };
  }
  return {
    id: {
      in: earned.filter((e) => wanted.has(levelOf(e._sum.points ?? 0))).map((e) => e.memberId),
    },
  };
}

/**
 * Query daftar member dengan paginasi & scoping Brand/Outlet untuk Staff:
 * - GM: opsional filter brandId / branchId
 * - SM: terkunci ke outlet sendiri (branchId)
 * - CASHIER: terkunci ke brand outlet sendiri
 */
export async function queryMembersList(
  user: AuthenticatedStaff,
  params: GetMembersParams
) {
  const search = params.search?.trim();
  const page = Math.max(1, params.page || 1);
  const limit = Math.min(100, Math.max(1, params.limit || 10));
  const skip = (page - 1) * limit;

  const andConditions: Record<string, unknown>[] = [];

  if (user.role === "GM") {
    if (params.brandId && params.brandId !== "ALL") {
      andConditions.push({ brandId: params.brandId });
    }
    if (params.branchId && params.branchId !== "ALL") {
      andConditions.push({ branchId: params.branchId });
    }
  } else if (user.role === "SM") {
    const scopedBranchId = resolveBranchScope(user, params.branchId);
    const scopedBrandId = resolveBrandScope(user, params.brandId);
    andConditions.push({ brandId: scopedBrandId });
    // SM melihat member yang terdaftar ATAU pernah bertransaksi/menukar poin di outletnya
    andConditions.push({
      OR: [
        { branchId: scopedBranchId },
        { transactions: { some: { branchId: scopedBranchId, isVoided: false } } },
        { redemptions: { some: { branchId: scopedBranchId } } },
      ],
    });
  } else {
    andConditions.push({ brandId: resolveBrandScope(user, params.brandId) });
    if (params.branchId) {
      andConditions.push({
        branchId: resolveBranchScope(user, params.branchId),
      });
    }
  }

  if (search) {
    const normalizedPhoneSearch = search.replace(/\D/g, "");
    andConditions.push({
      OR: [
        { name: { contains: search, mode: "insensitive" } },
        { code: { contains: search.toUpperCase(), mode: "insensitive" } },
        ...(normalizedPhoneSearch.length >= 3
          ? [{ phone: { contains: normalizedPhoneSearch } }]
          : [{ phone: { contains: search } }]),
      ],
    });
  }

  if (typeof params.isActive === "boolean") {
    andConditions.push({ isActive: params.isActive });
  }

  if (params.visits?.length) {
    const since = getWibDayBounds(
      toWibDateString(new Date(Date.now() - RECENT_VISIT_DAYS * 86_400_000))
    ).start;
    const byVisit: Record<VisitFilter, object> = {
      RECENT: { lastVisitAt: { gte: since } },
      IDLE: { lastVisitAt: { lt: since } },
      NEVER: { lastVisitAt: null },
    };
    andConditions.push({ OR: params.visits.map((v) => byVisit[v]) });
  }

  const levelBrandId = user.brandId ?? params.brandId;
  if (params.levels?.length && levelBrandId && levelBrandId !== "ALL") {
    andConditions.push(await buildLevelWhere(levelBrandId, params.levels));
  }

  const whereClause: Record<string, unknown> =
    andConditions.length > 0 ? { AND: andConditions } : {};

  const [totalCount, members] = await Promise.all([
    prisma.member.count({ where: whereClause }),
    prisma.member.findMany({
      where: whereClause,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
      select: {
        id: true,
        brandId: true,
        branchId: true,
        code: true,
        name: true,
        phone: true,
        email: true,
        source: true,
        segment: true,
        isActive: true,
        waOptIn: true,
        waOptInAt: true,
        termsAcceptedAt: true,
        lastVisitAt: true,
        lastWaSentAt: true,
        createdAt: true,
        branch: { select: { id: true, name: true } },
        brand: {
          select: {
            id: true,
            name: true,
            slug: true,
            logoUrl: true,
            primaryColor: true,
          },
        },
        _count: {
          select: { transactions: true },
        },
      },
    }),
  ]);

  const enrichedMembers = await Promise.all(
    members.map(async (m) => {
      const [balance, level] = await Promise.all([
        getMemberBalance(m.id),
        getMemberLevel(m.id, m.brandId),
      ]);
      return {
        ...m,
        balance,
        level,
        transactionCount: m._count.transactions,
      };
    })
  );

  return {
    members: enrichedMembers,
    totalCount,
    totalPages: Math.ceil(totalCount / limit),
    currentPage: page,
  };
}

/**
 * Filter mutasi poin sesuai hak akses staf. Dipakai bersama oleh tabel dan ekspor
 * supaya isi file selalu sama dengan yang difilter di layar.
 */
export function buildLedgerWhere(
  user: AuthenticatedStaff,
  params: GetLedgerParams
): Prisma.PointLedgerWhereInput {
  const search = params.search?.trim();

  const where: Prisma.PointLedgerWhereInput = {};

  if (user.role === "GM") {
    if (params.brandId && params.brandId !== "ALL") {
      where.brandId = params.brandId;
    }
    if (params.branchId && params.branchId !== "ALL") {
      where.branchId = params.branchId;
    }
  } else {
    where.brandId = resolveBrandScope(user, params.brandId);
    where.branchId = resolveBranchScope(user, params.branchId);
  }

  if (params.types?.length) {
    where.type = { in: params.types };
  }

  if (search) {
    where.member = {
      OR: [
        { name: { contains: search, mode: "insensitive" } },
        { code: { contains: search.toUpperCase(), mode: "insensitive" } },
        { phone: { contains: search } },
      ],
    };
  }

  if (params.shifts?.length) {
    const shift = { in: params.shifts };
    where.OR = [{ transaction: { shift } }, { redemption: { shift } }];
  }

  if (params.startDate || params.endDate) {
    const createdAtFilter: { gte?: Date; lte?: Date } = {};
    if (params.startDate) {
      const ymd = /^\d{4}-\d{2}-\d{2}$/.test(params.startDate)
        ? params.startDate
        : toWibDateString(params.startDate);
      createdAtFilter.gte = getWibDayBounds(ymd).start;
    }
    if (params.endDate) {
      const ymd = /^\d{4}-\d{2}-\d{2}$/.test(params.endDate)
        ? params.endDate
        : toWibDateString(params.endDate);
      createdAtFilter.lte = getWibDayBounds(ymd).end;
    }
    where.createdAt = createdAtFilter;
  }

  return where;
}

/**
 * Query daftar mutasi poin (PointLedger) dengan scoping Brand/Outlet untuk Staff.
 */
export async function queryLedgerList(
  user: AuthenticatedStaff,
  params: GetLedgerParams
) {
  const page = Math.max(1, params.page || 1);
  const limit = Math.min(100, Math.max(1, params.limit || 15));
  const skip = (page - 1) * limit;
  const where = buildLedgerWhere(user, params);

  const [totalCount, items] = await Promise.all([
    prisma.pointLedger.count({ where }),
    prisma.pointLedger.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip,
      take: limit,
      include: {
        branch: { select: { id: true, name: true } },
        member: {
          select: {
            id: true,
            code: true,
            name: true,
            phone: true,
          },
        },
        createdBy: {
          select: {
            id: true,
            name: true,
            role: true,
          },
        },
        transaction: {
          select: {
            id: true,
            amount: true,
            shift: true,
            isVoided: true,
            voidReason: true,
          },
        },
        redemption: {
          select: {
            id: true,
            voucherCode: true,
            status: true,
            shift: true,
            usedAt: true,
            cancelledAt: true,
            cancelReason: true,
            reward: {
              select: {
                name: true,
                kind: true,
              },
            },
            items: {
              select: {
                slot: true,
                reward: { select: { name: true } },
              },
            },
          },
        },
      },
    }),
  ]);

  return {
    items,
    totalCount,
    totalPages: Math.ceil(totalCount / limit),
    currentPage: page,
  };
}
