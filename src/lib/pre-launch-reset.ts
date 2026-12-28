import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type {
  AuditLog,
  LoginAttempt,
  Member,
  MemberChatMessage,
  MemberChatSession,
  OtpCode,
  PointLedger,
  Redemption,
  RedemptionItem,
  Role,
  Transaction,
  WaMessageLog,
} from "@prisma/client";

export interface DatabaseTargetIdentity {
  protocol: "postgres" | "postgresql";
  host: string;
  port: number | null;
  database: string;
  displayLabel: string;
}

function parsePortNumber(rawPort: string | undefined): number | null {
  if (!rawPort) return null;
  if (!/^\d+$/.test(rawPort)) {
    throw new Error("Nomor port pada URL database target tidak valid.");
  }
  const port = Number.parseInt(rawPort, 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("Nomor port pada URL database target harus di antara 1-65535.");
  }
  return port;
}

function safeDecodeComponent(value: string, label: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    throw new Error(`Format ${label} pada URL database target tidak valid.`);
  }
}

/**
 * Mengurai identitas aman (host, port, dan nama database) dari URL PostgreSQL
 * tanpa pernah menyertakan username, password, maupun query token.
 */
export function parseDatabaseTarget(connectionUrl: string): DatabaseTargetIdentity {
  const trimmed = connectionUrl.trim();
  if (!trimmed) {
    throw new Error("URL database target wajib diisi.");
  }

  const schemeMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*):\/\/(.*)$/.exec(trimmed);
  if (!schemeMatch) {
    throw new Error("Format URL database target tidak valid.");
  }

  const rawScheme = schemeMatch[1].toLowerCase();
  if (rawScheme !== "postgres" && rawScheme !== "postgresql") {
    throw new Error(
      "URL database target harus menggunakan skema postgres:// atau postgresql://."
    );
  }
  const protocol: "postgres" | "postgresql" = rawScheme;

  // Pisahkan bagian sebelum query/fragment agar pencarian '@' tidak pernah masuk ke query parameter.
  const remainder = schemeMatch[2];
  const withoutFragment = remainder.split("#", 1)[0];
  const queryIndex = withoutFragment.indexOf("?");
  const authorityAndPath =
    queryIndex >= 0 ? withoutFragment.slice(0, queryIndex) : withoutFragment;
  const queryPart =
    queryIndex >= 0 ? withoutFragment.slice(queryIndex + 1) : "";

  // Buang seluruh userinfo (username:password@) sebelum memproses host/port/path.
  const lastAtIndex = authorityAndPath.lastIndexOf("@");
  const hostPortAndPath =
    lastAtIndex >= 0
      ? authorityAndPath.slice(lastAtIndex + 1)
      : authorityAndPath;

  const slashIndex = hostPortAndPath.indexOf("/");
  const hostPort =
    slashIndex >= 0 ? hostPortAndPath.slice(0, slashIndex) : hostPortAndPath;
  const rawPath =
    slashIndex >= 0 ? hostPortAndPath.slice(slashIndex + 1) : "";

  const searchParams = new URLSearchParams(queryPart);

  let host = "";
  let port: number | null = null;

  if (!hostPort) {
    const socketHost = searchParams.get("host")?.trim() ?? "";
    if (!socketHost) {
      throw new Error("URL database target tidak mencantumkan host database.");
    }
    host = socketHost;
    port = parsePortNumber(searchParams.get("port")?.trim() || undefined);
  } else if (hostPort.startsWith("[")) {
    const ipv6Match = /^(\[[0-9a-fA-F:]+\])(?::([^/]+))?$/.exec(hostPort);
    if (!ipv6Match) {
      throw new Error("Format host IPv6 pada URL database target tidak valid.");
    }
    host = ipv6Match[1];
    port = parsePortNumber(ipv6Match[2]);
  } else {
    const hostMatch = /^([^:/?#\s]+)(?::([^/]+))?$/.exec(hostPort);
    if (!hostMatch) {
      throw new Error("Format host atau port pada URL database target tidak valid.");
    }
    host = hostMatch[1];
    port = parsePortNumber(hostMatch[2]);
  }

  const trimmedPath = rawPath.replace(/\/+$/, "");
  if (trimmedPath.includes("/")) {
    throw new Error("Path nama database pada URL target tidak valid.");
  }

  const databaseFromPath = trimmedPath
    ? safeDecodeComponent(trimmedPath, "nama database").trim()
    : "";
  const database =
    databaseFromPath || (searchParams.get("dbname")?.trim() ?? "");

  if (!database) {
    throw new Error("URL database target tidak mencantumkan nama database.");
  }

  const displayLabel =
    port !== null ? `${host}:${port}/${database}` : `${host}/${database}`;

  return {
    protocol,
    host,
    port,
    database,
    displayLabel,
  };
}

export type DatabaseTargetSource =
  | "explicit"
  | "TARGET_DATABASE_URL"
  | "DATABASE_URL"
  | "DIRECT_URL";

export interface ResolveDatabaseTargetOptions {
  targetUrl?: string;
  env?: Record<string, string | undefined>;
}

export interface ResolvedDatabaseTarget {
  connectionUrl: string;
  source: DatabaseTargetSource;
  target: DatabaseTargetIdentity;
}

/**
 * Memilih URL database target berdasarkan opsi eksplisit atau fallback environment
 * serta mengekstrak identitas target tersamar.
 */
export function resolveDatabaseTargetUrl(
  options: ResolveDatabaseTargetOptions = {}
): ResolvedDatabaseTarget {
  const env = options.env ?? process.env;

  const candidates: Array<{
    source: DatabaseTargetSource;
    rawValue: string | undefined;
  }> = [
    { source: "explicit", rawValue: options.targetUrl },
    { source: "TARGET_DATABASE_URL", rawValue: env.TARGET_DATABASE_URL },
    { source: "DATABASE_URL", rawValue: env.DATABASE_URL },
    { source: "DIRECT_URL", rawValue: env.DIRECT_URL },
  ];

  for (const candidate of candidates) {
    const trimmed = candidate.rawValue?.trim();
    if (trimmed) {
      return {
        connectionUrl: trimmed,
        source: candidate.source,
        target: parseDatabaseTarget(trimmed),
      };
    }
  }

  throw new Error(
    "URL database target belum ditentukan (gunakan --target-url, TARGET_DATABASE_URL, DATABASE_URL, atau DIRECT_URL)."
  );
}

export interface OperationalDataCounts {
  memberChatMessages: number;
  memberChatSessions: number;
  waMessageLogs: number;
  otpCodes: number;
  loginAttempts: number;
  auditLogs: number;
  pointLedgerEntries: number;
  redemptionItems: number;
  redemptions: number;
  transactions: number;
  members: number;
}

export interface MasterDataCounts {
  brands: number;
  outlets: number;
  settings: number;
  rewards: number;
  outletMerchStocks: number;
}

export interface StaffAccountSummary {
  id: string;
  username: string;
  name: string;
  role: Role;
  isActive: boolean;
  brandId: string | null;
  branchId: string | null;
  createdAt: Date | string;
}

export type SafeMemberSnapshotRecord = Omit<Member, "pinHash">;
export type SafeOtpCodeSnapshotRecord = Omit<OtpCode, "codeHash">;

export interface OperationalSnapshotData {
  memberChatMessages: MemberChatMessage[];
  memberChatSessions: MemberChatSession[];
  waMessageLogs: WaMessageLog[];
  otpCodes: SafeOtpCodeSnapshotRecord[];
  loginAttempts: LoginAttempt[];
  auditLogs: AuditLog[];
  pointLedgerEntries: PointLedger[];
  redemptionItems: RedemptionItem[];
  redemptions: Redemption[];
  transactions: Transaction[];
  members: SafeMemberSnapshotRecord[];
}

export interface PreLaunchInspectionSnapshot {
  operationalCounts: OperationalDataCounts;
  masterCounts: MasterDataCounts;
  staffAccounts: StaffAccountSummary[];
}

export interface PreLaunchReadStore {
  readInspectionCounts(): Promise<PreLaunchInspectionSnapshot>;
  readOperationalSnapshotData(): Promise<OperationalSnapshotData>;
}

export interface PreLaunchMutationTxStore extends PreLaunchReadStore {
  deleteAllMemberChatMessages(): Promise<number>;
  deleteAllMemberChatSessions(): Promise<number>;
  deleteAllWaMessageLogs(): Promise<number>;
  deleteAllOtpCodes(): Promise<number>;
  deleteAllLoginAttempts(): Promise<number>;
  deleteAllAuditLogs(): Promise<number>;
  deleteAllPointLedgerEntries(): Promise<number>;
  deleteAllRedemptionItems(): Promise<number>;
  deleteAllRedemptions(): Promise<number>;
  deleteAllTransactions(): Promise<number>;
  deleteAllMembers(): Promise<number>;
  deleteNonGmStaff(): Promise<number>;
}

export interface PreLaunchResetStore extends PreLaunchReadStore {
  runInTransaction<R>(
    fn: (txStore: PreLaunchMutationTxStore) => Promise<R>
  ): Promise<R>;
}

const STAFF_SELECT = {
  id: true,
  username: true,
  name: true,
  role: true,
  isActive: true,
  brandId: true,
  branchId: true,
  createdAt: true,
} as const;

const SAFE_OTP_SELECT = {
  id: true,
  brandId: true,
  purpose: true,
  phone: true,
  expiresAt: true,
  usedAt: true,
  attempts: true,
  createdAt: true,
} as const;

const SAFE_MEMBER_SELECT = {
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
  tokenVersion: true,
  waOptIn: true,
  waOptInAt: true,
  termsAcceptedAt: true,
  lastVisitAt: true,
  lastWaSentAt: true,
  createdAt: true,
} as const;

export interface PrismaPreLaunchReadClientLike {
  brand: { count(): PromiseLike<number> };
  branch: { count(): PromiseLike<number> };
  setting: { count(): PromiseLike<number> };
  reward: { count(): PromiseLike<number> };
  branchRewardStock: { count(): PromiseLike<number> };
  user: {
    findMany(args: {
      select: typeof STAFF_SELECT;
      orderBy: Array<{ username: "asc" }>;
    }): PromiseLike<StaffAccountSummary[]>;
  };
  memberChatMessage: {
    count(): PromiseLike<number>;
    findMany(args: {
      orderBy: { createdAt: "asc" };
    }): PromiseLike<MemberChatMessage[]>;
  };
  memberChatSession: {
    count(): PromiseLike<number>;
    findMany(args: {
      orderBy: { createdAt: "asc" };
    }): PromiseLike<MemberChatSession[]>;
  };
  waMessageLog: {
    count(): PromiseLike<number>;
    findMany(args: {
      orderBy: { createdAt: "asc" };
    }): PromiseLike<WaMessageLog[]>;
  };
  otpCode: {
    count(): PromiseLike<number>;
    findMany(args: {
      select: typeof SAFE_OTP_SELECT;
      orderBy: { createdAt: "asc" };
    }): PromiseLike<SafeOtpCodeSnapshotRecord[]>;
  };
  loginAttempt: {
    count(): PromiseLike<number>;
    findMany(args: {
      orderBy: { updatedAt: "asc" };
    }): PromiseLike<LoginAttempt[]>;
  };
  auditLog: {
    count(): PromiseLike<number>;
    findMany(args: {
      orderBy: { createdAt: "asc" };
    }): PromiseLike<AuditLog[]>;
  };
  pointLedger: {
    count(): PromiseLike<number>;
    findMany(args: {
      orderBy: { createdAt: "asc" };
    }): PromiseLike<PointLedger[]>;
  };
  redemptionItem: {
    count(): PromiseLike<number>;
    findMany(args: {
      orderBy: { createdAt: "asc" };
    }): PromiseLike<RedemptionItem[]>;
  };
  redemption: {
    count(): PromiseLike<number>;
    findMany(args: {
      orderBy: { createdAt: "asc" };
    }): PromiseLike<Redemption[]>;
  };
  transaction: {
    count(): PromiseLike<number>;
    findMany(args: {
      orderBy: { createdAt: "asc" };
    }): PromiseLike<Transaction[]>;
  };
  member: {
    count(): PromiseLike<number>;
    findMany(args: {
      select: typeof SAFE_MEMBER_SELECT;
      orderBy: { createdAt: "asc" };
    }): PromiseLike<SafeMemberSnapshotRecord[]>;
  };
}

export interface PrismaPreLaunchTxClientLike
  extends PrismaPreLaunchReadClientLike {
  user: PrismaPreLaunchReadClientLike["user"] & {
    deleteMany(args: {
      where: { role: { not: "GM" } };
    }): PromiseLike<{ count: number }>;
  };
  memberChatMessage: PrismaPreLaunchReadClientLike["memberChatMessage"] & {
    deleteMany(args?: Record<string, never>): PromiseLike<{ count: number }>;
  };
  memberChatSession: PrismaPreLaunchReadClientLike["memberChatSession"] & {
    deleteMany(args?: Record<string, never>): PromiseLike<{ count: number }>;
  };
  waMessageLog: PrismaPreLaunchReadClientLike["waMessageLog"] & {
    deleteMany(args?: Record<string, never>): PromiseLike<{ count: number }>;
  };
  otpCode: PrismaPreLaunchReadClientLike["otpCode"] & {
    deleteMany(args?: Record<string, never>): PromiseLike<{ count: number }>;
  };
  loginAttempt: PrismaPreLaunchReadClientLike["loginAttempt"] & {
    deleteMany(args?: Record<string, never>): PromiseLike<{ count: number }>;
  };
  auditLog: PrismaPreLaunchReadClientLike["auditLog"] & {
    deleteMany(args?: Record<string, never>): PromiseLike<{ count: number }>;
  };
  pointLedger: PrismaPreLaunchReadClientLike["pointLedger"] & {
    deleteMany(args?: Record<string, never>): PromiseLike<{ count: number }>;
  };
  redemptionItem: PrismaPreLaunchReadClientLike["redemptionItem"] & {
    deleteMany(args?: Record<string, never>): PromiseLike<{ count: number }>;
  };
  redemption: PrismaPreLaunchReadClientLike["redemption"] & {
    deleteMany(args?: Record<string, never>): PromiseLike<{ count: number }>;
  };
  transaction: PrismaPreLaunchReadClientLike["transaction"] & {
    deleteMany(args?: Record<string, never>): PromiseLike<{ count: number }>;
  };
  member: PrismaPreLaunchReadClientLike["member"] & {
    deleteMany(args?: Record<string, never>): PromiseLike<{ count: number }>;
  };
}

export interface PrismaPreLaunchClientLike extends PrismaPreLaunchTxClientLike {
  $transaction<R>(
    fn: (tx: PrismaPreLaunchTxClientLike) => Promise<R>,
    options?: { maxWait?: number; timeout?: number }
  ): Promise<R>;
}

const ROLE_ORDER: Record<Role, number> = {
  GM: 0,
  SM: 1,
  CASHIER: 2,
};

function sanitizeStaffAccount(raw: StaffAccountSummary): StaffAccountSummary {
  return {
    id: raw.id,
    username: raw.username,
    name: raw.name,
    role: raw.role,
    isActive: raw.isActive,
    brandId: raw.brandId,
    branchId: raw.branchId,
    createdAt: raw.createdAt,
  };
}

function sanitizeOtpCodeRecord(
  raw: SafeOtpCodeSnapshotRecord
): SafeOtpCodeSnapshotRecord {
  return {
    id: raw.id,
    brandId: raw.brandId,
    purpose: raw.purpose,
    phone: raw.phone,
    expiresAt: raw.expiresAt,
    usedAt: raw.usedAt,
    attempts: raw.attempts,
    createdAt: raw.createdAt,
  };
}

function sanitizeMemberRecord(
  raw: SafeMemberSnapshotRecord
): SafeMemberSnapshotRecord {
  return {
    id: raw.id,
    brandId: raw.brandId,
    branchId: raw.branchId,
    code: raw.code,
    name: raw.name,
    phone: raw.phone,
    email: raw.email,
    source: raw.source,
    segment: raw.segment,
    isActive: raw.isActive,
    tokenVersion: raw.tokenVersion,
    waOptIn: raw.waOptIn,
    waOptInAt: raw.waOptInAt,
    termsAcceptedAt: raw.termsAcceptedAt,
    lastVisitAt: raw.lastVisitAt,
    lastWaSentAt: raw.lastWaSentAt,
    createdAt: raw.createdAt,
  };
}

function sortStaffAccounts(accounts: StaffAccountSummary[]): StaffAccountSummary[] {
  return [...accounts].sort((a, b) => {
    const roleDiff = ROLE_ORDER[a.role] - ROLE_ORDER[b.role];
    if (roleDiff !== 0) return roleDiff;
    return a.username.localeCompare(b.username);
  });
}

export function sumOperationalDataCounts(counts: OperationalDataCounts): number {
  return (
    counts.memberChatMessages +
    counts.memberChatSessions +
    counts.waMessageLogs +
    counts.otpCodes +
    counts.loginAttempts +
    counts.auditLogs +
    counts.pointLedgerEntries +
    counts.redemptionItems +
    counts.redemptions +
    counts.transactions +
    counts.members
  );
}

export function sumMasterDataCounts(counts: MasterDataCounts): number {
  return (
    counts.brands +
    counts.outlets +
    counts.settings +
    counts.rewards +
    counts.outletMerchStocks
  );
}

function createReadMethods(
  client: PrismaPreLaunchReadClientLike
): PreLaunchReadStore {
  return {
    async readInspectionCounts(): Promise<PreLaunchInspectionSnapshot> {
      const [
        brands,
        outlets,
        settings,
        rewards,
        outletMerchStocks,
        rawStaff,
        memberChatMessages,
        memberChatSessions,
        waMessageLogs,
        otpCodes,
        loginAttempts,
        auditLogs,
        pointLedgerEntries,
        redemptionItems,
        redemptions,
        transactions,
        members,
      ] = await Promise.all([
        client.brand.count(),
        client.branch.count(),
        client.setting.count(),
        client.reward.count(),
        client.branchRewardStock.count(),
        client.user.findMany({
          select: STAFF_SELECT,
          orderBy: [{ username: "asc" }],
        }),
        client.memberChatMessage.count(),
        client.memberChatSession.count(),
        client.waMessageLog.count(),
        client.otpCode.count(),
        client.loginAttempt.count(),
        client.auditLog.count(),
        client.pointLedger.count(),
        client.redemptionItem.count(),
        client.redemption.count(),
        client.transaction.count(),
        client.member.count(),
      ]);

      return {
        masterCounts: {
          brands,
          outlets,
          settings,
          rewards,
          outletMerchStocks,
        },
        operationalCounts: {
          memberChatMessages,
          memberChatSessions,
          waMessageLogs,
          otpCodes,
          loginAttempts,
          auditLogs,
          pointLedgerEntries,
          redemptionItems,
          redemptions,
          transactions,
          members,
        },
        staffAccounts: sortStaffAccounts(rawStaff.map(sanitizeStaffAccount)),
      };
    },

    async readOperationalSnapshotData(): Promise<OperationalSnapshotData> {
      const [
        memberChatMessages,
        memberChatSessions,
        waMessageLogs,
        otpCodes,
        loginAttempts,
        auditLogs,
        pointLedgerEntries,
        redemptionItems,
        redemptions,
        transactions,
        members,
      ] = await Promise.all([
        client.memberChatMessage.findMany({ orderBy: { createdAt: "asc" } }),
        client.memberChatSession.findMany({ orderBy: { createdAt: "asc" } }),
        client.waMessageLog.findMany({ orderBy: { createdAt: "asc" } }),
        client.otpCode.findMany({
          select: SAFE_OTP_SELECT,
          orderBy: { createdAt: "asc" },
        }),
        client.loginAttempt.findMany({ orderBy: { updatedAt: "asc" } }),
        client.auditLog.findMany({ orderBy: { createdAt: "asc" } }),
        client.pointLedger.findMany({ orderBy: { createdAt: "asc" } }),
        client.redemptionItem.findMany({ orderBy: { createdAt: "asc" } }),
        client.redemption.findMany({ orderBy: { createdAt: "asc" } }),
        client.transaction.findMany({ orderBy: { createdAt: "asc" } }),
        client.member.findMany({
          select: SAFE_MEMBER_SELECT,
          orderBy: { createdAt: "asc" },
        }),
      ]);

      return {
        memberChatMessages,
        memberChatSessions,
        waMessageLogs,
        otpCodes: otpCodes.map(sanitizeOtpCodeRecord),
        loginAttempts,
        auditLogs,
        pointLedgerEntries,
        redemptionItems,
        redemptions,
        transactions,
        members: members.map(sanitizeMemberRecord),
      };
    },
  };
}

function createMutationTxMethods(
  tx: PrismaPreLaunchTxClientLike
): PreLaunchMutationTxStore {
  return {
    ...createReadMethods(tx),
    async deleteAllMemberChatMessages() {
      return (await tx.memberChatMessage.deleteMany({})).count;
    },
    async deleteAllMemberChatSessions() {
      return (await tx.memberChatSession.deleteMany({})).count;
    },
    async deleteAllWaMessageLogs() {
      return (await tx.waMessageLog.deleteMany({})).count;
    },
    async deleteAllOtpCodes() {
      return (await tx.otpCode.deleteMany({})).count;
    },
    async deleteAllLoginAttempts() {
      return (await tx.loginAttempt.deleteMany({})).count;
    },
    async deleteAllAuditLogs() {
      return (await tx.auditLog.deleteMany({})).count;
    },
    async deleteAllPointLedgerEntries() {
      return (await tx.pointLedger.deleteMany({})).count;
    },
    async deleteAllRedemptionItems() {
      return (await tx.redemptionItem.deleteMany({})).count;
    },
    async deleteAllRedemptions() {
      return (await tx.redemption.deleteMany({})).count;
    },
    async deleteAllTransactions() {
      return (await tx.transaction.deleteMany({})).count;
    },
    async deleteAllMembers() {
      return (await tx.member.deleteMany({})).count;
    },
    async deleteNonGmStaff() {
      return (await tx.user.deleteMany({ where: { role: { not: "GM" } } }))
        .count;
    },
  };
}

/**
 * Membungkus instance PrismaClient (atau klien yang kompatibel) ke dalam adaptor repositori pra-peluncuran.
 */
export function createPrismaPreLaunchResetStore(
  client: PrismaPreLaunchClientLike
): PreLaunchResetStore;
export function createPrismaPreLaunchResetStore(
  client: PrismaPreLaunchReadClientLike
): PreLaunchReadStore;
export function createPrismaPreLaunchResetStore(
  client: PrismaPreLaunchClientLike | PrismaPreLaunchReadClientLike
): PreLaunchResetStore | PreLaunchReadStore {
  const readMethods = createReadMethods(client);

  if ("$transaction" in client && typeof client.$transaction === "function") {
    const txCapableClient = client as PrismaPreLaunchClientLike;
    return {
      ...readMethods,
      async runInTransaction<R>(
        fn: (txStore: PreLaunchMutationTxStore) => Promise<R>
      ): Promise<R> {
        return txCapableClient.$transaction(
          (tx) => fn(createMutationTxMethods(tx)),
          { maxWait: 10_000, timeout: 60_000 }
        );
      },
    };
  }

  return readMethods;
}

export interface InspectPreLaunchTargetOptions {
  store: PreLaunchReadStore;
  target: DatabaseTargetIdentity | string;
  now?: () => Date;
}

export interface PreLaunchDryRunReport {
  mode: "dry-run";
  inspectedAt: string;
  target: DatabaseTargetIdentity;
  hasGmAccount: boolean;
  willDelete: {
    operationalCounts: OperationalDataCounts;
    totalOperationalRecords: number;
    nonGmStaffCount: number;
    nonGmStaff: StaffAccountSummary[];
  };
  willPreserve: {
    masterCounts: MasterDataCounts;
    totalMasterRecords: number;
    gmCount: number;
    gmAccounts: StaffAccountSummary[];
  };
}

function normalizeTargetIdentity(
  target: DatabaseTargetIdentity | string
): DatabaseTargetIdentity {
  return typeof target === "string" ? parseDatabaseTarget(target) : target;
}

/**
 * Menjalankan inspeksi baca-saja (dry-run) pada target database untuk merinci
 * Data Operasional & Staff non-GM yang akan dihapus versus Data Master & GM yang dilindungi.
 */
export async function inspectPreLaunchTarget(
  options: InspectPreLaunchTargetOptions
): Promise<PreLaunchDryRunReport> {
  const target = normalizeTargetIdentity(options.target);
  const inspectedAt = (options.now ? options.now() : new Date()).toISOString();
  const snapshot = await options.store.readInspectionCounts();

  const sortedStaff = sortStaffAccounts(
    snapshot.staffAccounts.map(sanitizeStaffAccount)
  );
  const gmAccounts = sortedStaff.filter((account) => account.role === "GM");
  const nonGmStaff = sortedStaff.filter((account) => account.role !== "GM");

  return {
    mode: "dry-run",
    inspectedAt,
    target,
    hasGmAccount: gmAccounts.length > 0,
    willDelete: {
      operationalCounts: snapshot.operationalCounts,
      totalOperationalRecords: sumOperationalDataCounts(
        snapshot.operationalCounts
      ),
      nonGmStaffCount: nonGmStaff.length,
      nonGmStaff,
    },
    willPreserve: {
      masterCounts: snapshot.masterCounts,
      totalMasterRecords: sumMasterDataCounts(snapshot.masterCounts),
      gmCount: gmAccounts.length,
      gmAccounts,
    },
  };
}

export const DEFAULT_PRE_LAUNCH_BACKUP_DIR = "backups/pre-launch";

export type SnapshotWriter = (
  filePath: string,
  serializedJson: string
) => Promise<void>;

export interface PreLaunchSnapshotPayload {
  schemaVersion: 1;
  createdAt: string;
  target: DatabaseTargetIdentity;
  preResetCounts: {
    operationalCounts: OperationalDataCounts;
    totalOperationalRecords: number;
    nonGmStaffCount: number;
    masterCounts: MasterDataCounts;
    totalMasterRecords: number;
    gmCount: number;
  };
  nonGmStaff: StaffAccountSummary[];
  operationalData: OperationalSnapshotData;
}

export interface CreatePreLaunchSnapshotOptions {
  store: PreLaunchReadStore;
  target: DatabaseTargetIdentity | string;
  skipBackup?: boolean;
  outputDir?: string;
  outputPath?: string;
  writeSnapshotFile?: SnapshotWriter;
  now?: () => Date;
}

export interface SkippedPreLaunchSnapshotResult {
  skipped: true;
  filePath: null;
  snapshot: null;
}

export interface CreatedPreLaunchSnapshotResult {
  skipped: false;
  filePath: string;
  snapshot: PreLaunchSnapshotPayload;
}

export type CreatePreLaunchSnapshotResult =
  | SkippedPreLaunchSnapshotResult
  | CreatedPreLaunchSnapshotResult;

async function defaultSnapshotWriter(
  filePath: string,
  serializedJson: string
): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, serializedJson, "utf8");
}

function buildSnapshotFileName(database: string, timestamp: Date): string {
  const dbSlug =
    database
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "") || "db";
  const safeIso = timestamp.toISOString().replace(/[:.]/g, "-");
  return `pre-launch-snapshot-${dbSlug}-${safeIso}.json`;
}

/**
 * Mengekspor snapshot cadangan JSON bertanggal berisi metadata target tersamar,
 * hitungan pra-reset, daftar Staff non-GM, dan salinan Data Operasional,
 * atau melewatinya secara eksplisit saat skipBackup bernilai true.
 */
export async function createPreLaunchSnapshot(
  options: CreatePreLaunchSnapshotOptions
): Promise<CreatePreLaunchSnapshotResult> {
  const target = normalizeTargetIdentity(options.target);

  if (options.skipBackup === true) {
    return {
      skipped: true,
      filePath: null,
      snapshot: null,
    };
  }

  const timestamp = options.now ? options.now() : new Date();
  const writer = options.writeSnapshotFile ?? defaultSnapshotWriter;

  const [inspection, operationalData] = await Promise.all([
    options.store.readInspectionCounts(),
    options.store.readOperationalSnapshotData(),
  ]);

  const sortedStaff = sortStaffAccounts(
    inspection.staffAccounts.map(sanitizeStaffAccount)
  );
  const gmAccounts = sortedStaff.filter((account) => account.role === "GM");
  const nonGmStaff = sortedStaff.filter((account) => account.role !== "GM");

  const snapshot: PreLaunchSnapshotPayload = {
    schemaVersion: 1,
    createdAt: timestamp.toISOString(),
    target,
    preResetCounts: {
      operationalCounts: inspection.operationalCounts,
      totalOperationalRecords: sumOperationalDataCounts(
        inspection.operationalCounts
      ),
      nonGmStaffCount: nonGmStaff.length,
      masterCounts: inspection.masterCounts,
      totalMasterRecords: sumMasterDataCounts(inspection.masterCounts),
      gmCount: gmAccounts.length,
    },
    nonGmStaff,
    operationalData,
  };

  const filePath =
    options.outputPath ??
    path.join(
      options.outputDir ?? DEFAULT_PRE_LAUNCH_BACKUP_DIR,
      buildSnapshotFileName(target.database, timestamp)
    );

  const serializedJson = `${JSON.stringify(snapshot, null, 2)}\n`;
  await writer(filePath, serializedJson);

  return {
    skipped: false,
    filePath,
    snapshot,
  };
}

export const PRE_LAUNCH_RESET_CONFIRM_TOKEN = "RESET_OPERATIONAL_DATA" as const;

export interface ExecutePreLaunchResetOptions {
  store: PreLaunchResetStore;
  target: DatabaseTargetIdentity | string;
  execute?: boolean;
  confirmToken?: string;
  skipBackup?: boolean;
  backupDir?: string;
  backupFilePath?: string;
  writeSnapshotFile?: SnapshotWriter;
  now?: () => Date;
}

export interface PreLaunchExecutionReport {
  mode: "execute";
  executedAt: string;
  target: DatabaseTargetIdentity;
  backup: {
    skipped: boolean;
    filePath: string | null;
  };
  deleted: {
    operationalCounts: OperationalDataCounts;
    totalOperationalRecords: number;
    nonGmStaffCount: number;
    nonGmStaff: StaffAccountSummary[];
  };
  postReset: {
    operationalCounts: OperationalDataCounts;
    totalOperationalRecords: number;
    nonGmStaffCount: number;
  };
  preserved: {
    masterCounts: MasterDataCounts;
    totalMasterRecords: number;
    gmCount: number;
    gmAccounts: StaffAccountSummary[];
  };
  invariantsVerified: true;
}

function assertPostResetInvariants(params: {
  preMasterCounts: MasterDataCounts;
  preGmAccounts: StaffAccountSummary[];
  beforeMasterCounts: MasterDataCounts;
  beforeGmAccounts: StaffAccountSummary[];
  afterOperationalCounts: OperationalDataCounts;
  afterMasterCounts: MasterDataCounts;
  afterGmAccounts: StaffAccountSummary[];
  afterNonGmStaff: StaffAccountSummary[];
}): void {
  const operationalEntries = Object.entries(
    params.afterOperationalCounts
  ) as Array<[keyof OperationalDataCounts, number]>;
  const nonZeroOperational = operationalEntries.filter(
    ([, count]) => count !== 0
  );
  if (nonZeroOperational.length > 0) {
    const detail = nonZeroOperational
      .map(([key, count]) => `${key}=${count}`)
      .join(", ");
    throw new Error(
      `Pelanggaran invarian pasca-pembersihan: Data Operasional belum nol (${detail}). Transaksi dibatalkan.`
    );
  }

  if (params.afterNonGmStaff.length !== 0) {
    throw new Error(
      `Pelanggaran invarian pasca-pembersihan: masih tersisa ${params.afterNonGmStaff.length} akun Staff non-GM. Transaksi dibatalkan.`
    );
  }

  const sameGmCount =
    params.afterGmAccounts.length >= 1 &&
    params.afterGmAccounts.length === params.beforeGmAccounts.length &&
    params.afterGmAccounts.length === params.preGmAccounts.length;
  const sameGmIdentity =
    sameGmCount &&
    params.beforeGmAccounts.every(
      (gm, index) =>
        params.afterGmAccounts[index]?.id === gm.id &&
        params.afterGmAccounts[index]?.username === gm.username
    );

  if (!sameGmIdentity) {
    throw new Error(
      `Pelanggaran invarian pasca-pembersihan: jumlah atau identitas akun General Manager (GM) berubah (sebelum=${params.beforeGmAccounts.length}, sesudah=${params.afterGmAccounts.length}). Transaksi dibatalkan.`
    );
  }

  const masterKeys: Array<keyof MasterDataCounts> = [
    "brands",
    "outlets",
    "settings",
    "rewards",
    "outletMerchStocks",
  ];
  const driftedMaster = masterKeys.filter(
    (key) =>
      params.afterMasterCounts[key] !== params.beforeMasterCounts[key] ||
      params.afterMasterCounts[key] !== params.preMasterCounts[key]
  );

  if (driftedMaster.length > 0) {
    const detail = driftedMaster
      .map(
        (key) =>
          `${key}: sebelum=${params.beforeMasterCounts[key]}, sesudah=${params.afterMasterCounts[key]}`
      )
      .join("; ");
    throw new Error(
      `Pelanggaran invarian pasca-pembersihan: Data Master & Konfigurasi berubah (${detail}). Transaksi dibatalkan.`
    );
  }
}

/**
 * Mengeksekusi pembersihan pra-peluncuran setelah memverifikasi token konfirmasi eksplisit,
 * keberadaan akun General Manager, dan penulisan berkas snapshot cadangan.
 */
export async function executePreLaunchReset(
  options: ExecutePreLaunchResetOptions
): Promise<PreLaunchExecutionReport> {
  const target = normalizeTargetIdentity(options.target);

  if (options.execute !== true) {
    throw new Error(
      "Eksekusi pembersihan ditolak: bendera execute wajib diaktifkan secara eksplisit."
    );
  }

  if (options.confirmToken !== PRE_LAUNCH_RESET_CONFIRM_TOKEN) {
    throw new Error(
      `Eksekusi pembersihan ditolak: token konfirmasi wajib persis "${PRE_LAUNCH_RESET_CONFIRM_TOKEN}".`
    );
  }

  const preInspection = await options.store.readInspectionCounts();
  const preGmAccounts = preInspection.staffAccounts.filter(
    (account) => account.role === "GM"
  );

  if (preGmAccounts.length < 1) {
    throw new Error(
      "Eksekusi pembersihan ditolak: database target tidak memiliki akun General Manager (GM). Buat minimal 1 akun GM terlebih dahulu agar sistem tidak terkunci."
    );
  }

  const backupResult = await createPreLaunchSnapshot({
    store: options.store,
    target,
    skipBackup: options.skipBackup,
    outputDir: options.backupDir,
    outputPath: options.backupFilePath,
    writeSnapshotFile: options.writeSnapshotFile,
    now: options.now,
  });

  const txResult = await options.store.runInTransaction(async (txStore) => {
    const beforeTx = await txStore.readInspectionCounts();
    const beforeSortedStaff = sortStaffAccounts(
      beforeTx.staffAccounts.map(sanitizeStaffAccount)
    );
    const beforeGmAccounts = beforeSortedStaff.filter(
      (account) => account.role === "GM"
    );
    const beforeNonGmStaff = beforeSortedStaff.filter(
      (account) => account.role !== "GM"
    );

    if (beforeGmAccounts.length < 1) {
      throw new Error(
        "Eksekusi pembersihan dibatalkan: tidak ditemukan akun General Manager (GM) di dalam transaksi."
      );
    }

    // Urutan hapus atomik dari tabel anak ke induk sesuai relasi foreign key skema Prisma
    await txStore.deleteAllMemberChatMessages();
    await txStore.deleteAllMemberChatSessions();
    await txStore.deleteAllWaMessageLogs();
    await txStore.deleteAllOtpCodes();
    await txStore.deleteAllLoginAttempts();
    await txStore.deleteAllAuditLogs();
    await txStore.deleteAllPointLedgerEntries();
    await txStore.deleteAllRedemptionItems();
    await txStore.deleteAllRedemptions();
    await txStore.deleteAllTransactions();
    await txStore.deleteAllMembers();
    await txStore.deleteNonGmStaff();

    const afterTx = await txStore.readInspectionCounts();
    const afterSortedStaff = sortStaffAccounts(
      afterTx.staffAccounts.map(sanitizeStaffAccount)
    );
    const afterGmAccounts = afterSortedStaff.filter(
      (account) => account.role === "GM"
    );
    const afterNonGmStaff = afterSortedStaff.filter(
      (account) => account.role !== "GM"
    );

    assertPostResetInvariants({
      preMasterCounts: preInspection.masterCounts,
      preGmAccounts: sortStaffAccounts(
        preGmAccounts.map(sanitizeStaffAccount)
      ),
      beforeMasterCounts: beforeTx.masterCounts,
      beforeGmAccounts,
      afterOperationalCounts: afterTx.operationalCounts,
      afterMasterCounts: afterTx.masterCounts,
      afterGmAccounts,
      afterNonGmStaff,
    });

    return {
      beforeTx,
      beforeGmAccounts,
      beforeNonGmStaff,
      afterTx,
      afterGmAccounts,
      afterNonGmStaff,
    };
  });

  const executedAt = (options.now ? options.now() : new Date()).toISOString();

  return {
    mode: "execute",
    executedAt,
    target,
    backup: {
      skipped: backupResult.skipped,
      filePath: backupResult.filePath,
    },
    deleted: {
      operationalCounts: txResult.beforeTx.operationalCounts,
      totalOperationalRecords: sumOperationalDataCounts(
        txResult.beforeTx.operationalCounts
      ),
      nonGmStaffCount: txResult.beforeNonGmStaff.length,
      nonGmStaff: txResult.beforeNonGmStaff,
    },
    postReset: {
      operationalCounts: txResult.afterTx.operationalCounts,
      totalOperationalRecords: sumOperationalDataCounts(
        txResult.afterTx.operationalCounts
      ),
      nonGmStaffCount: txResult.afterNonGmStaff.length,
    },
    preserved: {
      masterCounts: txResult.afterTx.masterCounts,
      totalMasterRecords: sumMasterDataCounts(txResult.afterTx.masterCounts),
      gmCount: txResult.afterGmAccounts.length,
      gmAccounts: txResult.afterGmAccounts,
    },
    invariantsVerified: true,
  };
}
