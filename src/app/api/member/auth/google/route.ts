import { NextRequest, NextResponse } from "next/server";
import {
  GOOGLE_OAUTH_STATE_COOKIE,
  buildGoogleAuthorizationUrl,
  createGoogleOAuthState,
  isGoogleOAuthConfigured,
  resolveCanonicalOAuthOrigin,
  resolveMemberPortalBrand,
} from "@/lib/member-google-oauth";

export async function GET(req: NextRequest) {
  const origin = resolveCanonicalOAuthOrigin(req);

  if (!isGoogleOAuthConfigured()) {
    return NextResponse.redirect(
      new URL("/member/login?error=oauth_not_configured", origin)
    );
  }

  const brandIdParam = req.nextUrl.searchParams.get("brandId");
  const brand = await resolveMemberPortalBrand(brandIdParam);
  if (!brand) {
    return NextResponse.redirect(
      new URL("/member/login?error=brand_unavailable", origin)
    );
  }

  const redirectUri = `${origin}/api/member/auth/google/callback`;
  const { state, nonce } = await createGoogleOAuthState(brand.id);
  const authUrl = buildGoogleAuthorizationUrl({ redirectUri, state });

  const response = NextResponse.redirect(authUrl);
  response.cookies.set(GOOGLE_OAUTH_STATE_COOKIE, nonce, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60 * 10,
    path: "/api/member/auth/google",
  });

  return response;
}
