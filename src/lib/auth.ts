import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { compare } from "bcryptjs";
import prisma from "@/lib/prisma";
import {
  checkLoginRateLimit,
  recordLoginFailure,
  resetLoginAttempts,
} from "@/lib/auth-rate-limit";
import { authConfig } from "@/lib/auth.config";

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
        const rateKey = `staff:${username}`;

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

        if (!user || !user.isActive) {
          await recordLoginFailure(rateKey);
          return null;
        }

        // SM dan Kasir wajib terikat ke 1 outlet
        if ((user.role === "SM" || user.role === "CASHIER") && !user.branchId) {
          return null;
        }

        const isValid = await compare(
          credentials.password as string,
          user.passwordHash
        );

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
