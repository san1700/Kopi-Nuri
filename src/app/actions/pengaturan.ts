"use server";

import prisma from "@/lib/prisma";
import {
  requireGM,
  requireManager,
  resolveBranchScope,
} from "@/lib/auth-guard";
import { getAllSettings } from "@/lib/settings";
import { previewBrandSettings, saveBrandSettings } from "@/lib/brand-settings";
import { RULE_FIELDS, type RuleValues } from "@/lib/brand-settings-fields";
import { getWibDayBounds } from "@/lib/format";
import { recordAuditLog } from "@/lib/audit";
import { updateGmCredentials } from "@/lib/gm-security";
import {
  deleteUnusedStaff,
  hasStaffActivity,
  STAFF_ACTIVITY_COUNT_SELECT,
} from "@/lib/staff-management";
import type { Prisma } from "@prisma/client";
import { hash } from "bcryptjs";
import { revalidatePath } from "next/cache";
import { z } from "zod";

const RulesSchema = z
  .object({
    earn_rupiah_unit: z.coerce.number().int().min(1000, "Belanja kelipatan minimal Rp1.000"),
    earn_points_per_unit: z.coerce.number().int().min(1, "Poin per kelipatan minimal 1"),
    signup_bonus: z.coerce.number().int().min(0, "Bonus daftar tidak boleh negatif"),
    redeem_min_points: z.coerce.number().int().min(1, "Minimal poin untuk menukar adalah 1"),
    redeem_daily_limit: z.coerce
      .number()
      .int()
      .min(0, "Batas penukaran per hari minimal 0 (0 = tanpa batas)"),
    level_silver_min: z.coerce.number().int().min(0, "Batas Silver minimal 0"),
    level_gold_min: z.coerce.number().int().min(1, "Batas Gold minimal 1"),
    level_platinum_min: z.coerce.number().int().min(2, "Batas Platinum minimal 2"),
  })
  .refine((d) => d.level_gold_min > d.level_silver_min, {
    message: "Batas Gold harus lebih besar dari Silver",
    path: ["level_gold_min"],
  })
  .refine((d) => d.level_platinum_min > d.level_gold_min, {
    message: "Batas Platinum harus lebih besar dari Gold",
    path: ["level_platinum_min"],
  });

const CreateStaffSchema = z.object({
  name: z.string().trim().min(2, "Nama minimal 2 karakter"),
  username: z
    .string()
    .trim()
    .min(3, "Username minimal 3 karakter")
    .regex(
      /^[a-zA-Z0-9_.-]+$/,
      "Username hanya boleh huruf, angka, titik, atau garis bawah"
    ),
  password: z.string().min(6, "Password minimal 6 karakter"),
  role: z.enum(["CASHIER", "SM"]).default("CASHIER"),
  branchId: z.string().optional(),
});

const ResetPasswordSchema = z.object({
  userId: z.string().min(1),
  newPassword: z.string().min(6, "Password baru minimal 6 karakter"),
});

const DeleteStaffSchema = z.object({
  userId: z.string().trim().min(1, "ID staf wajib diisi"),
});

/** Data halaman Pengaturan (KHUSUS GM). `rules` kosong selama Brand belum dipilih. */
export async function getPengaturanData(brandId?: string) {
  const actor = await requireGM();
  const [rules, me] = await Promise.all([
    brandId ? getAllSettings(brandId) : null,
    prisma.user.findUniqueOrThrow({ where: { id: actor.id }, select: { username: true } }),
  ]);
  return {
    username: me.username,
    rules:
      rules && (Object.fromEntries(RULE_FIELDS.map((f) => [f.key, rules[f.key]])) as RuleValues),
  };
}

/** Lihat dulu apa saja yang berubah sebelum aturan poin disimpan (KHUSUS GM). */
export async function previewRulesAction(brandId: string, raw: RuleValues) {
  await requireGM();
  const parsed = RulesSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false as const, error: parsed.error.issues[0].message };
  }
  return { success: true as const, ...(await previewBrandSettings(brandId, parsed.data)) };
}

/** Simpan aturan poin dan level satu Brand (KHUSUS GM). */
export async function updateRulesAction(brandId: string, raw: RuleValues) {
  const actor = await requireGM();
  const parsed = RulesSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false as const, error: parsed.error.issues[0].message };
  }
  await saveBrandSettings({
    actorId: actor.id,
    brandId,
    title: "Ubah aturan poin",
    values: parsed.data,
  });
  revalidatePath("/admin", "layout");
  revalidatePath("/kasir", "layout");
  revalidatePath("/member", "layout");
  return { success: true as const };
}

/**
 * Akun staf: SM hanya melihat kasir outletnya sendiri, GM melihat semua peran.
 */
export async function getStaffList(scope: { brandId?: string; branchId?: string }) {
  const actor = await requireManager();
  const isGM = actor.role === "GM";
  const branchId = resolveBranchScope(actor, scope.branchId);

  const rows = await prisma.user.findMany({
    where: {
      ...(branchId ? { branchId } : {}),
      ...(isGM ? (scope.brandId ? { brandId: scope.brandId } : {}) : { role: "CASHIER" }),
    },
    orderBy: [{ isActive: "desc" }, { role: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      name: true,
      username: true,
      role: true,
      isActive: true,
      createdAt: true,
      brand: { select: { name: true } },
      branch: { select: { name: true } },
      _count: { select: STAFF_ACTIVITY_COUNT_SELECT },
    },
  });

  return rows.map(({ _count, ...user }) => ({
    ...user,
    /** Hanya akun nonaktif yang belum pernah dipakai yang boleh dihapus permanen. */
    canDelete: isGM && user.role !== "GM" && !user.isActive && !hasStaffActivity(_count),
  }));
}

/**
 * Buat akun Kasir (SM untuk outletnya sendiri) atau SM/Kasir (GM untuk outlet tertentu).
 * Akun GM TIDAK PERNAH dibuat dari web UI (hanya via CLI/seed).
 */
export async function createCashier(formData: FormData) {
  const actor = await requireManager();

  const requestedRole = (formData.get("role") as string) || "CASHIER";
  if (requestedRole === "GM") {
    return {
      success: false,
      error: "Akun GM hanya dapat dibuat melalui script CLI atau seed",
    };
  }

  const parsed = CreateStaffSchema.safeParse({
    name: formData.get("name"),
    username: formData.get("username"),
    password: formData.get("password"),
    role: requestedRole,
    branchId: (formData.get("branchId") as string) || undefined,
  });

  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0].message,
    };
  }

  if (actor.role === "SM" && parsed.data.role !== "CASHIER") {
    return {
      success: false,
      error: "SM hanya dapat menambahkan akun Kasir di outletnya sendiri",
    };
  }

  let targetBranchId = resolveBranchScope(actor, parsed.data.branchId);
  if (!targetBranchId) {
    const pilotBranch = await prisma.branch.findFirst({
      where: { isActive: true },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    });
    targetBranchId = pilotBranch?.id;
  }
  if (!targetBranchId) {
    return { success: false, error: "Outlet target wajib dipilih" };
  }

  const branch = await prisma.branch.findUnique({
    where: { id: targetBranchId },
    select: { id: true, name: true, brandId: true },
  });
  if (!branch) {
    return { success: false, error: "Outlet tidak ditemukan" };
  }

  const username = parsed.data.username.toLowerCase();
  const existing = await prisma.user.findUnique({ where: { username } });
  if (existing) {
    return {
      success: false,
      error: `Username "${username}" sudah digunakan`,
    };
  }

  const passwordHash = await hash(parsed.data.password, 10);

  await prisma.$transaction(async (tx) => {
    const dbActor = await tx.user.findUnique({
      where: { id: actor.id },
      select: { isActive: true, role: true, branchId: true },
    });
    if (!dbActor || !dbActor.isActive || (dbActor.role !== "GM" && dbActor.role !== "SM")) {
      throw new Error("Akses ditolak: akun pengelola tidak aktif");
    }
    if (dbActor.role === "SM" && (parsed.data.role !== "CASHIER" || dbActor.branchId !== branch.id)) {
      throw new Error("Akses ditolak: SM hanya dapat menambahkan kasir di outlet sendiri");
    }

    const created = await tx.user.create({
      data: {
        name: parsed.data.name,
        username,
        passwordHash,
        role: parsed.data.role,
        isActive: true,
        brandId: branch.brandId,
        branchId: branch.id,
      },
    });

    await recordAuditLog(
      {
        brandId: branch.brandId,
        branchId: branch.id,
        actorId: actor.id,
        action: "STAFF_CREATE",
        targetType: "User",
        targetId: created.id,
        reason: `Buat akun ${created.role} "${created.username}" di ${branch.name}`,
      },
      tx
    );
  });

  revalidatePath("/admin/pengaturan");
  revalidatePath("/admin/staf");
  return { success: true };
}

export async function resetCashierPassword(formData: FormData) {
  const actor = await requireManager();

  const parsed = ResetPasswordSchema.safeParse({
    userId: formData.get("userId"),
    newPassword: formData.get("newPassword"),
  });

  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0].message,
    };
  }

  const targetUser = await prisma.user.findUnique({
    where: { id: parsed.data.userId },
    select: { id: true, role: true, branchId: true, brandId: true, username: true },
  });

  if (!targetUser) {
    return { success: false, error: "User tidak ditemukan" };
  }

  if (targetUser.role === "GM") {
    return {
      success: false,
      error: "Password akun GM hanya dapat direset lewat CLI",
    };
  }

  if (actor.role === "SM") {
    if (targetUser.role !== "CASHIER" || targetUser.branchId !== actor.branchId) {
      return {
        success: false,
        error: "Akses ditolak: Anda hanya dapat mereset password kasir di outlet sendiri",
      };
    }
  }

  const passwordHash = await hash(parsed.data.newPassword, 10);
  await prisma.$transaction(async (tx) => {
    const dbActor = await tx.user.findUnique({
      where: { id: actor.id },
      select: { isActive: true, role: true, branchId: true },
    });
    if (!dbActor || !dbActor.isActive || (dbActor.role !== "GM" && dbActor.role !== "SM")) {
      throw new Error("Akses ditolak: akun pengelola tidak aktif");
    }
    if (
      dbActor.role === "SM" &&
      (targetUser.role !== "CASHIER" || dbActor.branchId !== targetUser.branchId)
    ) {
      throw new Error("Akses ditolak: Anda hanya dapat mereset password kasir di outlet sendiri");
    }

    await tx.user.update({
      where: { id: targetUser.id },
      data: {
        passwordHash,
        sessionVersion: { increment: 1 },
      },
    });

    await recordAuditLog(
      {
        brandId: targetUser.brandId,
        branchId: targetUser.branchId,
        actorId: actor.id,
        action: "STAFF_PASSWORD_RESET",
        targetType: "User",
        targetId: targetUser.id,
        reason: `Reset password staf "${targetUser.username}"`,
      },
      tx
    );
  });

  revalidatePath("/admin/pengaturan");
  revalidatePath("/admin/staf");
  return { success: true };
}

/**
 * Ambil Log Audit (KHUSUS GM)
 */
export async function getAuditLogs(params: {
  brandId?: string;
  branchId?: string;
  search?: string;
  /** Kosong berarti semua. */
  actions?: string[];
  startDate?: string;
  endDate?: string;
  page?: number;
  limit?: number;
}) {
  await requireGM();

  const page = Math.max(1, params.page ?? 1);
  const limit = Math.min(100, Math.max(1, params.limit ?? 15));
  const search = params.search?.trim();
  const contains = { contains: search, mode: "insensitive" as const };

  const where: Prisma.AuditLogWhereInput = {
    ...(params.brandId ? { brandId: params.brandId } : {}),
    ...(params.branchId ? { branchId: params.branchId } : {}),
    ...(params.actions?.length ? { action: { in: params.actions } } : {}),
    ...(params.startDate || params.endDate
      ? {
          createdAt: {
            ...(params.startDate ? { gte: getWibDayBounds(params.startDate).start } : {}),
            ...(params.endDate ? { lte: getWibDayBounds(params.endDate).end } : {}),
          },
        }
      : {}),
    ...(search
      ? { OR: [{ reason: contains }, { actor: { OR: [{ name: contains }, { username: contains }] } }] }
      : {}),
  };

  const [totalCount, items] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
      include: {
        actor: { select: { name: true, username: true, role: true } },
        brand: { select: { name: true } },
        branch: { select: { name: true } },
      },
    }),
  ]);
  return { items, totalCount };
}

/**
 * Perbarui username dan/atau sandi akun GM yang sedang login (KHUSUS GM)
 */
export async function updateMyGmCredentials(formData: FormData) {
  try {
    const actor = await requireGM();

    const currentPassword = String(formData.get("currentPassword") ?? "");
    const newUsername = (formData.get("newUsername") as string | null) ?? undefined;
    const newPassword = (formData.get("newPassword") as string | null) ?? undefined;
    const confirmPassword =
      (formData.get("confirmPassword") as string | null) ?? undefined;

    await updateGmCredentials({
      actorId: actor.id,
      currentPassword,
      newUsername,
      newPassword,
      confirmPassword,
    });

    revalidatePath("/admin/pengaturan");
    revalidatePath("/admin/audit");
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error ? err.message : "Gagal memperbarui kredensial GM",
    };
  }
}

/**
 * Hapus permanen akun Staff (SM / CASHIER) nonaktif tanpa riwayat aktivitas (KHUSUS GM)
 */
export async function deleteUnusedStaffAction(userId: string) {
  try {
    const actor = await requireGM();
    const parsed = DeleteStaffSchema.safeParse({ userId });
    if (!parsed.success) {
      return {
        success: false as const,
        error: parsed.error.issues[0].message,
      };
    }

    const result = await deleteUnusedStaff({
      actorId: actor.id,
      targetStaffId: parsed.data.userId,
    });

    revalidatePath("/admin/pengaturan");
    revalidatePath("/admin/staf");
    revalidatePath("/admin/audit");
    return result;
  } catch (err) {
    return {
      success: false as const,
      error: err instanceof Error ? err.message : "Gagal menghapus akun staf",
    };
  }
}
