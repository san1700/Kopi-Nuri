import assert from "node:assert/strict";
import { hash, compare } from "bcryptjs";
import prisma from "../src/lib/prisma";
import { updateGmCredentials } from "../src/lib/gm-security";

async function runTests() {
  console.log("=== UJI KEAMANAN AKUN GM (GANTI USERNAME & SANDI) ===");

  const suffix = Date.now().toString(36);
  const gmUsername = `test_gm_sec_${suffix}`;
  const gmUsername2 = `test_gm_sec2_${suffix}`;
  const gmUsername3 = `test_gm_sec3_${suffix}`;
  const smUsername = `test_sm_sec_${suffix}`;
  const cashierUsername = `test_cashier_sec_${suffix}`;
  const otherUsername = `test_other_sec_${suffix}`;

  const createdUserIds: string[] = [];
  const rateLimitKeys: string[] = [];

  async function cleanup() {
    if (rateLimitKeys.length > 0) {
      await prisma.loginAttempt.deleteMany({
        where: { key: { in: rateLimitKeys } },
      });
    }
    if (createdUserIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: { actorId: { in: createdUserIds } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
  }

  try {
    const branch = await prisma.branch.findFirst({
      orderBy: [{ isActive: "desc" }, { createdAt: "asc" }],
      select: { id: true, brandId: true },
    });
    assert.ok(branch, "Minimal 1 branch harus tersedia di database");

    const initialPassword = "InitialGmPassword!1";
    const initialHash = await hash(initialPassword, 10);

    const gmUser = await prisma.user.create({
      data: {
        name: "Test GM Security",
        username: gmUsername,
        passwordHash: initialHash,
        role: "GM",
        isActive: true,
      },
    });
    createdUserIds.push(gmUser.id);
    rateLimitKeys.push(`gm-cred:${gmUser.id}`);

    const smUser = await prisma.user.create({
      data: {
        name: "Test SM Security",
        username: smUsername,
        passwordHash: initialHash,
        role: "SM",
        isActive: true,
        brandId: branch.brandId,
        branchId: branch.id,
      },
    });
    createdUserIds.push(smUser.id);

    const cashierUser = await prisma.user.create({
      data: {
        name: "Test Cashier Security",
        username: cashierUsername,
        passwordHash: initialHash,
        role: "CASHIER",
        isActive: true,
        brandId: branch.brandId,
        branchId: branch.id,
      },
    });
    createdUserIds.push(cashierUser.id);

    const otherUser = await prisma.user.create({
      data: {
        name: "Test Other Staff",
        username: otherUsername,
        passwordHash: initialHash,
        role: "CASHIER",
        isActive: true,
        brandId: branch.brandId,
        branchId: branch.id,
      },
    });
    createdUserIds.push(otherUser.id);

    // 1. Rejects non-GM (SM & CASHIER)
    await assert.rejects(
      () =>
        updateGmCredentials({
          actorId: smUser.id,
          currentPassword: initialPassword,
          newPassword: "NewValidPassword123",
          confirmPassword: "NewValidPassword123",
        }),
      /GM/i,
      "Harus menolak role SM"
    );

    await assert.rejects(
      () =>
        updateGmCredentials({
          actorId: cashierUser.id,
          currentPassword: initialPassword,
          newPassword: "NewValidPassword123",
          confirmPassword: "NewValidPassword123",
        }),
      /GM/i,
      "Harus menolak role CASHIER"
    );
    console.log("✔ 1. Penolakan non-GM (SM & CASHIER) lolos");

    // 2. Rejects when neither username nor password changes
    await assert.rejects(
      () =>
        updateGmCredentials({
          actorId: gmUser.id,
          currentPassword: initialPassword,
        }),
      /username baru atau sandi baru/i,
      "Harus menolak jika tidak ada perubahan"
    );

    await assert.rejects(
      () =>
        updateGmCredentials({
          actorId: gmUser.id,
          currentPassword: initialPassword,
          newUsername: gmUsername,
        }),
      /username baru atau sandi baru/i,
      "Harus menolak jika username baru sama dengan username saat ini tanpa sandi baru"
    );
    console.log("✔ 2. Penolakan tanpa perubahan username/sandi lolos");

    // 3. Rejects weak password (< 8 chars), default "gm123", mismatched confirmation
    await assert.rejects(
      () =>
        updateGmCredentials({
          actorId: gmUser.id,
          currentPassword: initialPassword,
          newPassword: "short12",
          confirmPassword: "short12",
        }),
      /8 karakter/i,
      "Harus menolak sandi < 8 karakter"
    );

    await assert.rejects(
      () =>
        updateGmCredentials({
          actorId: gmUser.id,
          currentPassword: initialPassword,
          newPassword: "gm123",
          confirmPassword: "gm123",
        }),
      /gm123|default/i,
      "Harus menolak sandi default gm123"
    );

    await assert.rejects(
      () =>
        updateGmCredentials({
          actorId: gmUser.id,
          currentPassword: initialPassword,
          newPassword: "ValidPassword123",
          confirmPassword: "DifferentPassword123",
        }),
      /konfirmasi|cocok/i,
      "Harus menolak konfirmasi sandi yang tidak cocok"
    );
    console.log("✔ 3. Penolakan sandi lemah, default gm123, dan konfirmasi tidak cocok lolos");

    // 4. Rejects invalid username format & duplicate username
    await assert.rejects(
      () =>
        updateGmCredentials({
          actorId: gmUser.id,
          currentPassword: initialPassword,
          newUsername: "ab",
        }),
      /3 karakter/i,
      "Harus menolak username < 3 karakter"
    );

    await assert.rejects(
      () =>
        updateGmCredentials({
          actorId: gmUser.id,
          currentPassword: initialPassword,
          newUsername: "invalid user!",
        }),
      /huruf|angka|karakter/i,
      "Harus menolak format username tidak valid"
    );

    await assert.rejects(
      () =>
        updateGmCredentials({
          actorId: gmUser.id,
          currentPassword: initialPassword,
          newUsername: otherUsername,
        }),
      /sudah digunakan/i,
      "Harus menolak username yang sudah digunakan Staff lain"
    );
    console.log("✔ 4. Penolakan format username & duplikat username lolos");

    // 5. Updates username only (with trim + lowercase) & verifies AuditLog
    const res1 = await updateGmCredentials({
      actorId: gmUser.id,
      currentPassword: initialPassword,
      newUsername: `  ${gmUsername2.toUpperCase()}  `,
    });
    assert.equal(res1.success, true);
    assert.equal(res1.usernameChanged, true);
    assert.equal(res1.passwordChanged, false);
    assert.equal(res1.newUsername, gmUsername2);

    const updatedAfterUsername = await prisma.user.findUnique({
      where: { id: gmUser.id },
      select: { username: true, passwordHash: true },
    });
    assert.equal(updatedAfterUsername?.username, gmUsername2);
    assert.equal(updatedAfterUsername?.passwordHash, initialHash);

    const audit1 = await prisma.auditLog.findFirst({
      where: { actorId: gmUser.id, action: "GM_CREDENTIALS_UPDATED" },
      orderBy: { createdAt: "desc" },
    });
    assert.ok(audit1, "AuditLog harus tercatat");
    assert.equal(audit1.targetType, "User");
    assert.equal(audit1.targetId, gmUser.id);
    const meta1 = audit1.metadata as Record<string, unknown>;
    assert.equal(meta1.usernameChanged, true);
    assert.equal(meta1.passwordChanged, false);
    assert.equal(meta1.oldUsername, gmUsername);
    assert.equal(meta1.newUsername, gmUsername2);
    assert.ok(!JSON.stringify(audit1).includes(initialPassword), "AuditLog tidak boleh mengandung sandi");
    console.log("✔ 5. Pembaruan username saja + AuditLog lolos");

    // 6. Updates password only & verifies bcryptjs hash + AuditLog
    const nextPassword = "StrongNewPassword!2026";
    const res2 = await updateGmCredentials({
      actorId: gmUser.id,
      currentPassword: initialPassword,
      newPassword: nextPassword,
      confirmPassword: nextPassword,
    });
    assert.equal(res2.success, true);
    assert.equal(res2.usernameChanged, false);
    assert.equal(res2.passwordChanged, true);

    const updatedAfterPassword = await prisma.user.findUnique({
      where: { id: gmUser.id },
      select: { username: true, passwordHash: true },
    });
    assert.equal(updatedAfterPassword?.username, gmUsername2);
    assert.ok(updatedAfterPassword?.passwordHash);
    assert.equal(
      await compare(nextPassword, updatedAfterPassword.passwordHash),
      true,
      "Password baru harus cocok dengan hash bcryptjs"
    );

    const audit2 = await prisma.auditLog.findFirst({
      where: { actorId: gmUser.id, action: "GM_CREDENTIALS_UPDATED" },
      orderBy: { createdAt: "desc" },
    });
    assert.ok(audit2);
    const serializedAudit2 = JSON.stringify(audit2);
    assert.ok(!serializedAudit2.includes(nextPassword), "AuditLog tidak boleh mengandung sandi baru");
    assert.ok(!serializedAudit2.includes(updatedAfterPassword.passwordHash), "AuditLog tidak boleh mengandung hash sandi");
    console.log("✔ 6. Pembaruan sandi saja + bcryptjs hash + AuditLog tanpa sandi lolos");

    // 7. Updates both username and password together
    const finalPassword = "FinalGmPassword!2026";
    const res3 = await updateGmCredentials({
      actorId: gmUser.id,
      currentPassword: nextPassword,
      newUsername: gmUsername3,
      newPassword: finalPassword,
      confirmPassword: finalPassword,
    });
    assert.equal(res3.success, true);
    assert.equal(res3.usernameChanged, true);
    assert.equal(res3.passwordChanged, true);
    assert.equal(res3.newUsername, gmUsername3);

    const updatedBoth = await prisma.user.findUnique({
      where: { id: gmUser.id },
      select: { username: true, passwordHash: true },
    });
    assert.equal(updatedBoth?.username, gmUsername3);
    assert.equal(
      await compare(finalPassword, updatedBoth?.passwordHash ?? ""),
      true
    );
    console.log("✔ 7. Pembaruan username & sandi bersamaan lolos");

    // 8. Rate-limits after 5 wrong currentPassword attempts (locks on 6th attempt)
    for (let i = 1; i <= 5; i++) {
      await assert.rejects(
        () =>
          updateGmCredentials({
            actorId: gmUser.id,
            currentPassword: "WrongPassword123",
            newPassword: "AnotherValidPassword123",
            confirmPassword: "AnotherValidPassword123",
          }),
        /sandi saat ini tidak sesuai/i,
        `Percobaan salah ke-${i} harus ditolak`
      );
    }

    // 6th attempt even with CORRECT password must be rate-limited!
    await assert.rejects(
      () =>
        updateGmCredentials({
          actorId: gmUser.id,
          currentPassword: finalPassword,
          newPassword: "AnotherValidPassword123",
          confirmPassword: "AnotherValidPassword123",
        }),
      /terlalu banyak percobaan/i,
      "Percobaan ke-6 setelah 5x salah harus terkunci (rate limit)"
    );
    console.log("✔ 8. Rate limit 5x salah -> kunci pada percobaan ke-6 lolos");

    console.log("\nSEMUA UJI KEAMANAN AKUN GM LOLOS!");
  } finally {
    await cleanup();
    await prisma.$disconnect();
  }
}

runTests().catch((err) => {
  console.error("Uji gagal:", err);
  process.exit(1);
});
