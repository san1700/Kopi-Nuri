import { NextRequest, NextResponse } from "next/server";

const STAFF_SESSION_COOKIES = [
  "authjs.session-token",
  "__Secure-authjs.session-token",
  "next-auth.session-token",
  "__Secure-next-auth.session-token",
];

/**
 * Bersihkan cookie sesi NextAuth yang sudah tidak valid/usang di server, lalu arahkan ke /login
 * agar tidak terjadi infinite redirect loop antara /admin (/kasir) dan /login.
 */
export async function GET(req: NextRequest) {
  const loginUrl = new URL("/login?error=session_expired", req.nextUrl);
  const res = NextResponse.redirect(loginUrl);

  for (const name of STAFF_SESSION_COOKIES) {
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
