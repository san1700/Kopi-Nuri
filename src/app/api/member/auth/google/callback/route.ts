import { NextRequest, NextResponse } from "next/server";
import {
  MEMBER_SESSION_COOKIE,
  MEMBER_SESSION_MAX_AGE,
  signMemberSessionToken,
} from "@/lib/member-session-token";
import {
  GOOGLE_OAUTH_STATE_COOKIE,
  exchangeGoogleCodeForProfile,
  resolveCanonicalOAuthOrigin,
  resolveGoogleMemberLogin,
  verifyGoogleOAuthState,
} from "@/lib/member-google-oauth";

function redirectWithClearedState(url: URL) {
  const res = NextResponse.redirect(url);
  res.cookies.set(GOOGLE_OAUTH_STATE_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 0,
    path: "/api/member/auth/google",
  });
  return res;
}

export async function GET(req: NextRequest) {
  const origin = resolveCanonicalOAuthOrigin(req);
  const oauthError = req.nextUrl.searchParams.get("error");
  if (oauthError) {
    return redirectWithClearedState(
      new URL("/member/login?error=google_cancelled", origin)
    );
  }

  const code = req.nextUrl.searchParams.get("code");
  const stateToken = req.nextUrl.searchParams.get("state");
  const expectedNonce =
    req.cookies.get(GOOGLE_OAUTH_STATE_COOKIE)?.value ?? "";

  if (!code || !stateToken || !expectedNonce) {
    return redirectWithClearedState(
      new URL("/member/login?error=invalid_state", origin)
    );
  }

  const verifiedState = await verifyGoogleOAuthState(stateToken, expectedNonce);
  if (!verifiedState) {
    return redirectWithClearedState(
      new URL("/member/login?error=invalid_state", origin)
    );
  }

  try {
    const redirectUri = `${origin}/api/member/auth/google/callback`;
    const profile = await exchangeGoogleCodeForProfile({
      code,
      redirectUri,
    });

    const loginResult = await resolveGoogleMemberLogin({
      brandId: verifiedState.brandId,
      email: profile.email,
      name: profile.name,
    });

    if (loginResult.outcome === "inactive") {
      return redirectWithClearedState(
        new URL("/member/login?error=member_inactive", origin)
      );
    }

    const sessionToken =
      loginResult.outcome === "active"
        ? await signMemberSessionToken({
            status: "active",
            memberId: loginResult.member.id,
            memberCode: loginResult.member.code,
            brandId: loginResult.member.brandId,
            branchId: loginResult.member.branchId,
            tokenVersion: loginResult.member.tokenVersion,
          })
        : await signMemberSessionToken({
            status: "onboarding",
            brandId: loginResult.brandId,
            email: loginResult.email,
            name: loginResult.name,
          });

    const destination =
      loginResult.outcome === "active"
        ? "/member/beranda"
        : "/member/lengkapi-profil";

    const response = redirectWithClearedState(new URL(destination, origin));
    response.cookies.set(MEMBER_SESSION_COOKIE, sessionToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: MEMBER_SESSION_MAX_AGE,
      path: "/",
    });

    return response;
  } catch (err) {
    console.error("[Google OAuth Member Callback]", err);
    return redirectWithClearedState(
      new URL("/member/login?error=google_auth_failed", origin)
    );
  }
}
