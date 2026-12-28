import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { PrismaClient, Role } from "@prisma/client";
import { getNextMemberCode } from "@/lib/member-service";
import {
  createPreLaunchSnapshot,
  createPrismaPreLaunchResetStore,
  executePreLaunchReset,
  inspectPreLaunchTarget,
  parseDatabaseTarget,
  PRE_LAUNCH_RESET_CONFIRM_TOKEN,
  type PreLaunchResetStore,
  resolveDatabaseTargetUrl,
} from "@/lib/pre-launch-reset";
import {
  parseResetOperationalDataCliArgs,
  runResetOperationalDataCli,
} from "./reset-operational-data";

async function runTests() {
  console.log("=== UJI PRA-PELUNCURAN: INSPEKSI TARGET & SNAPSHOT CADANGAN ===");

  // Slice 1: Penyamaran URL PostgreSQL standar (Neon & lokal dengan port) tanpa membocorkan kredensial/query token
  {
    const neonUrl =
      "postgresql://neondb_owner:SuperSecretNeonPass99!@ep-cool-darkness-a1b2c3-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require&api_key=TopSecretToken";
    const neonTarget = parseDatabaseTarget(neonUrl);

    assert.deepEqual(neonTarget, {
      protocol: "postgresql",
      host: "ep-cool-darkness-a1b2c3-pooler.ap-southeast-1.aws.neon.tech",
      port: null,
      database: "neondb",
      displayLabel:
        "ep-cool-darkness-a1b2c3-pooler.ap-southeast-1.aws.neon.tech/neondb",
    });

    const serializedNeon = JSON.stringify(neonTarget);
    assert.equal(serializedNeon.includes("neondb_owner"), false);
    assert.equal(serializedNeon.includes("SuperSecretNeonPass99"), false);
    assert.equal(serializedNeon.includes("TopSecretToken"), false);
    assert.equal(serializedNeon.includes("sslmode"), false);

    const localUrl =
      "postgres://kopi_admin:LocalDevSecret123@localhost:5432/kopi_nuri_dev?schema=public";
    const localTarget = parseDatabaseTarget(localUrl);

    assert.deepEqual(localTarget, {
      protocol: "postgres",
      host: "localhost",
      port: 5432,
      database: "kopi_nuri_dev",
      displayLabel: "localhost:5432/kopi_nuri_dev",
    });
    assert.equal(JSON.stringify(localTarget).includes("LocalDevSecret123"), false);
    assert.equal(JSON.stringify(localTarget).includes("kopi_admin"), false);

    console.log("✔ 1. Penyamaran URL PostgreSQL standar (Neon & lokal) lolos");
  }

  // Slice 2: Berbagai variasi URL PostgreSQL & penolakan URL tidak valid tanpa membocorkan password di pesan error
  {
    const encodedCredsUrl =
      "postgresql://owner%40team:P%40ss%3Aw%2Frd%3F%2399@ep-encoded.aws.neon.tech:6543/kopi_prod?pgbouncer=true&password=LeakAttemptInQuery";
    assert.deepEqual(parseDatabaseTarget(encodedCredsUrl), {
      protocol: "postgresql",
      host: "ep-encoded.aws.neon.tech",
      port: 6543,
      database: "kopi_prod",
      displayLabel: "ep-encoded.aws.neon.tech:6543/kopi_prod",
    });

    const unencodedAtInPassUrl =
      "postgresql://dbuser:MyRaw@Pass123@db.internal.kopinuri.id:5433/kopi_staging?sslmode=require";
    const parsedRawAt = parseDatabaseTarget(unencodedAtInPassUrl);
    assert.deepEqual(parsedRawAt, {
      protocol: "postgresql",
      host: "db.internal.kopinuri.id",
      port: 5433,
      database: "kopi_staging",
      displayLabel: "db.internal.kopinuri.id:5433/kopi_staging",
    });
    assert.equal(JSON.stringify(parsedRawAt).includes("MyRaw"), false);
    assert.equal(JSON.stringify(parsedRawAt).includes("Pass123"), false);

    const noCredsUrl = "postgresql://127.0.0.1:5432/kopi_local";
    assert.deepEqual(parseDatabaseTarget(noCredsUrl), {
      protocol: "postgresql",
      host: "127.0.0.1",
      port: 5432,
      database: "kopi_local",
      displayLabel: "127.0.0.1:5432/kopi_local",
    });

    const userOnlyUppercaseUrl =
      "POSTGRES://readonly_user@db.example.com/analytics_db";
    const parsedUserOnly = parseDatabaseTarget(userOnlyUppercaseUrl);
    assert.deepEqual(parsedUserOnly, {
      protocol: "postgres",
      host: "db.example.com",
      port: null,
      database: "analytics_db",
      displayLabel: "db.example.com/analytics_db",
    });
    assert.equal(JSON.stringify(parsedUserOnly).includes("readonly_user"), false);

    const socketHostUrl =
      "postgresql://app_user:SocketSecret88@/kopi_cloudsql?host=/cloudsql/bento-group:asia-southeast2:pg-main";
    const parsedSocket = parseDatabaseTarget(socketHostUrl);
    assert.deepEqual(parsedSocket, {
      protocol: "postgresql",
      host: "/cloudsql/bento-group:asia-southeast2:pg-main",
      port: null,
      database: "kopi_cloudsql",
      displayLabel:
        "/cloudsql/bento-group:asia-southeast2:pg-main/kopi_cloudsql",
    });
    assert.equal(JSON.stringify(parsedSocket).includes("SocketSecret88"), false);

    const invalidCases = [
      {
        label: "skema non-PostgreSQL",
        url: "mysql://root:NeverLeakMysqlPass@db.example.com:3306/kopi",
        secret: "NeverLeakMysqlPass",
      },
      {
        label: "tanpa nama database",
        url: "postgresql://neondb_owner:NeverLeakEmptyDbPass@ep-xyz.aws.neon.tech/?sslmode=require",
        secret: "NeverLeakEmptyDbPass",
      },
      {
        label: "tanpa host",
        url: "postgresql://neondb_owner:NeverLeakNoHostPass@/neondb",
        secret: "NeverLeakNoHostPass",
      },
      {
        label: "kosong",
        url: "   ",
        secret: "",
      },
    ];

    for (const testCase of invalidCases) {
      let caughtError: Error | null = null;
      try {
        parseDatabaseTarget(testCase.url);
      } catch (err) {
        caughtError = err as Error;
      }
      assert.ok(
        caughtError,
        `Kasus URL tidak valid (${testCase.label}) wajib ditolak`
      );
      if (testCase.secret) {
        assert.equal(
          caughtError.message.includes(testCase.secret),
          false,
          `Pesan error untuk (${testCase.label}) dilarang membocorkan rahasia`
        );
        assert.equal(
          (caughtError.stack ?? "").includes(testCase.secret),
          false,
          `Stack error untuk (${testCase.label}) dilarang membocorkan rahasia`
        );
      }
    }

    console.log(
      "✔ 2. Variasi URL PostgreSQL & penolakan URL tidak valid tanpa bocor kredensial lolos"
    );
  }

  // Slice 3: Resolusi URL database target (eksplisit -> TARGET_DATABASE_URL -> DATABASE_URL -> DIRECT_URL)
  {
    const sampleEnv = {
      TARGET_DATABASE_URL:
        "postgresql://env_user:EnvTargetSecret@ep-target-env.aws.neon.tech/neondb_target?sslmode=require",
      DATABASE_URL:
        "postgresql://local_user:LocalDbSecret@localhost:5432/kopi_nuri_local",
      DIRECT_URL:
        "postgresql://direct_user:DirectDbSecret@ep-direct.aws.neon.tech/neondb_direct",
    };

    const fromExplicit = resolveDatabaseTargetUrl({
      targetUrl:
        "postgresql://prod_user:ExplicitProdSecret@ep-live-web.aws.neon.tech/neondb_live?sslmode=require",
      env: sampleEnv,
    });
    assert.equal(fromExplicit.source, "explicit");
    assert.equal(
      fromExplicit.target.displayLabel,
      "ep-live-web.aws.neon.tech/neondb_live"
    );
    assert.equal(
      JSON.stringify(fromExplicit.target).includes("ExplicitProdSecret"),
      false
    );

    const fromTargetEnv = resolveDatabaseTargetUrl({
      targetUrl: "   ",
      env: sampleEnv,
    });
    assert.equal(fromTargetEnv.source, "TARGET_DATABASE_URL");
    assert.equal(
      fromTargetEnv.target.displayLabel,
      "ep-target-env.aws.neon.tech/neondb_target"
    );

    const fromDatabaseUrl = resolveDatabaseTargetUrl({
      env: {
        DATABASE_URL: sampleEnv.DATABASE_URL,
        DIRECT_URL: sampleEnv.DIRECT_URL,
      },
    });
    assert.equal(fromDatabaseUrl.source, "DATABASE_URL");
    assert.equal(
      fromDatabaseUrl.target.displayLabel,
      "localhost:5432/kopi_nuri_local"
    );

    const fromDirectUrl = resolveDatabaseTargetUrl({
      env: {
        DIRECT_URL: sampleEnv.DIRECT_URL,
      },
    });
    assert.equal(fromDirectUrl.source, "DIRECT_URL");
    assert.equal(
      fromDirectUrl.target.displayLabel,
      "ep-direct.aws.neon.tech/neondb_direct"
    );

    assert.throws(
      () => resolveDatabaseTargetUrl({ env: {} }),
      /URL database target/i,
      "Harus menolak jika tidak ada URL database target maupun env fallback"
    );

    console.log(
      "✔ 3. Prioritas pemilihan URL database target & fallback env lolos"
    );
  }

  // Slice 4: Pratinjau dry-run menghitung seluruh Data Operasional, memisahkan Staff non-GM vs GM,
  // menghitung Data Master & Konfigurasi, tidak membocorkan passwordHash/kredensial URL, dan tidak mengubah data
  {
    // Verifikasi kompatibilitas tipe langsung dengan PrismaClient asli tanpa membuka koneksi jaringan
    const assertPrismaClientCompatible: (
      client: PrismaClient
    ) => PreLaunchResetStore = createPrismaPreLaunchResetStore;
    assert.equal(typeof assertPrismaClientCompatible, "function");

    const fixedDate = new Date("2026-12-28T05:00:00.000Z");

    function makeItems<T>(count: number, factory: (index: number) => T): T[] {
      return Array.from({ length: count }, (_, idx) => factory(idx + 1));
    }

    const rawUsers: Array<{
      id: string;
      username: string;
      name: string;
      passwordHash: string;
      role: Role;
      isActive: boolean;
      sessionVersion: number;
      brandId: string | null;
      branchId: string | null;
      createdAt: Date;
    }> = [
      {
        id: "user-sm-1",
        username: "admin",
        name: "SM Default Dev",
        passwordHash: "$2b$12$SecretSmHashDoNotLeak",
        role: "SM",
        isActive: true,
        sessionVersion: 1,
        brandId: "brand-1",
        branchId: "branch-1",
        createdAt: fixedDate,
      },
      {
        id: "user-gm-1",
        username: "gm_bento",
        name: "General Manager Bento",
        passwordHash: "$2b$12$SecretGmHashDoNotLeak",
        role: "GM",
        isActive: true,
        sessionVersion: 1,
        brandId: null,
        branchId: null,
        createdAt: fixedDate,
      },
      {
        id: "user-cashier-2",
        username: "kasir_malam",
        name: "Kasir Shift Malam",
        passwordHash: "$2b$12$SecretCashierHashDoNotLeak2",
        role: "CASHIER",
        isActive: false,
        sessionVersion: 1,
        brandId: "brand-1",
        branchId: "branch-1",
        createdAt: fixedDate,
      },
      {
        id: "user-cashier-1",
        username: "kasir",
        name: "Kasir Default Dev",
        passwordHash: "$2b$12$SecretCashierHashDoNotLeak1",
        role: "CASHIER",
        isActive: true,
        sessionVersion: 1,
        brandId: "brand-1",
        branchId: "branch-1",
        createdAt: fixedDate,
      },
    ];

    const fakeDataset = {
      brands: makeItems(5, (i) => ({ id: `brand-${i}` })),
      branches: makeItems(16, (i) => ({ id: `branch-${i}` })),
      settings: makeItems(45, (i) => ({ id: `setting-${i}` })),
      rewards: makeItems(12, (i) => ({ id: `reward-${i}` })),
      branchRewardStocks: makeItems(9, (i) => ({ id: `stock-${i}` })),
      users: rawUsers,
      memberChatMessages: makeItems(4, (i) => ({
        id: `chat-msg-${i}`,
        sessionId: "chat-sess-1",
        sender: "MEMBER" as const,
        content: `Pesan bantuan #${i}`,
        needsEscalation: false,
        createdAt: fixedDate,
      })),
      memberChatSessions: makeItems(2, (i) => ({
        id: `chat-sess-${i}`,
        brandId: "brand-1",
        branchId: "branch-1",
        memberId: "member-1",
        status: "OPEN" as const,
        escalatedAt: null,
        escalationReason: null,
        escalatedToPhone: null,
        createdAt: fixedDate,
        updatedAt: fixedDate,
      })),
      waMessageLogs: makeItems(3, (i) => ({
        id: `wa-log-${i}`,
        brandId: "brand-1",
        memberId: "member-1",
        templateName: "comeback",
        status: "SKIPPED" as const,
        waMessageId: null,
        error: null,
        createdAt: fixedDate,
      })),
      otpCodes: makeItems(1, (i) => ({
        id: `otp-${i}`,
        brandId: "brand-1",
        purpose: "REGISTER",
        phone: "628123456789",
        codeHash: "$2b$10$SecretOtpCodeHashNeverLeak",
        expiresAt: fixedDate,
        usedAt: null,
        attempts: 0,
        createdAt: fixedDate,
      })),
      loginAttempts: makeItems(5, (i) => ({
        id: `attempt-${i}`,
        key: `login:user-${i}`,
        count: 2,
        lockedUntil: null,
        updatedAt: fixedDate,
      })),
      auditLogs: makeItems(6, (i) => ({
        id: `audit-${i}`,
        brandId: "brand-1",
        branchId: "branch-1",
        actorId: "user-sm-1",
        action: "POINTS_ADJUSTED",
        targetType: "Member",
        targetId: "member-1",
        reason: "Uji coba pra-launch",
        metadata: { delta: 10 },
        createdAt: fixedDate,
      })),
      pointLedger: makeItems(9, (i) => ({
        id: `ledger-${i}`,
        brandId: "brand-1",
        branchId: "branch-1",
        memberId: "member-1",
        points: 10,
        type: "BONUS" as const,
        note: "Bonus daftar",
        transactionId: null,
        redemptionId: null,
        createdById: null,
        createdAt: fixedDate,
      })),
      redemptionItems: makeItems(7, (i) => ({
        id: `redemption-item-${i}`,
        redemptionId: "redemption-1",
        rewardId: "reward-1",
        slot: "DRINK" as const,
        createdAt: fixedDate,
      })),
      redemptions: makeItems(8, (i) => ({
        id: `redemption-${i}`,
        brandId: "brand-1",
        branchId: "branch-1",
        memberId: "member-1",
        rewardId: "reward-1",
        pointsSpent: 100,
        voucherCode: `VCR-000${i}`,
        status: "USED" as const,
        shift: "PAGI" as const,
        usedAt: fixedDate,
        usedById: "user-cashier-1",
        cancelledAt: null,
        cancelledById: null,
        cancelReason: null,
        createdAt: fixedDate,
      })),
      transactions: makeItems(11, (i) => ({
        id: `tx-${i}`,
        brandId: "brand-1",
        memberId: "member-1",
        cashierId: "user-cashier-1",
        branchId: "branch-1",
        shift: "PAGI" as const,
        amount: 25000,
        pointsEarned: 10,
        idempotencyKey: `idem-${i}`,
        isVoided: false,
        voidedAt: null,
        voidedById: null,
        voidReason: null,
        createdAt: fixedDate,
      })),
      members: makeItems(10, (i) => ({
        id: `member-${i}`,
        brandId: "brand-1",
        branchId: "branch-1",
        code: `MBR-${String(i).padStart(6, "0")}`,
        name: `Member Uji ${i}`,
        phone: `62812000000${i}`,
        email: `member${i}@example.com`,
        pinHash: "$2b$10$SecretMemberPinHashNeverLeak",
        source: "SELF" as const,
        segment: "UMUM" as const,
        isActive: true,
        tokenVersion: 1,
        waOptIn: true,
        waOptInAt: fixedDate,
        termsAcceptedAt: fixedDate,
        lastVisitAt: fixedDate,
        lastWaSentAt: null,
        createdAt: fixedDate,
      })),
    };

    const snapshotBeforeDryRun = structuredClone(fakeDataset);

    const fakePrismaClient = {
      brand: { count: async () => fakeDataset.brands.length },
      branch: { count: async () => fakeDataset.branches.length },
      setting: { count: async () => fakeDataset.settings.length },
      reward: { count: async () => fakeDataset.rewards.length },
      branchRewardStock: {
        count: async () => fakeDataset.branchRewardStocks.length,
      },
      user: {
        findMany: async () => [...fakeDataset.users],
      },
      memberChatMessage: {
        count: async () => fakeDataset.memberChatMessages.length,
        findMany: async () => [...fakeDataset.memberChatMessages],
      },
      memberChatSession: {
        count: async () => fakeDataset.memberChatSessions.length,
        findMany: async () => [...fakeDataset.memberChatSessions],
      },
      waMessageLog: {
        count: async () => fakeDataset.waMessageLogs.length,
        findMany: async () => [...fakeDataset.waMessageLogs],
      },
      otpCode: {
        count: async () => fakeDataset.otpCodes.length,
        findMany: async () => [...fakeDataset.otpCodes],
      },
      loginAttempt: {
        count: async () => fakeDataset.loginAttempts.length,
        findMany: async () => [...fakeDataset.loginAttempts],
      },
      auditLog: {
        count: async () => fakeDataset.auditLogs.length,
        findMany: async () => [...fakeDataset.auditLogs],
      },
      pointLedger: {
        count: async () => fakeDataset.pointLedger.length,
        findMany: async () => [...fakeDataset.pointLedger],
      },
      redemptionItem: {
        count: async () => fakeDataset.redemptionItems.length,
        findMany: async () => [...fakeDataset.redemptionItems],
      },
      redemption: {
        count: async () => fakeDataset.redemptions.length,
        findMany: async () => [...fakeDataset.redemptions],
      },
      transaction: {
        count: async () => fakeDataset.transactions.length,
        findMany: async () => [...fakeDataset.transactions],
      },
      member: {
        count: async () => fakeDataset.members.length,
        findMany: async () => [...fakeDataset.members],
      },
    };

    const store = createPrismaPreLaunchResetStore(fakePrismaClient);
    const report = await inspectPreLaunchTarget({
      store,
      target:
        "postgresql://neondb_owner:DryRunSecretPass@ep-prod-web.ap-southeast-1.aws.neon.tech/neondb?sslmode=require",
      now: () => fixedDate,
    });

    assert.equal(report.mode, "dry-run");
    assert.equal(report.inspectedAt, "2026-12-28T05:00:00.000Z");
    assert.equal(
      report.target.displayLabel,
      "ep-prod-web.ap-southeast-1.aws.neon.tech/neondb"
    );
    assert.equal(report.hasGmAccount, true);

    assert.deepEqual(report.willDelete.operationalCounts, {
      memberChatMessages: 4,
      memberChatSessions: 2,
      waMessageLogs: 3,
      otpCodes: 1,
      loginAttempts: 5,
      auditLogs: 6,
      pointLedgerEntries: 9,
      redemptionItems: 7,
      redemptions: 8,
      transactions: 11,
      members: 10,
    });
    assert.equal(report.willDelete.totalOperationalRecords, 66);

    assert.equal(report.willDelete.nonGmStaffCount, 3);
    assert.deepEqual(
      report.willDelete.nonGmStaff.map((u) => ({
        username: u.username,
        role: u.role,
      })),
      [
        { username: "admin", role: "SM" },
        { username: "kasir", role: "CASHIER" },
        { username: "kasir_malam", role: "CASHIER" },
      ]
    );

    assert.deepEqual(report.willPreserve.masterCounts, {
      brands: 5,
      outlets: 16,
      settings: 45,
      rewards: 12,
      outletMerchStocks: 9,
    });
    assert.equal(report.willPreserve.totalMasterRecords, 87);
    assert.equal(report.willPreserve.gmCount, 1);
    assert.deepEqual(
      report.willPreserve.gmAccounts.map((u) => ({
        username: u.username,
        role: u.role,
      })),
      [{ username: "gm_bento", role: "GM" }]
    );

    const serializedReport = JSON.stringify(report);
    assert.equal(serializedReport.includes("DryRunSecretPass"), false);
    assert.equal(serializedReport.includes("neondb_owner"), false);
    assert.equal(serializedReport.includes("SecretGmHashDoNotLeak"), false);
    assert.equal(serializedReport.includes("SecretSmHashDoNotLeak"), false);
    assert.equal(serializedReport.includes("SecretCashierHashDoNotLeak"), false);
    assert.equal(serializedReport.includes("passwordHash"), false);

    // Dry-run tidak boleh memutasi satu pun data
    assert.deepEqual(fakeDataset, snapshotBeforeDryRun);

    // Jika akun GM belum ada di database target, hasGmAccount wajib false
    const storeWithoutGm = createPrismaPreLaunchResetStore({
      ...fakePrismaClient,
      user: {
        findMany: async () =>
          fakeDataset.users.filter((u) => u.role !== "GM"),
      },
    });
    const reportWithoutGm = await inspectPreLaunchTarget({
      store: storeWithoutGm,
      target: report.target,
      now: () => fixedDate,
    });
    assert.equal(reportWithoutGm.hasGmAccount, false);
    assert.equal(reportWithoutGm.willPreserve.gmCount, 0);
    assert.equal(reportWithoutGm.willDelete.nonGmStaffCount, 3);

    console.log(
      "✔ 4. Laporan dry-run memisahkan Data Operasional & Staff non-GM vs Data Master & GM secara akurat tanpa mutasi"
    );

    // Slice 5: Snapshot cadangan pra-reset menulis berkas JSON bertanggal ke disk berisi target tersamar,
    // hitungan pra-reset, daftar Staff non-GM, dan salinan Data Operasional tanpa bocor kredensial/hash
    const tempDir = await mkdtemp(
      path.join(os.tmpdir(), "kopi-nuri-prelaunch-test-")
    );
    try {
      const snapshotTime = new Date("2026-12-28T05:30:15.000Z");
      const snapshotResult = await createPreLaunchSnapshot({
        store,
        target:
          "postgresql://neondb_owner:SnapshotUrlSecret99@ep-prod-web.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&token=QuerySecretToken",
        outputDir: tempDir,
        now: () => snapshotTime,
      });

      assert.equal(snapshotResult.skipped, false);
      assert.ok(snapshotResult.filePath);
      assert.equal(path.dirname(snapshotResult.filePath), tempDir);
      assert.match(
        path.basename(snapshotResult.filePath),
        /^pre-launch-snapshot-neondb-2026-12-28T05-30-15-000Z\.json$/
      );

      const rawSnapshotFile = await readFile(snapshotResult.filePath, "utf8");
      assert.equal(rawSnapshotFile.includes("SnapshotUrlSecret99"), false);
      assert.equal(rawSnapshotFile.includes("QuerySecretToken"), false);
      assert.equal(rawSnapshotFile.includes("neondb_owner"), false);
      assert.equal(rawSnapshotFile.includes("SecretGmHashDoNotLeak"), false);
      assert.equal(rawSnapshotFile.includes("SecretSmHashDoNotLeak"), false);
      assert.equal(
        rawSnapshotFile.includes("SecretCashierHashDoNotLeak"),
        false
      );
      assert.equal(
        rawSnapshotFile.includes("SecretMemberPinHashNeverLeak"),
        false
      );
      assert.equal(
        rawSnapshotFile.includes("SecretOtpCodeHashNeverLeak"),
        false
      );
      assert.equal(rawSnapshotFile.includes('"passwordHash"'), false);
      assert.equal(rawSnapshotFile.includes('"pinHash"'), false);
      assert.equal(rawSnapshotFile.includes('"codeHash"'), false);

      const parsedFile = JSON.parse(rawSnapshotFile);
      assert.equal(parsedFile.schemaVersion, 1);
      assert.equal(parsedFile.createdAt, "2026-12-28T05:30:15.000Z");
      assert.deepEqual(parsedFile.target, {
        protocol: "postgresql",
        host: "ep-prod-web.ap-southeast-1.aws.neon.tech",
        port: null,
        database: "neondb",
        displayLabel: "ep-prod-web.ap-southeast-1.aws.neon.tech/neondb",
      });
      assert.deepEqual(parsedFile.preResetCounts, {
        operationalCounts: {
          memberChatMessages: 4,
          memberChatSessions: 2,
          waMessageLogs: 3,
          otpCodes: 1,
          loginAttempts: 5,
          auditLogs: 6,
          pointLedgerEntries: 9,
          redemptionItems: 7,
          redemptions: 8,
          transactions: 11,
          members: 10,
        },
        totalOperationalRecords: 66,
        nonGmStaffCount: 3,
        masterCounts: {
          brands: 5,
          outlets: 16,
          settings: 45,
          rewards: 12,
          outletMerchStocks: 9,
        },
        totalMasterRecords: 87,
        gmCount: 1,
      });

      assert.deepEqual(
        parsedFile.nonGmStaff.map(
          (u: { username: string; role: string }) => u.username
        ),
        ["admin", "kasir", "kasir_malam"]
      );

      assert.equal(parsedFile.operationalData.memberChatMessages.length, 4);
      assert.equal(parsedFile.operationalData.memberChatSessions.length, 2);
      assert.equal(parsedFile.operationalData.waMessageLogs.length, 3);
      assert.equal(parsedFile.operationalData.otpCodes.length, 1);
      assert.equal(parsedFile.operationalData.loginAttempts.length, 5);
      assert.equal(parsedFile.operationalData.auditLogs.length, 6);
      assert.equal(parsedFile.operationalData.pointLedgerEntries.length, 9);
      assert.equal(parsedFile.operationalData.redemptionItems.length, 7);
      assert.equal(parsedFile.operationalData.redemptions.length, 8);
      assert.equal(parsedFile.operationalData.transactions.length, 11);
      assert.equal(parsedFile.operationalData.members.length, 10);

      assert.equal(parsedFile.operationalData.members[0].code, "MBR-000001");
      assert.equal(parsedFile.operationalData.transactions[0].amount, 25000);
      assert.equal(
        parsedFile.operationalData.memberChatMessages[0].content,
        "Pesan bantuan #1"
      );

      console.log(
        "✔ 5. Pembuatan berkas snapshot cadangan JSON bertanggal & penyaringan field rahasia lolos"
      );

      // Slice 6: Opsi eksplisit skipBackup melewati penulisan berkas, dan kegagalan tulis dipropagasi bila backup aktif
      const skipDir = path.join(tempDir, "skip-dir");
      const skippedResult = await createPreLaunchSnapshot({
        store,
        target:
          "postgresql://neondb_owner:SkipSecret@ep-prod-web.ap-southeast-1.aws.neon.tech/neondb?sslmode=require",
        outputDir: skipDir,
        skipBackup: true,
      });

      assert.deepEqual(skippedResult, {
        skipped: true,
        filePath: null,
        snapshot: null,
      });

      await assert.rejects(
        () => readdir(skipDir),
        /ENOENT/,
        "Direktori cadangan tidak boleh dibuat saat skipBackup: true"
      );

      await assert.rejects(
        () =>
          createPreLaunchSnapshot({
            store,
            target: report.target,
            skipBackup: false,
            outputDir: tempDir,
            writeSnapshotFile: async () => {
              throw new Error("ENOSPC: ruang penyimpanan lokal penuh");
            },
          }),
        /ENOSPC: ruang penyimpanan lokal penuh/,
        "Kegagalan penulisan snapshot wajib melempar error agar penghapusan dibatalkan"
      );

      console.log(
        "✔ 6. Pelewatan eksplisit skipBackup & propagasi kegagalan tulis snapshot lolos"
      );
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  }

  // Helper pembuat database in-memory transaksional dengan pemeriksaan foreign key nyata
  function createTransactionalFakePrismaFixture(options?: {
    includeGm?: boolean;
  }) {
    const includeGm = options?.includeGm ?? true;
    const fixedDate = new Date("2026-12-28T06:00:00.000Z");

    function makeItems<T>(count: number, factory: (index: number) => T): T[] {
      return Array.from({ length: count }, (_, idx) => factory(idx + 1));
    }

    type FakeUserRecord = {
      id: string;
      username: string;
      name: string;
      passwordHash: string;
      role: Role;
      isActive: boolean;
      sessionVersion: number;
      brandId: string | null;
      branchId: string | null;
      createdAt: Date;
    };

    const initialUsers: FakeUserRecord[] = [
      ...(includeGm
        ? [
            {
              id: "user-gm-1",
              username: "gm_bento",
              name: "General Manager Bento",
              passwordHash: "$2b$12$SecretGmHashDoNotLeak",
              role: "GM" as Role,
              isActive: true,
              sessionVersion: 1,
              brandId: null,
              branchId: null,
              createdAt: fixedDate,
            },
          ]
        : []),
      {
        id: "user-sm-1",
        username: "admin",
        name: "SM Default Dev",
        passwordHash: "$2b$12$SecretSmHashDoNotLeak",
        role: "SM" as Role,
        isActive: true,
        sessionVersion: 1,
        brandId: "brand-1",
        branchId: "branch-1",
        createdAt: fixedDate,
      },
      {
        id: "user-cashier-1",
        username: "kasir",
        name: "Kasir Default Dev",
        passwordHash: "$2b$12$SecretCashierHashDoNotLeak",
        role: "CASHIER" as Role,
        isActive: true,
        sessionVersion: 1,
        brandId: "brand-1",
        branchId: "branch-1",
        createdAt: fixedDate,
      },
    ];

    let state = {
      brands: makeItems(5, (i) => ({ id: `brand-${i}` })),
      branches: makeItems(16, (i) => ({ id: `branch-${i}` })),
      settings: makeItems(45, (i) => ({ id: `setting-${i}` })),
      rewards: makeItems(12, (i) => ({ id: `reward-${i}` })),
      branchRewardStocks: makeItems(9, (i) => ({ id: `stock-${i}` })),
      users: initialUsers,
      memberChatMessages: makeItems(3, (i) => ({
        id: `chat-msg-${i}`,
        sessionId: "chat-sess-1",
        sender: "MEMBER" as const,
        content: `Pesan bantuan #${i}`,
        needsEscalation: false,
        createdAt: fixedDate,
      })),
      memberChatSessions: makeItems(2, (i) => ({
        id: `chat-sess-${i}`,
        brandId: "brand-1",
        branchId: "branch-1",
        memberId: "member-1",
        status: "OPEN" as const,
        escalatedAt: null,
        escalationReason: null,
        escalatedToPhone: null,
        createdAt: fixedDate,
        updatedAt: fixedDate,
      })),
      waMessageLogs: makeItems(4, (i) => ({
        id: `wa-log-${i}`,
        brandId: "brand-1",
        memberId: "member-1",
        templateName: "comeback",
        status: "SKIPPED" as const,
        waMessageId: null,
        error: null,
        createdAt: fixedDate,
      })),
      otpCodes: makeItems(2, (i) => ({
        id: `otp-${i}`,
        brandId: "brand-1",
        purpose: "REGISTER",
        phone: "628123456789",
        codeHash: "$2b$10$SecretOtpCodeHashNeverLeak",
        expiresAt: fixedDate,
        usedAt: null,
        attempts: 0,
        createdAt: fixedDate,
      })),
      loginAttempts: makeItems(5, (i) => ({
        id: `attempt-${i}`,
        key: `login:user-${i}`,
        count: 2,
        lockedUntil: null,
        updatedAt: fixedDate,
      })),
      auditLogs: makeItems(6, (i) => ({
        id: `audit-${i}`,
        brandId: "brand-1",
        branchId: "branch-1",
        actorId: "user-sm-1",
        action: "POINTS_ADJUSTED",
        targetType: "Member",
        targetId: "member-1",
        reason: "Uji coba pra-launch",
        metadata: { delta: 10 },
        createdAt: fixedDate,
      })),
      pointLedger: makeItems(8, (i) => ({
        id: `ledger-${i}`,
        brandId: "brand-1",
        branchId: "branch-1",
        memberId: "member-1",
        points: 10,
        type: "BONUS" as const,
        note: "Bonus daftar",
        transactionId: i === 1 ? "tx-1" : null,
        redemptionId: i === 2 ? "redemption-1" : null,
        createdById: "user-sm-1",
        createdAt: fixedDate,
      })),
      redemptionItems: makeItems(3, (i) => ({
        id: `redemption-item-${i}`,
        redemptionId: "redemption-1",
        rewardId: "reward-1",
        slot: "DRINK" as const,
        createdAt: fixedDate,
      })),
      redemptions: makeItems(4, (i) => ({
        id: `redemption-${i}`,
        brandId: "brand-1",
        branchId: "branch-1",
        memberId: "member-1",
        rewardId: "reward-1",
        pointsSpent: 100,
        voucherCode: `VCR-000${i}`,
        status: "USED" as const,
        shift: "PAGI" as const,
        usedAt: fixedDate,
        usedById: "user-cashier-1",
        cancelledAt: null,
        cancelledById: null,
        cancelReason: null,
        createdAt: fixedDate,
      })),
      transactions: makeItems(7, (i) => ({
        id: `tx-${i}`,
        brandId: "brand-1",
        memberId: "member-1",
        cashierId: "user-cashier-1",
        branchId: "branch-1",
        shift: "PAGI" as const,
        amount: 25000,
        pointsEarned: 10,
        idempotencyKey: `idem-${i}`,
        isVoided: false,
        voidedAt: null,
        voidedById: null,
        voidReason: null,
        createdAt: fixedDate,
      })),
      members: makeItems(10, (i) => ({
        id: `member-${i}`,
        brandId: "brand-1",
        branchId: "branch-1",
        code: `MBR-${String(i).padStart(6, "0")}`,
        name: `Member Uji ${i}`,
        phone: `62812000000${i}`,
        email: `member${i}@example.com`,
        pinHash: "$2b$10$SecretMemberPinHashNeverLeak",
        source: "SELF" as const,
        segment: "UMUM" as const,
        isActive: true,
        tokenVersion: 1,
        waOptIn: true,
        waOptInAt: fixedDate,
        termsAcceptedAt: fixedDate,
        lastVisitAt: fixedDate,
        lastWaSentAt: null,
        createdAt: fixedDate,
      })),
    };

    function buildDelegates(targetState: typeof state) {
      return {
        brand: { count: async () => targetState.brands.length },
        branch: { count: async () => targetState.branches.length },
        setting: { count: async () => targetState.settings.length },
        reward: { count: async () => targetState.rewards.length },
        branchRewardStock: {
          count: async () => targetState.branchRewardStocks.length,
        },
        user: {
          findMany: async () => [...targetState.users],
          deleteMany: async (args?: {
            where?: { role?: { not?: Role } };
          }) => {
            const notRole = args?.where?.role?.not;
            const toDelete = targetState.users.filter((u) =>
              notRole ? u.role !== notRole : true
            );
            const deletedIds = new Set(toDelete.map((u) => u.id));
            if (
              targetState.auditLogs.some((a) => deletedIds.has(a.actorId)) ||
              targetState.pointLedger.some(
                (p) => p.createdById && deletedIds.has(p.createdById)
              ) ||
              targetState.redemptions.some(
                (r) =>
                  (r.usedById && deletedIds.has(r.usedById)) ||
                  (r.cancelledById && deletedIds.has(r.cancelledById))
              ) ||
              targetState.transactions.some(
                (t) =>
                  deletedIds.has(t.cashierId) ||
                  (t.voidedById && deletedIds.has(t.voidedById))
              )
            ) {
              throw new Error(
                "FK violation: User masih direferensikan oleh tabel anak"
              );
            }
            targetState.users = targetState.users.filter(
              (u) => !deletedIds.has(u.id)
            );
            return { count: toDelete.length };
          },
        },
        memberChatMessage: {
          count: async () => targetState.memberChatMessages.length,
          findMany: async () => [...targetState.memberChatMessages],
          deleteMany: async () => {
            const count = targetState.memberChatMessages.length;
            targetState.memberChatMessages = [];
            return { count };
          },
        },
        memberChatSession: {
          count: async () => targetState.memberChatSessions.length,
          findMany: async () => [...targetState.memberChatSessions],
          deleteMany: async () => {
            if (targetState.memberChatMessages.length > 0) {
              throw new Error(
                "FK violation: MemberChatSession masih memiliki MemberChatMessage"
              );
            }
            const count = targetState.memberChatSessions.length;
            targetState.memberChatSessions = [];
            return { count };
          },
        },
        waMessageLog: {
          count: async () => targetState.waMessageLogs.length,
          findMany: async () => [...targetState.waMessageLogs],
          deleteMany: async () => {
            const count = targetState.waMessageLogs.length;
            targetState.waMessageLogs = [];
            return { count };
          },
        },
        otpCode: {
          count: async () => targetState.otpCodes.length,
          findMany: async () => [...targetState.otpCodes],
          deleteMany: async () => {
            const count = targetState.otpCodes.length;
            targetState.otpCodes = [];
            return { count };
          },
        },
        loginAttempt: {
          count: async () => targetState.loginAttempts.length,
          findMany: async () => [...targetState.loginAttempts],
          deleteMany: async () => {
            const count = targetState.loginAttempts.length;
            targetState.loginAttempts = [];
            return { count };
          },
        },
        auditLog: {
          count: async () => targetState.auditLogs.length,
          findMany: async () => [...targetState.auditLogs],
          deleteMany: async () => {
            const count = targetState.auditLogs.length;
            targetState.auditLogs = [];
            return { count };
          },
        },
        pointLedger: {
          count: async () => targetState.pointLedger.length,
          findMany: async () => [...targetState.pointLedger],
          deleteMany: async () => {
            const count = targetState.pointLedger.length;
            targetState.pointLedger = [];
            return { count };
          },
        },
        redemptionItem: {
          count: async () => targetState.redemptionItems.length,
          findMany: async () => [...targetState.redemptionItems],
          deleteMany: async () => {
            const count = targetState.redemptionItems.length;
            targetState.redemptionItems = [];
            return { count };
          },
        },
        redemption: {
          count: async () => targetState.redemptions.length,
          findMany: async () => [...targetState.redemptions],
          deleteMany: async () => {
            if (
              targetState.redemptionItems.length > 0 ||
              targetState.pointLedger.some((p) => p.redemptionId !== null)
            ) {
              throw new Error(
                "FK violation: Redemption masih direferensikan oleh RedemptionItem atau PointLedger"
              );
            }
            const count = targetState.redemptions.length;
            targetState.redemptions = [];
            return { count };
          },
        },
        transaction: {
          count: async () => targetState.transactions.length,
          findMany: async () => [...targetState.transactions],
          deleteMany: async () => {
            if (targetState.pointLedger.some((p) => p.transactionId !== null)) {
              throw new Error(
                "FK violation: Transaction masih direferensikan oleh PointLedger"
              );
            }
            const count = targetState.transactions.length;
            targetState.transactions = [];
            return { count };
          },
        },
        member: {
          count: async () => targetState.members.length,
          findMany: async (args?: {
            where?: { brandId?: string; code?: { startsWith?: string } };
            select?: Record<string, boolean>;
            orderBy?: Record<string, "asc" | "desc">;
          }) => {
            const brandId = args?.where?.brandId;
            const prefix = args?.where?.code?.startsWith;
            return targetState.members.filter((m) => {
              if (brandId && m.brandId !== brandId) return false;
              if (prefix && !m.code.startsWith(prefix)) return false;
              return true;
            });
          },
          deleteMany: async () => {
            if (
              targetState.memberChatSessions.length > 0 ||
              targetState.waMessageLogs.length > 0 ||
              targetState.pointLedger.length > 0 ||
              targetState.redemptions.length > 0 ||
              targetState.transactions.length > 0
            ) {
              throw new Error(
                "FK violation: Member masih direferensikan oleh tabel anak operasional"
              );
            }
            const count = targetState.members.length;
            targetState.members = [];
            return { count };
          },
        },
      };
    }

    const client = {
      get brand() {
        return buildDelegates(state).brand;
      },
      get branch() {
        return buildDelegates(state).branch;
      },
      get setting() {
        return buildDelegates(state).setting;
      },
      get reward() {
        return buildDelegates(state).reward;
      },
      get branchRewardStock() {
        return buildDelegates(state).branchRewardStock;
      },
      get user() {
        return buildDelegates(state).user;
      },
      get memberChatMessage() {
        return buildDelegates(state).memberChatMessage;
      },
      get memberChatSession() {
        return buildDelegates(state).memberChatSession;
      },
      get waMessageLog() {
        return buildDelegates(state).waMessageLog;
      },
      get otpCode() {
        return buildDelegates(state).otpCode;
      },
      get loginAttempt() {
        return buildDelegates(state).loginAttempt;
      },
      get auditLog() {
        return buildDelegates(state).auditLog;
      },
      get pointLedger() {
        return buildDelegates(state).pointLedger;
      },
      get redemptionItem() {
        return buildDelegates(state).redemptionItem;
      },
      get redemption() {
        return buildDelegates(state).redemption;
      },
      get transaction() {
        return buildDelegates(state).transaction;
      },
      get member() {
        return buildDelegates(state).member;
      },
      async $transaction<R>(
        fn: (tx: ReturnType<typeof buildDelegates>) => Promise<R>
      ): Promise<R> {
        const txState = structuredClone(state);
        const txDelegates = buildDelegates(txState);
        const result = await fn(txDelegates);
        state = txState;
        return result;
      },
      async $disconnect(): Promise<void> {
        // no-op pada fixture in-memory
      },
    };

    return {
      fixedDate,
      getState: () => structuredClone(state),
      client,
    };
  }

  // Slice 7: Guardrails penolakan keras sebelum menyentuh database (token konfirmasi tidak valid,
  // 0 akun GM di target, atau penulisan snapshot cadangan gagal saat skipBackup tidak diaktifkan)
  {
    assert.equal(PRE_LAUNCH_RESET_CONFIRM_TOKEN, "RESET_OPERATIONAL_DATA");

    const tempDir = await mkdtemp(
      path.join(os.tmpdir(), "kopi-nuri-guardrail-test-")
    );
    try {
      const targetUrl =
        "postgresql://neondb_owner:GuardrailSecretPass@ep-live.ap-southeast-1.aws.neon.tech/neondb?sslmode=require";

      // 7a. Token konfirmasi salah / kosong / huruf kecil / execute=false -> tolak keras tanpa mutasi & tanpa berkas backup
      const fixture = createTransactionalFakePrismaFixture({ includeGm: true });
      const initialState = fixture.getState();
      const store = createPrismaPreLaunchResetStore(fixture.client);

      const rejectedConfirmCases: Array<{
        label: string;
        execute?: boolean;
        confirmToken?: string;
      }> = [
        { label: "tanpa execute", execute: false, confirmToken: "RESET_OPERATIONAL_DATA" },
        { label: "tanpa confirmToken", execute: true, confirmToken: undefined },
        { label: "confirmToken kosong", execute: true, confirmToken: "" },
        {
          label: "confirmToken huruf kecil",
          execute: true,
          confirmToken: "reset_operational_data",
        },
        {
          label: "confirmToken keliru",
          execute: true,
          confirmToken: "DELETE_ALL_DATA",
        },
      ];

      for (const testCase of rejectedConfirmCases) {
        let writeCalled = false;
        await assert.rejects(
          () =>
            executePreLaunchReset({
              store,
              target: targetUrl,
              execute: testCase.execute,
              confirmToken: testCase.confirmToken,
              backupDir: tempDir,
              writeSnapshotFile: async () => {
                writeCalled = true;
              },
            }),
          /RESET_OPERATIONAL_DATA|execute/i,
          `Kasus (${testCase.label}) wajib ditolak keras`
        );
        assert.equal(
          writeCalled,
          false,
          `Kasus (${testCase.label}) tidak boleh menulis berkas cadangan`
        );
        assert.deepEqual(
          fixture.getState(),
          initialState,
          `Kasus (${testCase.label}) tidak boleh memutasi satu pun data`
        );
      }

      // 7b. Target database tidak memiliki akun GM sama sekali (0 GM) -> tolak keras tanpa menulis backup & tanpa mutasi
      const noGmFixture = createTransactionalFakePrismaFixture({
        includeGm: false,
      });
      const noGmInitialState = noGmFixture.getState();
      const noGmStore = createPrismaPreLaunchResetStore(noGmFixture.client);
      let noGmWriteCalled = false;

      await assert.rejects(
        () =>
          executePreLaunchReset({
            store: noGmStore,
            target: targetUrl,
            execute: true,
            confirmToken: PRE_LAUNCH_RESET_CONFIRM_TOKEN,
            backupDir: tempDir,
            writeSnapshotFile: async () => {
              noGmWriteCalled = true;
            },
          }),
        /General Manager|GM/i,
        "Harus menolak keras bila target database memiliki 0 akun GM"
      );
      assert.equal(
        noGmWriteCalled,
        false,
        "Tidak boleh menulis berkas cadangan bila target memiliki 0 akun GM"
      );
      assert.deepEqual(
        noGmFixture.getState(),
        noGmInitialState,
        "Tidak boleh memutasi data bila target memiliki 0 akun GM"
      );

      // 7c. Penulisan snapshot cadangan gagal saat skipBackup tidak aktif -> batalkan sebelum menyentuh database
      await assert.rejects(
        () =>
          executePreLaunchReset({
            store,
            target: targetUrl,
            execute: true,
            confirmToken: PRE_LAUNCH_RESET_CONFIRM_TOKEN,
            skipBackup: false,
            backupDir: tempDir,
            writeSnapshotFile: async () => {
              throw new Error("EACCES: direktori cadangan tidak dapat ditulis");
            },
          }),
        /EACCES: direktori cadangan tidak dapat ditulis/,
        "Kegagalan tulis snapshot wajib membatalkan eksekusi"
      );
      assert.deepEqual(
        fixture.getState(),
        initialState,
        "Kegagalan tulis snapshot tidak boleh memutasi satu pun baris database"
      );

      console.log(
        "✔ 7. Guardrails penolakan keras (token konfirmasi, 0 akun GM, gagal tulis snapshot) lolos tanpa mutasi"
      );
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  }

  // Slice 8: Eksekusi pembersihan atomik Data Operasional & Staff non-GM (dengan snapshot otomatis maupun skipBackup: true),
  // keutuhan Data Master & akun GM 100%, serta reset kode Member pertama menjadi MBR-000001
  {
    const tempDir = await mkdtemp(
      path.join(os.tmpdir(), "kopi-nuri-atomic-reset-test-")
    );
    try {
      const targetUrl =
        "postgresql://neondb_owner:AtomicExecSecret77@ep-concat-live.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&token=HiddenToken";
      const execTime = new Date("2026-12-28T06:15:00.000Z");

      // 8a. Mode default backup: menulis snapshot JSON lalu menghapus atomik seluruh Data Operasional & Staff non-GM
      const fixture = createTransactionalFakePrismaFixture({ includeGm: true });
      const store = createPrismaPreLaunchResetStore(fixture.client);

      const codeBeforeReset = await getNextMemberCode(
        "brand-1",
        fixture.client.member
      );
      assert.equal(codeBeforeReset, "MBR-000011");

      const execReport = await executePreLaunchReset({
        store,
        target: targetUrl,
        execute: true,
        confirmToken: PRE_LAUNCH_RESET_CONFIRM_TOKEN,
        backupDir: tempDir,
        now: () => execTime,
      });

      assert.equal(execReport.mode, "execute");
      assert.equal(execReport.executedAt, "2026-12-28T06:15:00.000Z");
      assert.equal(
        execReport.target.displayLabel,
        "ep-concat-live.ap-southeast-1.aws.neon.tech/neondb"
      );
      assert.equal(execReport.backup.skipped, false);
      assert.ok(execReport.backup.filePath);

      const backupRaw = await readFile(execReport.backup.filePath, "utf8");
      const backupParsed = JSON.parse(backupRaw);
      assert.equal(backupParsed.preResetCounts.totalOperationalRecords, 54);
      assert.equal(backupParsed.preResetCounts.nonGmStaffCount, 2);
      assert.equal(backupRaw.includes("AtomicExecSecret77"), false);
      assert.equal(backupRaw.includes("HiddenToken"), false);

      assert.deepEqual(execReport.deleted.operationalCounts, {
        memberChatMessages: 3,
        memberChatSessions: 2,
        waMessageLogs: 4,
        otpCodes: 2,
        loginAttempts: 5,
        auditLogs: 6,
        pointLedgerEntries: 8,
        redemptionItems: 3,
        redemptions: 4,
        transactions: 7,
        members: 10,
      });
      assert.equal(execReport.deleted.totalOperationalRecords, 54);
      assert.equal(execReport.deleted.nonGmStaffCount, 2);
      assert.deepEqual(
        execReport.deleted.nonGmStaff.map((u) => u.username),
        ["admin", "kasir"]
      );

      const zeroOperational = {
        memberChatMessages: 0,
        memberChatSessions: 0,
        waMessageLogs: 0,
        otpCodes: 0,
        loginAttempts: 0,
        auditLogs: 0,
        pointLedgerEntries: 0,
        redemptionItems: 0,
        redemptions: 0,
        transactions: 0,
        members: 0,
      };
      assert.deepEqual(execReport.postReset, {
        operationalCounts: zeroOperational,
        totalOperationalRecords: 0,
        nonGmStaffCount: 0,
      });

      assert.deepEqual(execReport.preserved.masterCounts, {
        brands: 5,
        outlets: 16,
        settings: 45,
        rewards: 12,
        outletMerchStocks: 9,
      });
      assert.equal(execReport.preserved.totalMasterRecords, 87);
      assert.equal(execReport.preserved.gmCount, 1);
      assert.deepEqual(
        execReport.preserved.gmAccounts.map((u) => u.username),
        ["gm_bento"]
      );
      assert.equal(execReport.invariantsVerified, true);

      const serializedExecReport = JSON.stringify(execReport);
      assert.equal(serializedExecReport.includes("AtomicExecSecret77"), false);
      assert.equal(serializedExecReport.includes("neondb_owner"), false);
      assert.equal(serializedExecReport.includes("HiddenToken"), false);
      assert.equal(
        serializedExecReport.includes("SecretGmHashDoNotLeak"),
        false
      );
      assert.equal(
        serializedExecReport.includes("SecretSmHashDoNotLeak"),
        false
      );

      // Verifikasi melalui antarmuka inspeksi pasca-reset: seluruh Data Operasional & Staff non-GM benar-benar 0
      const postDryRun = await inspectPreLaunchTarget({
        store,
        target: targetUrl,
        now: () => execTime,
      });
      assert.deepEqual(postDryRun.willDelete.operationalCounts, zeroOperational);
      assert.equal(postDryRun.willDelete.totalOperationalRecords, 0);
      assert.equal(postDryRun.willDelete.nonGmStaffCount, 0);
      assert.deepEqual(postDryRun.willPreserve.masterCounts, {
        brands: 5,
        outlets: 16,
        settings: 45,
        rewards: 12,
        outletMerchStocks: 9,
      });
      assert.equal(postDryRun.willPreserve.gmCount, 1);

      // Kode Member baru pada Brand kembali dimulai dari MBR-000001
      const codeAfterReset = await getNextMemberCode(
        "brand-1",
        fixture.client.member
      );
      assert.equal(codeAfterReset, "MBR-000001");

      // 8b. Mode skipBackup: true tidak menulis berkas snapshot, tetap membersihkan atomik & menjaga Master/GM
      const skipDir = path.join(tempDir, "no-backup-created");
      const skipFixture = createTransactionalFakePrismaFixture({
        includeGm: true,
      });
      const skipStore = createPrismaPreLaunchResetStore(skipFixture.client);

      const skipExecReport = await executePreLaunchReset({
        store: skipStore,
        target: targetUrl,
        execute: true,
        confirmToken: PRE_LAUNCH_RESET_CONFIRM_TOKEN,
        skipBackup: true,
        backupDir: skipDir,
        now: () => execTime,
      });

      assert.deepEqual(skipExecReport.backup, {
        skipped: true,
        filePath: null,
      });
      await assert.rejects(
        () => readdir(skipDir),
        /ENOENT/,
        "Direktori backup tidak boleh dibuat saat skipBackup: true"
      );
      assert.equal(skipExecReport.postReset.totalOperationalRecords, 0);
      assert.equal(skipExecReport.postReset.nonGmStaffCount, 0);
      assert.equal(skipExecReport.preserved.gmCount, 1);
      assert.equal(
        await getNextMemberCode("brand-1", skipFixture.client.member),
        "MBR-000001"
      );

      console.log(
        "✔ 8. Eksekusi pembersihan atomik Data Operasional & Staff non-GM, keutuhan Master/GM, dan reset kode MBR-000001 lolos"
      );
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  }

  // Slice 9: Penjaga invarian pasca-hapus di akhir transaksi melempar galat & melakukan rollback penuh bila meleset
  {
    const targetUrl =
      "postgresql://neondb_owner:InvariantSecret@ep-concat-live.ap-southeast-1.aws.neon.tech/neondb?sslmode=require";

    // 9a. Sisa Data Operasional (> 0) di akhir transaksi -> gagal invarian & rollback seluruh penghapusan sebelumnya
    {
      const fixture = createTransactionalFakePrismaFixture({ includeGm: true });
      const initialState = fixture.getState();
      const baseStore = createPrismaPreLaunchResetStore(fixture.client);
      const faultyOperationalStore: PreLaunchResetStore = {
        ...baseStore,
        async runInTransaction(fn) {
          return baseStore.runInTransaction(async (txStore) =>
            fn({
              ...txStore,
              // Simulasi bug/anomali: tabel transaksi gagal mengenolkan seluruh baris
              async deleteAllTransactions() {
                return 0;
              },
              async deleteAllMembers() {
                return 0;
              },
              async deleteNonGmStaff() {
                return 0;
              },
            })
          );
        },
      };

      await assert.rejects(
        () =>
          executePreLaunchReset({
            store: faultyOperationalStore,
            target: targetUrl,
            execute: true,
            confirmToken: PRE_LAUNCH_RESET_CONFIRM_TOKEN,
            skipBackup: true,
          }),
        /invarian/i,
        "Sisa Data Operasional wajib memicu pelanggaran invarian"
      );
      assert.deepEqual(
        fixture.getState(),
        initialState,
        "Pelanggaran invarian Data Operasional wajib me-rollback seluruh tabel (termasuk chat/WA/OTP yang sempat dihapus)"
      );
    }

    // 9b. Sisa akun Staff non-GM (> 0) di akhir transaksi -> gagal invarian & rollback penuh
    {
      const fixture = createTransactionalFakePrismaFixture({ includeGm: true });
      const initialState = fixture.getState();
      const baseStore = createPrismaPreLaunchResetStore(fixture.client);
      const faultyStaffStore: PreLaunchResetStore = {
        ...baseStore,
        async runInTransaction(fn) {
          return baseStore.runInTransaction(async (txStore) =>
            fn({
              ...txStore,
              async deleteNonGmStaff() {
                return 0;
              },
            })
          );
        },
      };

      await assert.rejects(
        () =>
          executePreLaunchReset({
            store: faultyStaffStore,
            target: targetUrl,
            execute: true,
            confirmToken: PRE_LAUNCH_RESET_CONFIRM_TOKEN,
            skipBackup: true,
          }),
        /invarian/i,
        "Sisa akun Staff non-GM wajib memicu pelanggaran invarian"
      );
      assert.deepEqual(
        fixture.getState(),
        initialState,
        "Pelanggaran invarian Staff non-GM wajib me-rollback seluruh penghapusan Data Operasional"
      );
    }

    // 9c. Jumlah / identitas akun GM berubah di dalam transaksi -> gagal invarian & rollback penuh
    {
      const fixture = createTransactionalFakePrismaFixture({ includeGm: true });
      const initialState = fixture.getState();
      const faultyGmClient = {
        ...fixture.client,
        async $transaction<R>(
          fn: (
            tx: Parameters<Parameters<typeof fixture.client.$transaction>[0]>[0]
          ) => Promise<R>
        ): Promise<R> {
          return fixture.client.$transaction<R>(async (tx) => {
            const corruptedTx = {
              ...tx,
              user: {
                ...tx.user,
                // Simulasi bug fatal: deleteMany salah menghapus semua user termasuk GM
                deleteMany: async () => tx.user.deleteMany({}),
              },
            };
            return fn(corruptedTx);
          });
        },
      };
      const faultyGmStore = createPrismaPreLaunchResetStore(faultyGmClient);

      await assert.rejects(
        () =>
          executePreLaunchReset({
            store: faultyGmStore,
            target: targetUrl,
            execute: true,
            confirmToken: PRE_LAUNCH_RESET_CONFIRM_TOKEN,
            skipBackup: true,
          }),
        /invarian|General Manager|GM/i,
        "Hilangnya akun GM di akhir transaksi wajib memicu pelanggaran invarian"
      );
      assert.deepEqual(
        fixture.getState(),
        initialState,
        "Pelanggaran invarian akun GM wajib me-rollback sehingga akun GM & seluruh data tetap utuh"
      );
    }

    // 9d. Jumlah Data Master & Konfigurasi (Brand/Outlet/Setting/Reward/Stok Merch) berubah -> gagal invarian & rollback penuh
    const masterFieldsToCorrupt: Array<
      "brands" | "outlets" | "settings" | "rewards" | "outletMerchStocks"
    > = ["brands", "outlets", "settings", "rewards", "outletMerchStocks"];

    for (const corruptedField of masterFieldsToCorrupt) {
      const fixture = createTransactionalFakePrismaFixture({ includeGm: true });
      const initialState = fixture.getState();
      const baseStore = createPrismaPreLaunchResetStore(fixture.client);

      const faultyMasterStore: PreLaunchResetStore = {
        ...baseStore,
        async runInTransaction(fn) {
          return baseStore.runInTransaction(async (txStore) => {
            let readCallCount = 0;
            return fn({
              ...txStore,
              async readInspectionCounts() {
                readCallCount += 1;
                const real = await txStore.readInspectionCounts();
                if (readCallCount >= 2) {
                  return {
                    ...real,
                    masterCounts: {
                      ...real.masterCounts,
                      [corruptedField]: real.masterCounts[corruptedField] - 1,
                    },
                  };
                }
                return real;
              },
            });
          });
        },
      };

      await assert.rejects(
        () =>
          executePreLaunchReset({
            store: faultyMasterStore,
            target: targetUrl,
            execute: true,
            confirmToken: PRE_LAUNCH_RESET_CONFIRM_TOKEN,
            skipBackup: true,
          }),
        /invarian/i,
        `Perubahan jumlah Data Master (${corruptedField}) wajib memicu pelanggaran invarian`
      );
      assert.deepEqual(
        fixture.getState(),
        initialState,
        `Pelanggaran invarian Data Master (${corruptedField}) wajib me-rollback seluruh transaksi`
      );
    }

    console.log(
      "✔ 9. Penjaga invarian pasca-hapus & rollback transaksi penuh (Operasional, Staff non-GM, GM, & 5 Data Master) lolos"
    );
  }

  // Slice 10: Pengurai argumen CLI, runner scripts/reset-operational-data.ts, dan pendaftaran skrip package.json
  {
    // 10a. Mode default --dry-run ketika --execute tidak disertakan, serta penguraian seluruh flag resmi
    assert.deepEqual(parseResetOperationalDataCliArgs([]), {
      help: false,
      mode: "dry-run",
      targetUrl: undefined,
      confirmToken: undefined,
      skipBackup: false,
      backupDir: undefined,
    });

    assert.deepEqual(
      parseResetOperationalDataCliArgs([
        "--dry-run",
        "--target-url",
        "postgresql://u:p@ep-live.aws.neon.tech/neondb",
      ]),
      {
        help: false,
        mode: "dry-run",
        targetUrl: "postgresql://u:p@ep-live.aws.neon.tech/neondb",
        confirmToken: undefined,
        skipBackup: false,
        backupDir: undefined,
      }
    );

    assert.deepEqual(
      parseResetOperationalDataCliArgs([
        "--execute",
        "--confirm",
        "RESET_OPERATIONAL_DATA",
        "--skip-backup",
        "--backup-dir",
        "/tmp/custom-backups",
      ]),
      {
        help: false,
        mode: "execute",
        targetUrl: undefined,
        confirmToken: "RESET_OPERATIONAL_DATA",
        skipBackup: true,
        backupDir: "/tmp/custom-backups",
      }
    );

    // Flag tidak sah / konflik / kurang argumen / --execute tanpa token wajib ditolak
    assert.throws(
      () => parseResetOperationalDataCliArgs(["--dry-run", "--execute"]),
      /--dry-run.*--execute/i
    );
    assert.throws(
      () => parseResetOperationalDataCliArgs(["--execute"]),
      /RESET_OPERATIONAL_DATA/
    );
    assert.throws(
      () =>
        parseResetOperationalDataCliArgs([
          "--execute",
          "--confirm",
          "WRONG_TOKEN",
        ]),
      /RESET_OPERATIONAL_DATA/
    );
    assert.throws(
      () => parseResetOperationalDataCliArgs(["--target-url"]),
      /--target-url/
    );
    assert.throws(
      () => parseResetOperationalDataCliArgs(["--backup-dir"]),
      /--backup-dir/
    );
    assert.throws(
      () => parseResetOperationalDataCliArgs(["--unknown-flag"]),
      /tidak dikenal/i
    );

    // Jika operator salah menaruh URL mentah tanpa --target-url, pesan error dilarang membocorkan password
    let accidentalUrlErr: Error | null = null;
    try {
      parseResetOperationalDataCliArgs([
        "postgresql://neondb_owner:NeverLeakRawArgPass@ep-live.aws.neon.tech/neondb",
      ]);
    } catch (err) {
      accidentalUrlErr = err as Error;
    }
    assert.ok(accidentalUrlErr);
    assert.equal(
      accidentalUrlErr.message.includes("NeverLeakRawArgPass"),
      false
    );

    const tempDir = await mkdtemp(
      path.join(os.tmpdir(), "kopi-nuri-cli-reset-test-")
    );
    try {
      const cliTime = new Date("2026-12-28T06:30:00.000Z");

      // 10b. Eksekusi CLI default (tanpa --execute) -> dry-run dengan TARGET_DATABASE_URL fallback, tanpa mutasi & tanpa backup
      const dryFixture = createTransactionalFakePrismaFixture({
        includeGm: true,
      });
      const dryInitialState = dryFixture.getState();
      const dryOut: string[] = [];
      const dryErr: string[] = [];
      let receivedUrlForDryRun = "";
      let dryDisconnected = false;

      const dryResult = await runResetOperationalDataCli({
        argv: [],
        env: {
          TARGET_DATABASE_URL:
            "postgresql://neondb_owner:CliEnvSecret88@ep-env-target.ap-southeast-1.aws.neon.tech/neondb_live?sslmode=require",
          DATABASE_URL:
            "postgresql://local_user:LocalPass@localhost:5432/kopi_local",
        },
        createPrismaClient: (resolvedTargetUrl) => {
          receivedUrlForDryRun = resolvedTargetUrl;
          return {
            ...dryFixture.client,
            async $disconnect() {
              dryDisconnected = true;
            },
          };
        },
        now: () => cliTime,
        stdout: (msg) => dryOut.push(msg),
        stderr: (msg) => dryErr.push(msg),
      });

      assert.equal(dryResult.exitCode, 0);
      assert.equal(dryResult.mode, "dry-run");
      assert.equal(
        receivedUrlForDryRun,
        "postgresql://neondb_owner:CliEnvSecret88@ep-env-target.ap-southeast-1.aws.neon.tech/neondb_live?sslmode=require"
      );
      assert.equal(dryDisconnected, true);
      assert.equal(dryErr.length, 0);

      const joinedDryOut = dryOut.join("\n");
      assert.equal(
        joinedDryOut.includes(
          "ep-env-target.ap-southeast-1.aws.neon.tech/neondb_live"
        ),
        true
      );
      assert.equal(joinedDryOut.includes("CliEnvSecret88"), false);
      assert.equal(joinedDryOut.includes("neondb_owner"), false);
      assert.deepEqual(dryFixture.getState(), dryInitialState);

      // 10c. Eksekusi CLI --execute tanpa --confirm RESET_OPERATIONAL_DATA -> exitCode 1 tanpa menyentuh/membuka klien DB
      let clientCreatedOnBadConfirm = false;
      const badConfirmErr: string[] = [];
      const badConfirmResult = await runResetOperationalDataCli({
        argv: [
          "--execute",
          "--confirm",
          "SALAH",
          "--target-url",
          "postgresql://neondb_owner:NeverTouchDbPass@ep-live.aws.neon.tech/neondb",
        ],
        env: {},
        createPrismaClient: () => {
          clientCreatedOnBadConfirm = true;
          return dryFixture.client;
        },
        stdout: () => {},
        stderr: (msg) => badConfirmErr.push(msg),
      });

      assert.equal(badConfirmResult.exitCode, 1);
      assert.equal(badConfirmResult.mode, "error");
      assert.equal(clientCreatedOnBadConfirm, false);
      assert.equal(
        badConfirmErr.join("\n").includes("NeverTouchDbPass"),
        false
      );

      // 10d. Eksekusi CLI --execute --confirm RESET_OPERATIONAL_DATA --target-url <url> --backup-dir <dir>
      const execFixture = createTransactionalFakePrismaFixture({
        includeGm: true,
      });
      const execOut: string[] = [];
      const execErr: string[] = [];
      let receivedUrlForExec = "";
      let execDisconnected = false;

      const execResult = await runResetOperationalDataCli({
        argv: [
          "--execute",
          "--confirm",
          "RESET_OPERATIONAL_DATA",
          "--target-url",
          "postgresql://neondb_owner:CliExplicitSecret55@ep-web-prod.ap-southeast-1.aws.neon.tech/neondb?sslmode=require",
          "--backup-dir",
          tempDir,
        ],
        env: {},
        createPrismaClient: (resolvedTargetUrl) => {
          receivedUrlForExec = resolvedTargetUrl;
          return {
            ...execFixture.client,
            async $disconnect() {
              execDisconnected = true;
            },
          };
        },
        now: () => cliTime,
        stdout: (msg) => execOut.push(msg),
        stderr: (msg) => execErr.push(msg),
      });

      assert.equal(execResult.exitCode, 0);
      assert.equal(execResult.mode, "execute");
      if (execResult.mode !== "execute") {
        throw new Error("Harus berada pada mode execute");
      }
      assert.equal(
        receivedUrlForExec,
        "postgresql://neondb_owner:CliExplicitSecret55@ep-web-prod.ap-southeast-1.aws.neon.tech/neondb?sslmode=require"
      );
      assert.equal(execDisconnected, true);
      assert.equal(execErr.length, 0);
      assert.equal(execResult.report.backup.skipped, false);
      assert.ok(execResult.report.backup.filePath);
      assert.equal(path.dirname(execResult.report.backup.filePath), tempDir);
      assert.equal(execResult.report.postReset.totalOperationalRecords, 0);
      assert.equal(execResult.report.postReset.nonGmStaffCount, 0);
      assert.equal(execResult.report.preserved.gmCount, 1);

      const joinedExecOut = execOut.join("\n");
      assert.equal(
        joinedExecOut.includes(
          "ep-web-prod.ap-southeast-1.aws.neon.tech/neondb"
        ),
        true
      );
      assert.equal(joinedExecOut.includes("MBR-000001"), true);
      assert.equal(joinedExecOut.includes("CliExplicitSecret55"), false);
      assert.equal(joinedExecOut.includes("neondb_owner"), false);
      assert.equal(
        await getNextMemberCode("brand-1", execFixture.client.member),
        "MBR-000001"
      );

      // 10e. Eksekusi CLI dengan --skip-backup
      const skipCliDir = path.join(tempDir, "cli-skip-dir");
      const skipCliFixture = createTransactionalFakePrismaFixture({
        includeGm: true,
      });
      const skipCliResult = await runResetOperationalDataCli({
        argv: [
          "--execute",
          "--confirm",
          "RESET_OPERATIONAL_DATA",
          "--skip-backup",
          "--backup-dir",
          skipCliDir,
        ],
        env: {
          TARGET_DATABASE_URL:
            "postgresql://neondb_owner:SkipCliSecret@ep-web-prod.ap-southeast-1.aws.neon.tech/neondb?sslmode=require",
        },
        createPrismaClient: () => skipCliFixture.client,
        now: () => cliTime,
        stdout: () => {},
        stderr: () => {},
      });

      assert.equal(skipCliResult.exitCode, 0);
      assert.equal(skipCliResult.mode, "execute");
      if (skipCliResult.mode !== "execute") {
        throw new Error("Harus berada pada mode execute");
      }
      assert.deepEqual(skipCliResult.report.backup, {
        skipped: true,
        filePath: null,
      });
      await assert.rejects(() => readdir(skipCliDir), /ENOENT/);

      // 10f. Verifikasi skrip "db:reset-operational" terdaftar pada package.json
      const pkgRaw = await readFile(
        path.resolve(__dirname, "../package.json"),
        "utf8"
      );
      const pkgJson = JSON.parse(pkgRaw) as {
        scripts?: Record<string, string>;
      };
      assert.ok(
        pkgJson.scripts?.["db:reset-operational"]?.includes(
          "scripts/reset-operational-data.ts"
        ),
        'package.json wajib mendaftarkan skrip "db:reset-operational" ke scripts/reset-operational-data.ts'
      );

      console.log(
        "✔ 10. Pengurai argumen CLI, runner reset-operational-data.ts (--dry-run, --target-url, --execute, --skip-backup, --backup-dir), & skrip package.json lolos"
      );
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  }

  console.log(
    "\nSEMUA UJI INSPEKSI TARGET, DRY-RUN, SNAPSHOT CADANGAN, PEMBERSIHAN ATOMIK, INVARIAN, & CLI PRA-PELUNCURAN LOLOS!"
  );
}

runTests().catch((err) => {
  console.error("Uji gagal:", err);
  process.exit(1);
});
