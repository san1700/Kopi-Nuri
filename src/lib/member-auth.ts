import { cookies } from "next/headers";
import { compare, hash } from "bcryptjs";
import { createHmac, randomInt } from "crypto";
import prisma from "@/lib/prisma";
import {
  checkLoginRateLimit,
  recordLoginFailure,
  resetLoginAttempts,
} from "@/lib/auth-rate-limit";
import {
  MEMBER_SESSION_COOKIE,
  MEMBER_SESSION_MAX_AGE,
  getMemberSessionSecretString,
  signMemberSessionToken,
  verifyMemberSessionToken,
  type ActiveMemberSession,
  type OnboardingMemberSession,
  type MemberSession,
} from "@/lib/member-session-token";
import { GOOGLE_OAUTH_STATE_COOKIE } from "@/lib/member-google-oauth";

export {
  MEMBER_SESSION_COOKIE,
  MEMBER_SESSION_MAX_AGE,
  signMemberSessionToken,
  verifyMemberSessionToken,
  type ActiveMemberSession,
  type OnboardingMemberSession,
  type MemberSession,
};

const OTP_TTL_MS = 5 * 60 * 1000; // 5 menit
const OTP_RESEND_COOLDOWN_MS = 60 * 1000; // 60 detik
const OTP_MAX_ATTEMPTS = 5;

export type SetMemberSessionInput =
  | MemberSession
  | Omit<ActiveMemberSession, "status">;

/**
 * Buat JWT session untuk member dan simpan sebagai cookie httpOnly
 */
export async function setMemberSession(
  session: SetMemberSessionInput
): Promise<void> {
  const normalized: MemberSession =
    "status" in session
      ? session
      : {
          status: "active",
          ...session,
        };

  const token = await signMemberSessionToken(normalized);

  const cookieStore = await cookies();
  cookieStore.set(MEMBER_SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: MEMBER_SESSION_MAX_AGE,
    path: "/",
  });
}

/**
 * Baca session auth member (active maupun onboarding) dari cookie
 */
export async function getMemberAuthSession(): Promise<MemberSession | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(MEMBER_SESSION_COOKIE)?.value;
  if (!token) return null;

  const parsed = await verifyMemberSessionToken(token);
  if (!parsed) return null;

  if (parsed.status === "onboarding") {
    return parsed;
  }

  // Selalu verifikasi status aktif dan tokenVersion member terhadap database
  const m = await prisma.member.findUnique({
    where: { id: parsed.memberId },
    select: {
      brandId: true,
      branchId: true,
      isActive: true,
      tokenVersion: true,
    },
  });
  if (!m || !m.isActive) return null;
  if (
    typeof parsed.tokenVersion !== "number" ||
    parsed.tokenVersion !== m.tokenVersion
  ) {
    return null;
  }

  return {
    ...parsed,
    brandId: m.brandId,
    branchId: m.branchId,
    tokenVersion: m.tokenVersion,
  };
}

/**
 * Baca session member aktif dari cookie (mengembalikan null jika masih onboarding)
 */
export async function getMemberSession(): Promise<ActiveMemberSession | null> {
  const session = await getMemberAuthSession();
  if (!session || session.status !== "active") return null;
  return session;
}

export const CLEAR_MEMBER_COOKIE_SPECS = [
  { name: MEMBER_SESSION_COOKIE, path: "/" },
  { name: MEMBER_SESSION_COOKIE, path: "/member" },
  { name: GOOGLE_OAUTH_STATE_COOKIE, path: "/api/member/auth/google" },
  { name: GOOGLE_OAUTH_STATE_COOKIE, path: "/" },
] as const;

/**
 * Hapus session member (logout) beserta state cookie OAuth jika masih ada
 */
export async function clearMemberSession(): Promise<void> {
  const cookieStore = await cookies();
  for (const spec of CLEAR_MEMBER_COOKIE_SPECS) {
    cookieStore.set(spec.name, "", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 0,
      path: spec.path,
    });
  }
}

// --- PIN Hashing ---
export async function hashPin(pin: string): Promise<string> {
  return await hash(pin, 10);
}

export async function verifyPin(pin: string, pinHash: string): Promise<boolean> {
  return await compare(pin, pinHash);
}

// --- Rate limit login member per brand (berbasis DB) ---
export async function checkRateLimit(
  phone: string,
  brandId = "default"
): Promise<{ allowed: boolean; remainingMs?: number }> {
  return checkLoginRateLimit(`member:${brandId}:${phone}`);
}

export async function recordFailedAttempt(
  phone: string,
  brandId = "default"
): Promise<void> {
  return recordLoginFailure(`member:${brandId}:${phone}`);
}

export async function clearLoginAttempts(
  phone: string,
  brandId = "default"
): Promise<void> {
  return resetLoginAttempts(`member:${brandId}:${phone}`);
}

// --- OTP berbasis Database per brand ---
export type OtpPurpose = "REGISTER" | "PASSWORD_RESET";

function hashOtpCode(
  brandId: string,
  purpose: OtpPurpose,
  phone: string,
  otp: string
): string {
  return createHmac("sha256", getMemberSessionSecretString())
    .update(`${brandId}:${purpose}:${phone}:${otp.trim()}`)
    .digest("hex");
}

export type GenerateOtpResult =
  | { ok: true; otp: string }
  | { ok: false; error: string; retryAfterSec: number };

/**
 * Buat kode OTP 6 digit per brand dan tujuan, simpan hash SHA-256 ke tabel OtpCode.
 */
export async function generateOtp(
  phone: string,
  brandId: string,
  purpose: OtpPurpose = "REGISTER",
  ttlMs = OTP_TTL_MS
): Promise<GenerateOtpResult> {
  const now = new Date();

  const latest = await prisma.otpCode.findFirst({
    where: { brandId, purpose, phone },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });

  if (latest) {
    const elapsedMs = now.getTime() - latest.createdAt.getTime();
    if (elapsedMs < OTP_RESEND_COOLDOWN_MS) {
      const retryAfterSec = Math.ceil(
        (OTP_RESEND_COOLDOWN_MS - elapsedMs) / 1000
      );
      return {
        ok: false,
        retryAfterSec,
        error: `Tunggu ${retryAfterSec} detik sebelum meminta kode verifikasi baru.`,
      };
    }
  }

  const otp = String(randomInt(100000, 1000000));
  const codeHash = hashOtpCode(brandId, purpose, phone, otp);
  const expiresAt = new Date(now.getTime() + ttlMs);

  await prisma.otpCode.create({
    data: {
      brandId,
      purpose,
      phone,
      codeHash,
      expiresAt,
      attempts: 0,
    },
  });

  return { ok: true, otp };
}

/**
 * Verifikasi OTP dari tabel OtpCode (scoped ke brandId & purpose)
 */
export async function verifyOtp(
  phone: string,
  inputOtp: string,
  brandId: string,
  purpose: OtpPurpose = "REGISTER"
): Promise<{ valid: boolean; error?: string }> {
  const now = new Date();
  const record = await prisma.otpCode.findFirst({
    where: { brandId, purpose, phone, usedAt: null },
    orderBy: { createdAt: "desc" },
  });

  if (!record) {
    return {
      valid: false,
      error: "Kode verifikasi tidak ditemukan atau sudah digunakan. Silakan minta kode baru.",
    };
  }

  if (record.expiresAt <= now) {
    return {
      valid: false,
      error: "Kode verifikasi sudah kadaluarsa. Silakan minta kode baru.",
    };
  }

  if (record.attempts >= OTP_MAX_ATTEMPTS) {
    return {
      valid: false,
      error: "Terlalu banyak percobaan kode salah. Silakan minta kode baru.",
    };
  }

  const inputHash = hashOtpCode(brandId, purpose, phone, inputOtp);
  if (inputHash !== record.codeHash) {
    await prisma.otpCode.update({
      where: { id: record.id },
      data: { attempts: { increment: 1 } },
    });
    return {
      valid: false,
      error: "Kode OTP tidak sesuai.",
    };
  }

  const updated = await prisma.otpCode.updateMany({
    where: { id: record.id, usedAt: null },
    data: { usedAt: now },
  });

  if (updated.count !== 1) {
    return {
      valid: false,
      error: "Kode OTP sudah digunakan.",
    };
  }

  return { valid: true };
}
