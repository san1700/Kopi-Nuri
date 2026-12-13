import assert from "node:assert/strict";
import { SignJWT } from "jose";
import prisma from "../src/lib/prisma";
import {
  signMemberSessionToken,
  verifyMemberSessionToken,
} from "../src/lib/member-session-token";
import {
  createGoogleOAuthState,
  resolveGoogleMemberLogin,
  verifyGoogleOAuthState,
} from "../src/lib/member-google-oauth";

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

    console.log("Semua pengujian Ticket 01 lolos!");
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
