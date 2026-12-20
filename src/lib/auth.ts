import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { compare } from "bcryptjs";
import { headers } from "next/headers";
import prisma from "@/lib/prisma";
import {
  checkLoginRateLimit,
  recordLoginFailure,
  resetLoginAttempts,
} from "@/lib/auth-rate-limit";
import { authConfig } from "@/lib/auth.config";

// Hash dummy bcrypt cost 10 untuk menyamakan waktu respons ketika user tidak ditemukan/nonaktif
const DUMMY_BCRYPT_HASH =
  "$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy";

async function resolveClientIpForRateLimit(): Promise<string> {
  try {
    const h = await headers();
    const raw =
      h.get("x-vercel-forwarded-for") ||
      h.get("x-real-ip") ||
      h.get("cf-connecting-ip") ||
      h.get("x-forwarded-for") ||
      "unknown";
    const firstIp = raw.split(",")[0]?.trim().toLowerCase() || "unknown";
    return firstIp.replace(/[^a-z0-9.:_-]/g, "").slice(0, 64) || "unknown";
  } catch {
    return "unknown";
  }
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      name: "Credentials",
      credentials: {
        username: { label: "Username", type: "text" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.username || !credentials?.password) return null;

        const username = String(credentials.username).trim().toLowerCase();
        const password = String(credentials.password);
        const clientIp = await resolveClientIpForRateLimit();
        // Kunci rate limit digabung dengan IP klien agar pihak ketiga tidak bisa memblokir login pemilik akun sah
        const rateKey = `staff:${username}:${clientIp}`;

        const rateCheck = await checkLoginRateLimit(rateKey);
        if (!rateCheck.allowed) {
          return null;
        }

        const user = await prisma.user.findUnique({
          where: { username },
          include: {
            brand: {
              select: {
                id: true,
                name: true,
                slug: true,
                logoUrl: true,
                primaryColor: true,
              },
            },
            branch: {
              select: {
                id: true,
                name: true,
                brandId: true,
                brand: {
                  select: {
                    id: true,
                    name: true,
                    slug: true,
                    logoUrl: true,
                    primaryColor: true,
                  },
                },
              },
            },
          },
        });

        const hasValidBranch =
          user &&
          ((user.role !== "SM" && user.role !== "CASHIER") || Boolean(user.branchId));

        if (!user || !user.isActive || !hasValidBranch) {
          await compare(password, DUMMY_BCRYPT_HASH).catch(() => false);
          await recordLoginFailure(rateKey);
          return null;
        }

        const isValid = await compare(password, user.passwordHash);

        if (!isValid) {
          await recordLoginFailure(rateKey);
          return null;
        }

        await resetLoginAttempts(rateKey);

        const resolvedBrand = user.branch?.brand ?? user.brand ?? null;

        return {
          id: user.id,
          name: user.name,
          role: user.role,
          sessionVersion: user.sessionVersion,
          brandId: user.role === "GM" ? null : resolvedBrand?.id ?? user.brandId ?? null,
          branchId: user.role === "GM" ? null : user.branchId ?? null,
          brandName:
            user.role === "GM"
              ? "Bento Group Indonesia"
              : resolvedBrand?.name ?? null,
          branchName: user.role === "GM" ? "Semua Outlet" : user.branch?.name ?? null,
          brandSlug: user.role === "GM" ? null : resolvedBrand?.slug ?? null,
          logoUrl:
            user.role === "GM"
              ? "/logo-bgi.jpg"
              : resolvedBrand?.logoUrl ?? null,
          primaryColor: resolvedBrand?.primaryColor ?? "#1F5C2E",
        };
      },
    }),
  ],
});
