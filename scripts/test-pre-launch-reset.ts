import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { PrismaClient, Role } from "@prisma/client";
import {
  createPreLaunchSnapshot,
  createPrismaPreLaunchResetStore,
  inspectPreLaunchTarget,
  parseDatabaseTarget,
  type PreLaunchResetStore,
  resolveDatabaseTargetUrl,
} from "@/lib/pre-launch-reset";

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

  console.log(
    "\nSEMUA UJI INSPEKSI TARGET, DRY-RUN, & SNAPSHOT CADANGAN PRA-PELUNCURAN LOLOS!"
  );
}

runTests().catch((err) => {
  console.error("Uji gagal:", err);
  process.exit(1);
});
