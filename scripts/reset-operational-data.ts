import { loadEnvConfig } from "@next/env";
import { PrismaClient } from "@prisma/client";
import {
  createPrismaPreLaunchResetStore,
  type DatabaseTargetSource,
  DEFAULT_PRE_LAUNCH_BACKUP_DIR,
  executePreLaunchReset,
  inspectPreLaunchTarget,
  PRE_LAUNCH_RESET_CONFIRM_TOKEN,
  type PreLaunchDryRunReport,
  type PreLaunchExecutionReport,
  type PrismaPreLaunchClientLike,
  resolveDatabaseTargetUrl,
  type SnapshotWriter,
} from "@/lib/pre-launch-reset";

export interface ParsedResetCliArgs {
  help: boolean;
  mode: "dry-run" | "execute";
  targetUrl?: string;
  confirmToken?: string;
  skipBackup: boolean;
  backupDir?: string;
}

function redactPotentialSecretArg(rawArg: string): string {
  if (
    rawArg.includes("://") ||
    rawArg.includes("@") ||
    /password|secret|token|key=/i.test(rawArg)
  ) {
    return "<argumen-berpotensi-rahasia-disamarkan>";
  }
  return rawArg;
}

function redactSecretsFromErrorMessage(message: string): string {
  return message.replace(
    /\bpostgres(?:ql)?:\/\/[^\s"'`]+/gi,
    "<postgresql-url-disamarkan>"
  );
}

/**
 * Mengurai dan memvalidasi argumen CLI untuk pembersihan pra-peluncuran.
 * Mode default adalah --dry-run apabila --execute tidak disertakan.
 */
export function parseResetOperationalDataCliArgs(
  argv: string[]
): ParsedResetCliArgs {
  let help = false;
  let explicitDryRun = false;
  let explicitExecute = false;
  let targetUrl: string | undefined;
  let confirmToken: string | undefined;
  let skipBackup = false;
  let backupDir: string | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];

    if (arg === "--help" || arg === "-h") {
      help = true;
      continue;
    }

    if (arg === "--dry-run") {
      explicitDryRun = true;
      continue;
    }

    if (arg === "--execute") {
      explicitExecute = true;
      continue;
    }

    if (arg === "--skip-backup") {
      skipBackup = true;
      continue;
    }

    if (arg === "--target-url" || arg.startsWith("--target-url=")) {
      const value =
        arg === "--target-url"
          ? argv[i + 1]
          : arg.slice("--target-url=".length);
      if (arg === "--target-url") i += 1;
      if (!value || value.startsWith("--") || !value.trim()) {
        throw new Error(
          "Opsi --target-url wajib diikuti URL database PostgreSQL target."
        );
      }
      targetUrl = value;
      continue;
    }

    if (arg === "--confirm" || arg.startsWith("--confirm=")) {
      const value =
        arg === "--confirm" ? argv[i + 1] : arg.slice("--confirm=".length);
      if (arg === "--confirm") i += 1;
      if (value === undefined || value.startsWith("--")) {
        throw new Error(
          `Opsi --confirm wajib diikuti token konfirmasi "${PRE_LAUNCH_RESET_CONFIRM_TOKEN}".`
        );
      }
      confirmToken = value;
      continue;
    }

    if (arg === "--backup-dir" || arg.startsWith("--backup-dir=")) {
      const value =
        arg === "--backup-dir"
          ? argv[i + 1]
          : arg.slice("--backup-dir=".length);
      if (arg === "--backup-dir") i += 1;
      if (!value || value.startsWith("--") || !value.trim()) {
        throw new Error(
          "Opsi --backup-dir wajib diikuti jalur direktori penyimpanan cadangan."
        );
      }
      backupDir = value.trim();
      continue;
    }

    throw new Error(
      `Argumen CLI tidak dikenal: ${redactPotentialSecretArg(arg)}. Gunakan --help untuk panduan penggunaan.`
    );
  }

  if (explicitDryRun && explicitExecute) {
    throw new Error(
      "Opsi --dry-run dan --execute tidak boleh digunakan bersamaan."
    );
  }

  const mode: "dry-run" | "execute" = explicitExecute ? "execute" : "dry-run";

  if (!help && mode === "execute" && confirmToken !== PRE_LAUNCH_RESET_CONFIRM_TOKEN) {
    throw new Error(
      `Mode --execute wajib disertai --confirm ${PRE_LAUNCH_RESET_CONFIRM_TOKEN} secara persis.`
    );
  }

  return {
    help,
    mode,
    targetUrl,
    confirmToken,
    skipBackup,
    backupDir,
  };
}

function formatHelpUsage(): string {
  return [
    "=== CADANGAN & PEMBERSIHAN PRA-PELUNCURAN DATA OPERASIONAL ===",
    "",
    "Penggunaan:",
    "  npm run db:reset-operational -- [opsi]",
    "",
    "Opsi:",
    "  --dry-run                          Mode pratinjau baca-saja (default bila --execute tidak diberikan)",
    "  --target-url <postgresql-url>      URL database PostgreSQL target eksplisit (fallback: TARGET_DATABASE_URL -> DATABASE_URL -> DIRECT_URL)",
    `  --execute --confirm ${PRE_LAUNCH_RESET_CONFIRM_TOKEN}`,
    "                                     Menjalankan penghapusan atomik Data Operasional & Staff non-GM",
    "  --skip-backup                      Melewati penulisan berkas snapshot cadangan JSON lokal secara eksplisit",
    `  --backup-dir <path>                Direktori penyimpanan snapshot JSON (default: ${DEFAULT_PRE_LAUNCH_BACKUP_DIR})`,
    "  --help, -h                         Menampilkan panduan ini",
  ].join("\n");
}

function formatDryRunOutput(
  report: PreLaunchDryRunReport,
  source: DatabaseTargetSource
): string {
  const op = report.willDelete.operationalCounts;
  const master = report.willPreserve.masterCounts;
  const nonGmList =
    report.willDelete.nonGmStaff.length > 0
      ? report.willDelete.nonGmStaff
          .map((u) => `${u.username} (${u.role})`)
          .join(", ")
      : "(tidak ada)";
  const gmList =
    report.willPreserve.gmAccounts.length > 0
      ? report.willPreserve.gmAccounts.map((u) => u.username).join(", ")
      : "(BELUM ADA AKUN GM - EKSEKUSI AKAN DITOLAK)";

  const lines = [
    "=== PRATINJAU PRA-PELUNCURAN (MODE DRY-RUN / BACA-SAJA) ===",
    `Waktu inspeksi       : ${report.inspectedAt}`,
    `Target database      : ${report.target.displayLabel} (sumber: ${source})`,
    `Status akun GM       : ${report.hasGmAccount ? `SIAP (${report.willPreserve.gmCount} akun GM)` : "DIBLOKIR (0 akun GM)"}`,
    "",
    "[AKAN DIHAPUS — DATA OPERASIONAL]",
    `  - Pesan chat Member         : ${op.memberChatMessages}`,
    `  - Sesi chat Member          : ${op.memberChatSessions}`,
    `  - Log Pesan Ajakan Kembali  : ${op.waMessageLogs}`,
    `  - Kode OTP                  : ${op.otpCodes}`,
    `  - Percobaan login           : ${op.loginAttempts}`,
    `  - Log audit                 : ${op.auditLogs}`,
    `  - Buku Besar Poin           : ${op.pointLedgerEntries}`,
    `  - Item Penukaran            : ${op.redemptionItems}`,
    `  - Penukaran / Voucher       : ${op.redemptions}`,
    `  - Transaksi belanja         : ${op.transactions}`,
    `  - Profil Member             : ${op.members}`,
    `  Total Data Operasional      : ${report.willDelete.totalOperationalRecords}`,
    "",
    "[AKAN DIHAPUS — AKUN STAFF NON-GM]",
    `  - Jumlah Staff non-GM       : ${report.willDelete.nonGmStaffCount}`,
    `  - Daftar username           : ${nonGmList}`,
    "",
    "[TETAP DIPERTAHANKAN 100% — DATA MASTER & KONFIGURASI + GM]",
    `  - Brand                     : ${master.brands}`,
    `  - Outlet                    : ${master.outlets}`,
    `  - Setting aturan bisnis     : ${master.settings}`,
    `  - Katalog Reward            : ${master.rewards}`,
    `  - Stok Merchandise Outlet   : ${master.outletMerchStocks}`,
    `  - Akun General Manager (GM) : ${report.willPreserve.gmCount} [${gmList}]`,
    "",
    "Tidak ada data yang diubah dan tidak ada berkas cadangan yang ditulis pada mode dry-run.",
    `Untuk mengeksekusi pembersihan, jalankan dengan: --execute --confirm ${PRE_LAUNCH_RESET_CONFIRM_TOKEN}`,
  ];

  return lines.join("\n");
}

function formatExecutionOutput(
  report: PreLaunchExecutionReport,
  source: DatabaseTargetSource
): string {
  const op = report.deleted.operationalCounts;
  const master = report.preserved.masterCounts;
  const deletedNonGm =
    report.deleted.nonGmStaff.length > 0
      ? report.deleted.nonGmStaff
          .map((u) => `${u.username} (${u.role})`)
          .join(", ")
      : "(tidak ada)";
  const preservedGm = report.preserved.gmAccounts
    .map((u) => u.username)
    .join(", ");

  const lines = [
    "=== EKSEKUSI PEMBERSIHAN PRA-PELUNCURAN BERHASIL ===",
    `Waktu eksekusi       : ${report.executedAt}`,
    `Target database      : ${report.target.displayLabel} (sumber: ${source})`,
    `Cadangan pra-reset   : ${
      report.backup.skipped
        ? "DILEWATI SECARA EKSPLISIT (--skip-backup)"
        : report.backup.filePath
    }`,
    "",
    "[TELAH DIHAPUS ATOMIK]",
    `  - Total Data Operasional    : ${report.deleted.totalOperationalRecords} -> ${report.postReset.totalOperationalRecords} (Member=${op.members}, Transaksi=${op.transactions}, Buku Besar Poin=${op.pointLedgerEntries}, Penukaran=${op.redemptions})`,
    `  - Akun Staff non-GM         : ${report.deleted.nonGmStaffCount} -> ${report.postReset.nonGmStaffCount} [${deletedNonGm}]`,
    "",
    "[INVARIAN TERVERIFIKASI UTUH 100%]",
    `  - Brand=${master.brands}, Outlet=${master.outlets}, Setting=${master.settings}, Reward=${master.rewards}, Stok Merchandise Outlet=${master.outletMerchStocks}`,
    `  - Akun General Manager (GM) : ${report.preserved.gmCount} [${preservedGm}]`,
    "  - Kode Member baru pertama  : MBR-000001",
  ];

  return lines.join("\n");
}

export interface CliPrismaClient extends PrismaPreLaunchClientLike {
  $disconnect(): Promise<void>;
}

export interface RunResetOperationalDataCliOptions {
  argv: string[];
  env?: Record<string, string | undefined>;
  createPrismaClient?: (resolvedTargetUrl: string) => CliPrismaClient;
  writeSnapshotFile?: SnapshotWriter;
  now?: () => Date;
  stdout?: (message: string) => void;
  stderr?: (message: string) => void;
}

export type ResetCliRunResult =
  | { exitCode: 0; mode: "help"; report: null }
  | { exitCode: 0; mode: "dry-run"; report: PreLaunchDryRunReport }
  | { exitCode: 0; mode: "execute"; report: PreLaunchExecutionReport }
  | { exitCode: 1; mode: "error"; errorMessage: string; report: null };

function defaultCreatePrismaClient(resolvedTargetUrl: string): CliPrismaClient {
  return new PrismaClient({
    datasources: {
      db: {
        url: resolvedTargetUrl,
      },
    },
  });
}

/**
 * Menjalankan alur CLI pra-peluncuran (inspeksi dry-run default atau eksekusi atomik terkonfirmasi)
 * terhadap database target yang dipilih.
 */
export async function runResetOperationalDataCli(
  options: RunResetOperationalDataCliOptions
): Promise<ResetCliRunResult> {
  const stdout = options.stdout ?? ((msg: string) => console.log(msg));
  const stderr = options.stderr ?? ((msg: string) => console.error(msg));
  const createClient = options.createPrismaClient ?? defaultCreatePrismaClient;

  try {
    const parsed = parseResetOperationalDataCliArgs(options.argv);

    if (parsed.help) {
      stdout(formatHelpUsage());
      return { exitCode: 0, mode: "help", report: null };
    }

    const resolved = resolveDatabaseTargetUrl({
      targetUrl: parsed.targetUrl,
      env: options.env ?? process.env,
    });

    const client = createClient(resolved.connectionUrl);
    try {
      const store = createPrismaPreLaunchResetStore(client);

      if (parsed.mode === "dry-run") {
        const report = await inspectPreLaunchTarget({
          store,
          target: resolved.target,
          now: options.now,
        });
        stdout(formatDryRunOutput(report, resolved.source));
        return { exitCode: 0, mode: "dry-run", report };
      }

      const report = await executePreLaunchReset({
        store,
        target: resolved.target,
        execute: true,
        confirmToken: parsed.confirmToken,
        skipBackup: parsed.skipBackup,
        backupDir: parsed.backupDir,
        writeSnapshotFile: options.writeSnapshotFile,
        now: options.now,
      });
      stdout(formatExecutionOutput(report, resolved.source));
      return { exitCode: 0, mode: "execute", report };
    } finally {
      await client.$disconnect();
    }
  } catch (err) {
    const rawMessage =
      err instanceof Error ? err.message : "Terjadi kesalahan tidak terduga.";
    const safeMessage = redactSecretsFromErrorMessage(rawMessage);
    stderr(`❌ Gagal menjalankan pra-peluncuran: ${safeMessage}`);
    return {
      exitCode: 1,
      mode: "error",
      errorMessage: safeMessage,
      report: null,
    };
  }
}

if (require.main === module) {
  loadEnvConfig(process.cwd());
  runResetOperationalDataCli({
    argv: process.argv.slice(2),
    env: process.env,
  })
    .then((result) => {
      if (result.exitCode !== 0) {
        process.exitCode = result.exitCode;
      }
    })
    .catch(() => {
      process.exitCode = 1;
    });
}
