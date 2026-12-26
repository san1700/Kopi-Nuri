import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import {
  MEMBER_SESSION_COOKIE,
  verifyMemberSessionToken,
} from "@/lib/member-session-token";

const GM_ONLY_ADMIN_PREFIXES = [
  "/admin/reward",
  "/admin/pengaturan",
  "/admin/outlet",
  "/admin/whatsapp",
  "/admin/audit",
];

export interface StaffAuthSessionLike {
  user?: {
    role?: string | null;
    sessionVersion?: number | null;
  } | null;
}

const NEXTAUTH_COOKIE_NAMES = [
  "authjs.session-token",
  "__Secure-authjs.session-token",
  "next-auth.session-token",
  "__Secure-next-auth.session-token",
];

function clearNextAuthSessionCookies(res: NextResponse) {
  for (const name of NEXTAUTH_COOKIE_NAMES) {
    res.cookies.set(name, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: name.startsWith("__Secure-") || process.env.NODE_ENV === "production",
      maxAge: 0,
      path: "/",
    });
  }
  return res;
}

/**
 * Evaluasi akses rute /member/* menggunakan JWT session member (terpisah dari NextAuth Staff).
 */
export async function handleMemberRoute(
  req: NextRequest
): Promise<NextResponse | null> {
  const { nextUrl } = req;
  const pathname = nextUrl.pathname;

  if (!pathname.startsWith("/member")) return null;

  if (
    pathname === "/member/login" ||
    pathname === "/member/daftar" ||
    pathname.startsWith("/member/daftar/") ||
    pathname === "/member/kebijakan"
  ) {
    return NextResponse.next();
  }

  const memberToken = req.cookies.get(MEMBER_SESSION_COOKIE)?.value;
  if (!memberToken) {
    return NextResponse.redirect(new URL("/member/login", nextUrl));
  }

  const session = await verifyMemberSessionToken(memberToken);
  if (!session) {
    return NextResponse.redirect(new URL("/member/login", nextUrl));
  }

  if (session.status === "onboarding") {
    if (pathname !== "/member/lengkapi-profil") {
      return NextResponse.redirect(new URL("/member/lengkapi-profil", nextUrl));
    }
    return NextResponse.next();
  }

  if (typeof session.tokenVersion !== "number") {
    const res = NextResponse.redirect(new URL("/member/login", nextUrl));
    res.cookies.set(MEMBER_SESSION_COOKIE, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 0,
      path: "/",
    });
    return res;
  }

  if (pathname === "/member/lengkapi-profil") {
    return NextResponse.redirect(new URL("/member/beranda", nextUrl));
  }

  return NextResponse.next();
}

/**
 * Evaluasi seluruh proteksi rute aplikasi (Member JWT & Staff NextAuth).
 */
export async function evaluateAppRoute(
  req: NextRequest,
  authSession: StaffAuthSessionLike | null | undefined
): Promise<NextResponse> {
  const { nextUrl } = req;
  const pathname = nextUrl.pathname;

  const memberResponse = await handleMemberRoute(req);
  if (memberResponse) return memberResponse;

  const hasSessionVersion =
    typeof authSession?.user?.sessionVersion === "number" &&
    Number.isInteger(authSession.user.sessionVersion);
  const isLoggedIn = Boolean(authSession?.user && hasSessionVersion);
  const hasStaleCookie = Boolean(authSession?.user && !hasSessionVersion);
  const role = authSession?.user?.role;

  if (pathname === "/login") {
    const forcedExpired = nextUrl.searchParams.get("error") === "session_expired";
    if (isLoggedIn && !forcedExpired) {
      const redirectTo = role === "GM" || role === "SM" ? "/admin" : "/kasir";
      return NextResponse.redirect(new URL(redirectTo, nextUrl));
    }
    const res = NextResponse.next();
    if (hasStaleCookie || forcedExpired) {
      clearNextAuthSessionCookies(res);
    }
    return res;
  }

  if (pathname.startsWith("/admin")) {
    if (!isLoggedIn) {
      const res = NextResponse.redirect(new URL("/login", nextUrl));
      if (hasStaleCookie) clearNextAuthSessionCookies(res);
      return res;
    }
    if (role !== "GM" && role !== "SM") {
      return NextResponse.redirect(new URL("/kasir", nextUrl));
    }
    const isGmOnly = GM_ONLY_ADMIN_PREFIXES.some((prefix) =>
      pathname.startsWith(prefix)
    );
    if (isGmOnly && role !== "GM") {
      return NextResponse.redirect(new URL("/admin", nextUrl));
    }
    return NextResponse.next();
  }

  if (pathname.startsWith("/kasir")) {
    if (!isLoggedIn) {
      const res = NextResponse.redirect(new URL("/login", nextUrl));
      if (hasStaleCookie) clearNextAuthSessionCookies(res);
      return res;
    }
    if (role === "GM") {
      return NextResponse.redirect(new URL("/admin", nextUrl));
    }
    if (role !== "SM" && role !== "CASHIER") {
      const res = NextResponse.redirect(new URL("/login", nextUrl));
      if (hasStaleCookie) clearNextAuthSessionCookies(res);
      return res;
    }
    return NextResponse.next();
  }

  if (pathname === "/") {
    if (!isLoggedIn) {
      const res = NextResponse.redirect(new URL("/login", nextUrl));
      if (hasStaleCookie) clearNextAuthSessionCookies(res);
      return res;
    }
    const redirectTo = role === "GM" || role === "SM" ? "/admin" : "/kasir";
    return NextResponse.redirect(new URL(redirectTo, nextUrl));
  }

  return NextResponse.next();
}
