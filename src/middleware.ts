import NextAuth from "next-auth";
import { authConfig } from "@/lib/auth.config";
import type { NextRequest } from "next/server";
import { evaluateAppRoute } from "@/lib/route-guard";

const { auth } = NextAuth(authConfig);

export default auth(async (req) => {
  return evaluateAppRoute(req as NextRequest, req.auth);
});

export const config = {
  matcher: [
    "/((?!api/auth|api/member/auth|api/cron|api/wa|_next/static|_next/image|favicon.ico|logo.png|logos/.*|rewards/.*|icon-192.png|icon-512.png|manifest.json|sw.js).*)",
  ],
};
