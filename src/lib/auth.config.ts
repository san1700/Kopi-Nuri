import type { NextAuthConfig } from "next-auth";
import type { StaffRole } from "@/types/next-auth";

/**
 * Konfigurasi Auth.js yang ringan dan kompatibel dengan Edge Middleware
 * (tanpa Prisma atau bcryptjs agar ukuran bundle middleware < 1 MB).
 */
export const authConfig: NextAuthConfig = {
  trustHost: true,
  pages: {
    signIn: "/login",
  },
  session: {
    strategy: "jwt",
  },
  providers: [],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = (user.id as string) ?? "";
        token.role = user.role;
        token.sessionVersion = user.sessionVersion ?? 1;
        token.brandId = user.brandId ?? null;
        token.branchId = user.branchId ?? null;
        token.brandName = user.brandName ?? null;
        token.branchName = user.branchName ?? null;
        token.brandSlug = user.brandSlug ?? null;
        token.logoUrl = user.logoUrl ?? null;
        token.primaryColor = user.primaryColor ?? null;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string;
        session.user.role = token.role as StaffRole;
        session.user.sessionVersion =
          typeof token.sessionVersion === "number"
            ? token.sessionVersion
            : undefined;
        session.user.brandId = (token.brandId as string | null) ?? null;
        session.user.branchId = (token.branchId as string | null) ?? null;
        session.user.brandName = (token.brandName as string | null) ?? null;
        session.user.branchName = (token.branchName as string | null) ?? null;
        session.user.brandSlug = (token.brandSlug as string | null) ?? null;
        session.user.logoUrl = (token.logoUrl as string | null) ?? null;
        session.user.primaryColor = (token.primaryColor as string | null) ?? null;
      }
      return session;
    },
  },
};
