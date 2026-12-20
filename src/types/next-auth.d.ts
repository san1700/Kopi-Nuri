import { DefaultSession, DefaultUser } from "next-auth";
import { DefaultJWT } from "next-auth/jwt";

export type StaffRole = "GM" | "SM" | "CASHIER";

declare module "next-auth" {
  interface User extends DefaultUser {
    role: StaffRole;
    sessionVersion?: number;
    brandId: string | null;
    branchId: string | null;
    brandName: string | null;
    branchName: string | null;
    brandSlug: string | null;
    logoUrl: string | null;
    primaryColor: string | null;
  }

  interface Session extends DefaultSession {
    user: {
      id: string;
      name: string;
      role: StaffRole;
      sessionVersion?: number;
      brandId: string | null;
      branchId: string | null;
      brandName: string | null;
      branchName: string | null;
      brandSlug: string | null;
      logoUrl: string | null;
      primaryColor: string | null;
    } & DefaultSession["user"];
  }
}

declare module "next-auth/jwt" {
  interface JWT extends DefaultJWT {
    id: string;
    role: StaffRole;
    sessionVersion?: number;
    brandId: string | null;
    branchId: string | null;
    brandName: string | null;
    branchName: string | null;
    brandSlug: string | null;
    logoUrl: string | null;
    primaryColor: string | null;
  }
}
