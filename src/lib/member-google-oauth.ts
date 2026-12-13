import { randomBytes } from "crypto";
import { SignJWT, jwtVerify } from "jose";
import prisma from "@/lib/prisma";

export const GOOGLE_OAUTH_STATE_COOKIE = "kopi_nuri_google_oauth_state";
const STATE_TTL_SECONDS = 60 * 10; // 10 menit

const SECRET_STRING =
  process.env.AUTH_SECRET ?? "dev-secret-ganti-di-production-min-32-char";
const SECRET = new TextEncoder().encode(SECRET_STRING);

export interface GoogleUserProfile {
  email: string;
  name: string;
  emailVerified: boolean;
}

export type ResolveGoogleMemberLoginResult =
  | {
      outcome: "active";
      member: {
        id: string;
        code: string;
        name: string;
        brandId: string;
        branchId: string;
      };
    }
  | {
      outcome: "onboarding";
      brandId: string;
      email: string;
      name: string;
    }
  | {
      outcome: "inactive";
      error: string;
    };

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() &&
      process.env.GOOGLE_CLIENT_SECRET?.trim()
  );
}

/**
 * Buat signed state JWT + CSRF nonce untuk Google OAuth
 */
export async function createGoogleOAuthState(
  brandId: string
): Promise<{ state: string; nonce: string }> {
  const nonce = randomBytes(24).toString("hex");
  const state = await new SignJWT({ brandId, nonce })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${STATE_TTL_SECONDS}s`)
    .sign(SECRET);

  return { state, nonce };
}

/**
 * Verifikasi signed state JWT dan cocokkan CSRF nonce dari cookie
 */
export async function verifyGoogleOAuthState(
  stateToken: string,
  expectedNonce: string
): Promise<{ brandId: string } | null> {
  if (!stateToken || !expectedNonce) return null;
  try {
    const { payload } = await jwtVerify(stateToken, SECRET);
    if (
      typeof payload.brandId !== "string" ||
      !payload.brandId ||
      typeof payload.nonce !== "string" ||
      payload.nonce !== expectedNonce
    ) {
      return null;
    }
    return { brandId: payload.brandId };
  } catch {
    return null;
  }
}

/**
 * Bangun URL otorisasi Google OAuth2
 */
export function buildGoogleAuthorizationUrl(params: {
  redirectUri: string;
  state: string;
}): string {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  if (!clientId) {
    throw new Error("GOOGLE_CLIENT_ID belum dikonfigurasi");
  }

  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", params.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", params.state);
  url.searchParams.set("prompt", "select_account");
  return url.toString();
}

/**
 * Tukar authorization code menjadi profil pengguna Google
 */
export async function exchangeGoogleCodeForProfile(params: {
  code: string;
  redirectUri: string;
}): Promise<GoogleUserProfile> {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new Error("Kredensial Google OAuth belum dikonfigurasi");
  }

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: params.code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: params.redirectUri,
      grant_type: "authorization_code",
    }),
  });

  if (!tokenRes.ok) {
    throw new Error(`Gagal menukar kode OAuth Google (${tokenRes.status})`);
  }

  const tokenData = (await tokenRes.json()) as { access_token?: string };
  if (!tokenData.access_token) {
    throw new Error("Access token Google tidak ditemukan");
  }

  const userInfoRes = await fetch(
    "https://www.googleapis.com/oauth2/v3/userinfo",
    {
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
      },
    }
  );

  if (!userInfoRes.ok) {
    throw new Error(`Gagal mengambil profil Google (${userInfoRes.status})`);
  }

  const userInfo = (await userInfoRes.json()) as {
    email?: string;
    name?: string;
    email_verified?: boolean;
  };

  const email = userInfo.email?.trim().toLowerCase();
  if (!email || userInfo.email_verified === false) {
    throw new Error("Email Google tidak tersedia atau belum terverifikasi");
  }

  return {
    email,
    name: userInfo.name?.trim() || email.split("@")[0],
    emailVerified: Boolean(userInfo.email_verified),
  };
}

/**
 * Resolve Brand aktif untuk login portal member (default ke Kopi Nuri)
 */
export async function resolveMemberPortalBrand(brandId?: string | null) {
  if (brandId) {
    const requested = await prisma.brand.findFirst({
      where: {
        id: brandId,
        isActive: true,
        branches: { some: { isActive: true } },
      },
      select: { id: true, slug: true, name: true },
    });
    if (requested) return requested;
  }

  const preferred = await prisma.brand.findFirst({
    where: {
      slug: "kopi-nuri-indonesia",
      isActive: true,
      branches: { some: { isActive: true } },
    },
    select: { id: true, slug: true, name: true },
  });
  if (preferred) return preferred;

  return prisma.brand.findFirst({
    where: {
      isActive: true,
      branches: { some: { isActive: true } },
    },
    orderBy: { createdAt: "asc" },
    select: { id: true, slug: true, name: true },
  });
}

/**
 * Cocokkan email Google pada Brand tertentu:
 * - Member aktif ditemukan -> outcome "active"
 * - Member ditemukan tapi nonaktif -> outcome "inactive"
 * - Belum terdaftar di Brand tersebut -> outcome "onboarding"
 */
export async function resolveGoogleMemberLogin(params: {
  brandId: string;
  email: string;
  name?: string | null;
}): Promise<ResolveGoogleMemberLoginResult> {
  const email = params.email.trim().toLowerCase();
  const displayName = params.name?.trim() || email.split("@")[0];

  const member = await prisma.member.findUnique({
    where: {
      brandId_email: {
        brandId: params.brandId,
        email,
      },
    },
    select: {
      id: true,
      code: true,
      name: true,
      brandId: true,
      branchId: true,
      isActive: true,
    },
  });

  if (member) {
    if (!member.isActive) {
      return {
        outcome: "inactive",
        error:
          "Akun member Anda sedang dinonaktifkan. Hubungi kasir atau Store Manager.",
      };
    }

    return {
      outcome: "active",
      member: {
        id: member.id,
        code: member.code,
        name: member.name,
        brandId: member.brandId,
        branchId: member.branchId,
      },
    };
  }

  return {
    outcome: "onboarding",
    brandId: params.brandId,
    email,
    name: displayName,
  };
}
