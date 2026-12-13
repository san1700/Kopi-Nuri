import NextAuth from "next-auth";
import { authConfig } from "@/lib/auth.config";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import {
  MEMBER_SESSION_COOKIE,
  verifyMemberSessionToken,
} from "@/lib/member-session-token";

const { auth } = NextAuth(authConfig);

const GM_ONLY_ADMIN_PREFIXES = [
  "/admin/reward",
  "/admin/pengaturan",
  "/admin/whatsapp",
  "/admin/audit",
];

// Member routes handled outside NextAuth
async function handleMemberRoute(req: NextRequest): Promise<NextResponse | null> {
  const { nextUrl } = req;
  const pathname = nextUrl.pathname;

  if (!pathname.startsWith("/member")) return null;

  // Public member routes
  if (
    pathname === "/member/login" ||
    pathname === "/member/daftar" ||
    pathname.startsWith("/member/daftar/") ||
    pathname === "/member/lupa-sandi" ||
    pathname === "/member/kebijakan"
  ) {
    return NextResponse.next();
  }

  // Check member session cookie (JWT, not NextAuth)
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

  if (pathname === "/member/lengkapi-profil") {
    return NextResponse.redirect(new URL("/member/beranda", nextUrl));
  }

  return NextResponse.next();
}

export default auth(async (req) => {
  const { nextUrl } = req;
  const pathname = nextUrl.pathname;

  // Handle /member/* first (separate auth system)
  const memberResponse = await handleMemberRoute(req as NextRequest);
  if (memberResponse) return memberResponse;

  const isLoggedIn = !!req.auth;
  const role = req.auth?.user?.role;

  // Halaman login: redirect jika sudah login
  if (pathname === "/login") {
    if (isLoggedIn) {
      const redirectTo = role === "GM" || role === "SM" ? "/admin" : "/kasir";
      return NextResponse.redirect(new URL(redirectTo, nextUrl));
    }
    return NextResponse.next();
  }

  // Proteksi /admin/*: GM dan SM (halaman konfigurasi tertentu hanya GM)
  if (pathname.startsWith("/admin")) {
    if (!isLoggedIn) {
      return NextResponse.redirect(new URL("/login", nextUrl));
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

  // Proteksi /kasir/*: hanya SM dan CASHIER (GM hanya memantau & mengatur, diarahkan ke /admin)
  if (pathname.startsWith("/kasir")) {
    if (!isLoggedIn) {
      return NextResponse.redirect(new URL("/login", nextUrl));
    }
    if (role === "GM") {
      return NextResponse.redirect(new URL("/admin", nextUrl));
    }
    if (role !== "SM" && role !== "CASHIER") {
      return NextResponse.redirect(new URL("/login", nextUrl));
    }
    return NextResponse.next();
  }

  // Root: redirect ke halaman sesuai role
  if (pathname === "/") {
    if (!isLoggedIn) {
      return NextResponse.redirect(new URL("/login", nextUrl));
    }
    const redirectTo = role === "GM" || role === "SM" ? "/admin" : "/kasir";
    return NextResponse.redirect(new URL(redirectTo, nextUrl));
  }

  return NextResponse.next();
});

export const config = {
  matcher: [
    "/((?!api/auth|api/member/auth|api/cron|api/wa|_next/static|_next/image|favicon.ico|logo.png|icon-192.png|icon-512.png|manifest.json|sw.js).*)",
  ],
};
