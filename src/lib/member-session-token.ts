import { SignJWT, jwtVerify } from "jose";

export const MEMBER_SESSION_COOKIE = "kopi_nuri_member_session";
export const MEMBER_SESSION_MAX_AGE = 60 * 60 * 24 * 30; // 30 hari

export const MEMBER_SESSION_SECRET_STRING =
  process.env.AUTH_SECRET ?? "dev-secret-ganti-di-production-min-32-char";

export function getMemberSessionSecret(): Uint8Array {
  return new TextEncoder().encode(MEMBER_SESSION_SECRET_STRING);
}

export interface ActiveMemberSession {
  status: "active";
  memberId: string;
  memberCode: string;
  brandId: string;
  branchId: string;
}

export interface OnboardingMemberSession {
  status: "onboarding";
  brandId: string;
  email: string;
  name: string;
}

export type MemberSession = ActiveMemberSession | OnboardingMemberSession;

/**
 * Buat JWT string untuk session member (active atau onboarding)
 */
export async function signMemberSessionToken(
  session: MemberSession
): Promise<string> {
  return new SignJWT({ ...session })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MEMBER_SESSION_MAX_AGE}s`)
    .sign(getMemberSessionSecret());
}

/**
 * Verifikasi JWT session member (Edge-safe, tanpa akses database).
 * Mendukung payload lama tanpa field `status` sebagai active session.
 */
export async function verifyMemberSessionToken(
  token: string
): Promise<MemberSession | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getMemberSessionSecret());

    if (payload.status === "onboarding") {
      const brandId = payload.brandId;
      const email = payload.email;
      const name = payload.name;
      if (
        typeof brandId !== "string" ||
        !brandId ||
        typeof email !== "string" ||
        !email ||
        typeof name !== "string"
      ) {
        return null;
      }
      return {
        status: "onboarding",
        brandId,
        email,
        name,
      };
    }

    const memberId = payload.memberId;
    const memberCode = payload.memberCode;
    const brandId = payload.brandId;
    const branchId = payload.branchId;

    if (typeof memberId !== "string" || !memberId || typeof memberCode !== "string") {
      return null;
    }

    return {
      status: "active",
      memberId,
      memberCode,
      brandId: typeof brandId === "string" ? brandId : "",
      branchId: typeof branchId === "string" ? branchId : "",
    };
  } catch {
    return null;
  }
}
