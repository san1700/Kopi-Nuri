import { compare, hash } from "bcryptjs";
import { z } from "zod";
import prisma from "@/lib/prisma";
import {
  checkLoginRateLimit,
  recordLoginFailure,
  resetLoginAttempts,
} from "@/lib/auth-rate-limit";
import { recordAuditLog } from "@/lib/audit";

const USERNAME_REGEX = /^[a-z0-9._-]+$/;

const UpdateGmCredentialsSchema = z
  .object({
    actorId: z.string().min(1, "ID akun wajib diisi"),
    currentPassword: z.string().min(1, "Sandi saat ini wajib diisi"),
    newUsername: z.string().optional(),
    newPassword: z.string().optional(),
    confirmPassword: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    const trimmedUsername = data.newUsername?.trim().toLowerCase() ?? "";
    if (trimmedUsername.length > 0) {
      if (trimmedUsername.length < 3) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["newUsername"],
          message: "Username baru minimal 3 karakter",
        });
      } else if (!USERNAME_REGEX.test(trimmedUsername)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["newUsername"],
          message:
            "Username hanya boleh huruf, angka, titik, garis bawah, atau tanda hubung",
        });
      }
    }

    const nextPassword = data.newPassword ?? "";
    if (nextPassword.length > 0) {
      if (nextPassword === "gm123") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["newPassword"],
          message: "Sandi baru tidak boleh menggunakan sandi default gm123",
        });
      } else if (nextPassword.length < 8) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["newPassword"],
          message: "Sandi baru minimal 8 karakter",
        });
      } else if ((data.confirmPassword ?? "") !== nextPassword) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["confirmPassword"],
          message: "Konfirmasi sandi baru tidak cocok",
        });
      }
    }
  });

export interface UpdateGmCredentialsParams {
  actorId: string;
  currentPassword: string;
  newUsername?: string;
  newPassword?: string;
  confirmPassword?: string;
}

export interface UpdateGmCredentialsResult {
  success: true;
  usernameChanged: boolean;
  passwordChanged: boolean;
  newUsername: string;
}

/**
 * Perbarui username dan/atau sandi akun GM secara aman dengan verifikasi sandi saat ini,
 * rate limit, hashing bcryptjs cost 12, dan pencatatan AuditLog tanpa menyimpan sandi.
 */
export async function updateGmCredentials(
  params: UpdateGmCredentialsParams
): Promise<UpdateGmCredentialsResult> {
  const parsed = UpdateGmCredentialsSchema.safeParse(params);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0].message);
  }

  const { actorId, currentPassword, newUsername, newPassword } = parsed.data;

  const actor = await prisma.user.findUnique({
    where: { id: actorId },
    select: {
      id: true,
      username: true,
      passwordHash: true,
      role: true,
      isActive: true,
    },
  });

  if (!actor || !actor.isActive) {
    throw new Error("Akun tidak ditemukan atau tidak aktif");
  }

  if (actor.role !== "GM") {
    throw new Error("Akses ditolak: hanya GM yang dapat mengubah kredensial GM");
  }

  const normalizedNewUsername = newUsername?.trim().toLowerCase() || undefined;
  const usernameChanged = Boolean(
    normalizedNewUsername && normalizedNewUsername !== actor.username
  );
  const passwordChanged = Boolean(newPassword && newPassword.length > 0);

  if (!usernameChanged && !passwordChanged) {
    throw new Error(
      "Masukkan username baru atau sandi baru yang berbeda dari saat ini"
    );
  }

  // Periksa rate limit sebelum memverifikasi sandi saat ini
  const rateKey = `gm-cred:${actor.id}`;
  const rateLimit = await checkLoginRateLimit(rateKey);
  if (!rateLimit.allowed) {
    const remainingMinutes = Math.max(
      1,
      Math.ceil((rateLimit.remainingMs ?? 15 * 60 * 1000) / 60000)
    );
    throw new Error(
      `Terlalu banyak percobaan sandi salah. Coba lagi dalam ${remainingMinutes} menit.`
    );
  }

  const isCurrentValid = await compare(currentPassword, actor.passwordHash);
  if (!isCurrentValid) {
    await recordLoginFailure(rateKey);
    throw new Error("Sandi saat ini tidak sesuai");
  }

  await resetLoginAttempts(rateKey);

  if (usernameChanged && normalizedNewUsername) {
    const existing = await prisma.user.findUnique({
      where: { username: normalizedNewUsername },
      select: { id: true },
    });
    if (existing && existing.id !== actor.id) {
      throw new Error("Username sudah digunakan oleh Staff lain");
    }
  }

  const newPasswordHash =
    passwordChanged && newPassword ? await hash(newPassword, 12) : undefined;

  const finalUsername =
    usernameChanged && normalizedNewUsername
      ? normalizedNewUsername
      : actor.username;

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: actor.id },
      data: {
        ...(usernameChanged && normalizedNewUsername
          ? { username: normalizedNewUsername }
          : {}),
        ...(passwordChanged && newPasswordHash
          ? { passwordHash: newPasswordHash }
          : {}),
        sessionVersion: { increment: 1 },
      },
    });

    const summaryParts: string[] = [];
    if (usernameChanged) {
      summaryParts.push(`username (${actor.username} -> ${finalUsername})`);
    }
    if (passwordChanged) {
      summaryParts.push("sandi");
    }

    await recordAuditLog(
      {
        actorId: actor.id,
        action: "GM_CREDENTIALS_UPDATED",
        targetType: "User",
        targetId: actor.id,
        reason: `GM memperbarui ${summaryParts.join(" dan ")}`,
        metadata: {
          usernameChanged,
          passwordChanged,
          oldUsername: actor.username,
          newUsername: finalUsername,
        },
      },
      tx
    );
  });

  return {
    success: true,
    usernameChanged,
    passwordChanged,
    newUsername: finalUsername,
  };
}
