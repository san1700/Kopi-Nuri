import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import {
  MEMBER_SESSION_COOKIE,
  signMemberSessionToken,
} from "../src/lib/member-session-token";
import { evaluateAppRoute } from "../src/lib/route-guard";

function makeRequest(pathname: string, cookieValue?: string): NextRequest {
  const url = `http://localhost:3000${pathname}`;
  const headers = new Headers();
  if (cookieValue) {
    headers.set("cookie", `${MEMBER_SESSION_COOKIE}=${cookieValue}`);
  }
  return new NextRequest(url, { headers });
}

function assertRedirect(res: Response, expectedPath: string, message: string) {
  assert.equal(res.status, 307, `${message} (status harus 307)`);
  const location = res.headers.get("location");
  assert(location, `${message} (header location harus ada)`);
  assert.equal(new URL(location).pathname, expectedPath, message);
}

function assertNext(res: Response, message: string) {
  assert.equal(res.headers.get("location"), null, `${message} (tidak boleh redirect)`);
  assert.equal(
    res.headers.get("x-middleware-next"),
    "1",
    `${message} (harus lolos NextResponse.next)`
  );
}

async function main() {
  process.env.AUTH_SECRET ||= "test-only-auth-secret-32-chars-minimum!";
  console.log("=== Pengujian Route Guard / Middleware Member & Staff ===");

  const onboardingToken = await signMemberSessionToken({
    status: "onboarding",
    brandId: "brand-1",
    email: "baru@gmail.com",
    name: "Member Baru",
  });

  const activeToken = await signMemberSessionToken({
    status: "active",
    memberId: "member-1",
    memberCode: "MBR-000001",
    brandId: "brand-1",
    branchId: "branch-1",
    tokenVersion: 1,
  });

  const legacyMemberToken = await signMemberSessionToken({
    status: "active",
    memberId: "member-1",
    memberCode: "MBR-000001",
    brandId: "brand-1",
    branchId: "branch-1",
  });

  // 1. Unauthenticated /member/beranda -> redirect ke /member/login
  const unauthRes = await evaluateAppRoute(
    makeRequest("/member/beranda"),
    null
  );
  assertRedirect(
    unauthRes,
    "/member/login",
    "Member belum login di /member/beranda harus diarahkan ke /member/login"
  );

  // 2. Onboarding session on /member/beranda -> redirect ke /member/lengkapi-profil
  const onboardingBerandaRes = await evaluateAppRoute(
    makeRequest("/member/beranda", onboardingToken),
    null
  );
  assertRedirect(
    onboardingBerandaRes,
    "/member/lengkapi-profil",
    "Sesi onboarding di /member/beranda harus diarahkan ke /member/lengkapi-profil"
  );

  // 2b. Onboarding session on /member/lengkapi-profil -> allowed
  const onboardingFormRes = await evaluateAppRoute(
    makeRequest("/member/lengkapi-profil", onboardingToken),
    null
  );
  assertNext(
    onboardingFormRes,
    "Sesi onboarding di /member/lengkapi-profil harus diizinkan"
  );

  // 3. Active session on /member/lengkapi-profil -> redirect ke /member/beranda
  const activeOnboardingRes = await evaluateAppRoute(
    makeRequest("/member/lengkapi-profil", activeToken),
    null
  );
  assertRedirect(
    activeOnboardingRes,
    "/member/beranda",
    "Sesi aktif di /member/lengkapi-profil harus diarahkan ke /member/beranda"
  );

  // 3b. Active session on /member/beranda -> allowed
  const activeBerandaRes = await evaluateAppRoute(
    makeRequest("/member/beranda", activeToken),
    null
  );
  assertNext(
    activeBerandaRes,
    "Sesi aktif di /member/beranda harus diizinkan"
  );

  // 4. Member cookie alone without Staff NextAuth on /admin or /kasir -> redirect ke /login
  const memberOnAdminRes = await evaluateAppRoute(
    makeRequest("/admin", activeToken),
    null
  );
  assertRedirect(
    memberOnAdminRes,
    "/login",
    "Cookie member tanpa NextAuth Staff di /admin harus diarahkan ke /login"
  );

  const memberOnKasirRes = await evaluateAppRoute(
    makeRequest("/kasir", activeToken),
    null
  );
  assertRedirect(
    memberOnKasirRes,
    "/login",
    "Cookie member tanpa NextAuth Staff di /kasir harus diarahkan ke /login"
  );

  // 5. Token lama tanpa tokenVersion di /member/beranda -> redirect ke /member/login
  const legacyMemberRes = await evaluateAppRoute(
    makeRequest("/member/beranda", legacyMemberToken),
    null
  );
  assertRedirect(
    legacyMemberRes,
    "/member/login",
    "Token member tanpa tokenVersion harus diarahkan ke /member/login"
  );

  // 6. Staff session tanpa sessionVersion atau ?error=session_expired tidak boleh loop /admin <-> /login
  const legacyStaff = { user: { role: "GM" } };
  const legacyAdminRes = await evaluateAppRoute(
    makeRequest("/admin"),
    legacyStaff
  );
  assertRedirect(
    legacyAdminRes,
    "/login",
    "Sesi staff lama tanpa sessionVersion di /admin harus diarahkan ke /login"
  );

  const legacyLoginRes = await evaluateAppRoute(
    makeRequest("/login"),
    legacyStaff
  );
  assertNext(
    legacyLoginRes,
    "Sesi staff lama tanpa sessionVersion di /login tidak boleh redirect kembali ke /admin"
  );

  const forcedExpiredLoginRes = await evaluateAppRoute(
    makeRequest("/login?error=session_expired"),
    { user: { role: "GM", sessionVersion: 1 } }
  );
  assertNext(
    forcedExpiredLoginRes,
    "/login?error=session_expired tidak boleh redirect kembali ke /admin"
  );

  console.log("Semua pengujian Middleware / Route Guard lolos!");
}

main().catch((err) => {
  console.error("Pengujian gagal:", err);
  process.exit(1);
});
