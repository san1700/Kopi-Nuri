import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { SignJWT } from "jose";
import prisma from "../src/lib/prisma";
import {
  CLEAR_MEMBER_COOKIE_SPECS,
  MEMBER_SESSION_COOKIE,
} from "../src/lib/member-auth";
import {
  signMemberSessionToken,
  verifyMemberSessionToken,
} from "../src/lib/member-session-token";
import {
  GOOGLE_OAUTH_STATE_COOKIE,
  createGoogleOAuthState,
  resolveGoogleMemberLogin,
  verifyGoogleOAuthState,
} from "../src/lib/member-google-oauth";
import * as memberPortalActions from "../src/app/actions/member-portal";

async function main() {
  console.log("=== Pengujian Ticket 01: Google OAuth & Member Session ===");

  const brands = await prisma.brand.findMany({
    take: 2,
    orderBy: { createdAt: "asc" },
    include: {
      branches: {
        take: 1,
        orderBy: { createdAt: "asc" },
      },
    },
  });

  assert(brands.length >= 2, "Minimal 2 Brand harus tersedia untuk uji isolasi multi-brand");
  const [brandA, brandB] = brands;
  assert(brandA.branches.length >= 1, "Brand A harus memiliki minimal 1 outlet");

  const createdMemberIds: string[] = [];

  try {
    const suffix = Date.now();
    const activeEmail = `oauth.active.${suffix}@example.com`;
    const inactiveEmail = `oauth.inactive.${suffix}@example.com`;
    const unknownEmail = `oauth.unknown.${suffix}@example.com`;

    const activeMember = await prisma.member.create({
      data: {
        brandId: brandA.id,
        branchId: brandA.branches[0].id,
        code: `TST-OAUTH-A-${suffix}`,
        name: "Member Google Aktif",
        phone: `62877${String(suffix).slice(-8)}`,
        email: activeEmail,
        source: "SELF",
        isActive: true,
        termsAcceptedAt: new Date(),
      },
    });
    createdMemberIds.push(activeMember.id);

    const inactiveMember = await prisma.member.create({
      data: {
        brandId: brandA.id,
        branchId: brandA.branches[0].id,
        code: `TST-OAUTH-I-${suffix}`,
        name: "Member Google Nonaktif",
        phone: `62878${String(suffix).slice(-8)}`,
        email: inactiveEmail,
        source: "SELF",
        isActive: false,
        termsAcceptedAt: new Date(),
      },
    });
    createdMemberIds.push(inactiveMember.id);

    // 1. Matching (brandId, email) -> active member session
    const activeRes = await resolveGoogleMemberLogin({
      brandId: brandA.id,
      email: activeEmail.toUpperCase(),
      name: "Nama Dari Google",
    });
    assert.equal(activeRes.outcome, "active");
    assert.equal(activeRes.member.id, activeMember.id);
    assert.equal(activeRes.member.code, activeMember.code);
    assert.equal(activeRes.member.brandId, brandA.id);
    assert.equal(activeRes.member.branchId, brandA.branches[0].id);

    // 2. Inactive member -> rejected
    const inactiveRes = await resolveGoogleMemberLogin({
      brandId: brandA.id,
      email: inactiveEmail,
      name: "Member Nonaktif",
    });
    assert.equal(inactiveRes.outcome, "inactive");

    // 3. Different brandId with same email -> onboarding (multi-brand isolation)
    const otherBrandRes = await resolveGoogleMemberLogin({
      brandId: brandB.id,
      email: activeEmail,
      name: "Member Google Aktif",
    });
    assert.equal(otherBrandRes.outcome, "onboarding");
    assert.equal(otherBrandRes.brandId, brandB.id);
    assert.equal(otherBrandRes.email, activeEmail);

    // 4. Unknown email -> onboarding
    const unknownRes = await resolveGoogleMemberLogin({
      brandId: brandA.id,
      email: `  ${unknownEmail.toUpperCase()}  `,
      name: "Pelanggan Baru",
    });
    assert.equal(unknownRes.outcome, "onboarding");
    assert.equal(unknownRes.brandId, brandA.id);
    assert.equal(unknownRes.email, unknownEmail);
    assert.equal(unknownRes.name, "Pelanggan Baru");

    // 5. Member session JWT sign/verify: active & onboarding
    const activeToken = await signMemberSessionToken({
      status: "active",
      memberId: activeMember.id,
      memberCode: activeMember.code,
      brandId: brandA.id,
      branchId: brandA.branches[0].id,
    });
    const verifiedActive = await verifyMemberSessionToken(activeToken);
    assert.deepEqual(verifiedActive, {
      status: "active",
      memberId: activeMember.id,
      memberCode: activeMember.code,
      brandId: brandA.id,
      branchId: brandA.branches[0].id,
    });

    const onboardingToken = await signMemberSessionToken({
      status: "onboarding",
      brandId: brandA.id,
      email: unknownEmail,
      name: "Pelanggan Baru",
    });
    const verifiedOnboarding = await verifyMemberSessionToken(onboardingToken);
    assert.deepEqual(verifiedOnboarding, {
      status: "onboarding",
      brandId: brandA.id,
      email: unknownEmail,
      name: "Pelanggan Baru",
    });

    // Backward-compatible legacy active token without explicit status field
    const secret = new TextEncoder().encode(
      process.env.AUTH_SECRET ?? "dev-secret-ganti-di-production-min-32-char"
    );
    const legacyToken = await new SignJWT({
      memberId: activeMember.id,
      memberCode: activeMember.code,
      brandId: brandA.id,
      branchId: brandA.branches[0].id,
    })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(secret);
    const verifiedLegacy = await verifyMemberSessionToken(legacyToken);
    assert.equal(verifiedLegacy?.status, "active");

    assert.equal(await verifyMemberSessionToken("invalid.jwt.token"), null);

    // 6. Google OAuth state + CSRF nonce verification
    const { state, nonce } = await createGoogleOAuthState(brandA.id);
    const verifiedState = await verifyGoogleOAuthState(state, nonce);
    assert.deepEqual(verifiedState, { brandId: brandA.id });
    assert.equal(await verifyGoogleOAuthState(state, "wrong-nonce"), null);

    // 7. Ticket 03: Logout cookie cleanup specs & single-entry route/action cleanup
    assert.deepEqual(CLEAR_MEMBER_COOKIE_SPECS, [
      { name: MEMBER_SESSION_COOKIE, path: "/" },
      { name: GOOGLE_OAUTH_STATE_COOKIE, path: "/api/member/auth/google" },
    ]);
    assert.equal(
      new Set(CLEAR_MEMBER_COOKIE_SPECS.map((spec) => spec.name)).size,
      CLEAR_MEMBER_COOKIE_SPECS.length,
      "Nama cookie yang berulang saling menimpa, sehingga cookie sesi tidak terhapus"
    );

    const portalRecord = memberPortalActions as Record<string, unknown>;
    for (const removedAction of [
      "loginMember",
      "requestMemberOtp",
      "verifyOtpAndRegister",
      "requestPasswordResetOtp",
      "verifyEmailOtpAndResetPassword",
      "changeMemberPin",
    ]) {
      assert.equal(
        portalRecord[removedAction],
        undefined,
        `Aksi lama ${removedAction} harus sudah dihapus`
      );
    }
    assert.equal(typeof memberPortalActions.logoutMember, "function");
    assert.equal(typeof memberPortalActions.getActivePortalBrands, "function");
    assert.equal(typeof memberPortalActions.getOnboardingContext, "function");
    assert.equal(
      typeof memberPortalActions.completeGoogleMemberOnboarding,
      "function"
    );

    const appMemberDir = path.resolve(__dirname, "../src/app/member");
    assert.equal(
      fs.existsSync(path.join(appMemberDir, "lupa-sandi/page.tsx")),
      false,
      "Rute /member/lupa-sandi harus dihapus"
    );

    const daftarSource = fs.readFileSync(
      path.join(appMemberDir, "daftar/page.tsx"),
      "utf8"
    );
    assert(
      daftarSource.includes('redirect("/member/login")'),
      "Rute /member/daftar harus mengarahkan ke /member/login"
    );

    const loginSource = fs.readFileSync(
      path.join(appMemberDir, "login/page.tsx"),
      "utf8"
    );
    assert(
      loginSource.includes("Lanjutkan dengan Google"),
      "Halaman /member/login harus menampilkan tombol Lanjutkan dengan Google"
    );
    assert.equal(
      loginSource.includes("Lupa kata sandi"),
      false,
      "Halaman /member/login tidak boleh memiliki tautan Lupa kata sandi"
    );
    assert.equal(
      loginSource.includes("loginMember"),
      false,
      "Halaman /member/login tidak boleh memakai loginMember"
    );

    console.log("Semua pengujian Ticket 01 & Ticket 03 lolos!");
  } finally {
    if (createdMemberIds.length > 0) {
      await prisma.member.deleteMany({
        where: { id: { in: createdMemberIds } },
      });
    }
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("Pengujian gagal:", err);
  process.exit(1);
});
