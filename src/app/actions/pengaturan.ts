"use server";

import prisma from "@/lib/prisma";
import {
  requireGM,
  requireManager,
  resolveBranchScope,
} from "@/lib/auth-guard";
import { getAllSettings, SETTING_KEYS } from "@/lib/settings";
import { recordAuditLog } from "@/lib/audit";
import { updateGmCredentials } from "@/lib/gm-security";
import { updateOutletSmPhone } from "@/lib/member-chat";
import {
  deleteUnusedStaff,
  hasStaffActivity,
  STAFF_ACTIVITY_COUNT_SELECT,
} from "@/lib/staff-management";
import { hash } from "bcryptjs";
import { revalidatePath } from "next/cache";
import { z } from "zod";

const SettingsSchema = z
  .object({
    brandId: z.string().min(1, "Brand wajib dipilih"),
    earn_rupiah_unit: z.coerce.number().int().min(1000, "Minimal Rp 1.000 per unit"),
    earn_points_per_unit: z.coerce.number().int().min(1, "Minimal 1 poin per unit"),
    signup_bonus: z.coerce.number().int().min(0, "Bonus daftar tidak boleh negatif"),
    redeem_min_points: z.coerce.number().int().min(1, "Minimal tukar minimal 1 poin"),
    redeem_daily_limit: z.coerce
      .number()
      .int()
      .min(0, "Batas penukaran harian minimal 0 (0 = tanpa batas)"),
    level_silver_min: z.coerce.number().int().min(0, "Ambang Silver minimal 0"),
    level_gold_min: z.coerce.number().int().min(1, "Ambang Gold minimal 1"),
    level_platinum_min: z.coerce.number().int().min(2, "Ambang Platinum minimal 2"),
    wa_inactive_days: z.coerce.number().int().min(1, "Hari tidak aktif minimal 1"),
    wa_cooldown_days: z.coerce.number().int().min(1, "Cooldown minimal 1 hari"),
    wa_enable_comeback: z.enum(["true", "false"]).default("true"),
    wa_enable_welcome: z.enum(["true", "false"]).default("false"),
    wa_enable_transaction: z.enum(["true", "false"]).default("false"),
    wa_enable_redemption: z.enum(["true", "false"]).default("false"),
  })
  .refine((d) => d.level_gold_min > d.level_silver_min, {
    message: "Ambang Gold harus lebih besar dari Silver",
    path: ["level_gold_min"],
  })
  .refine((d) => d.level_platinum_min > d.level_gold_min, {
    message: "Ambang Platinum harus lebih besar dari Gold",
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

/**
 * Ambil pengaturan aturan bisnis per Brand & seluruh staf SM/Kasir (KHUSUS GM)
 */
export async function getSettingsAndCashiers(requestedBrandId?: string) {
  await requireGM();

  const brands = await prisma.brand.findMany({
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
    select: { id: true, slug: true, name: true, isActive: true },
  });

  const selectedBrand =
    (requestedBrandId && brands.find((b) => b.id === requestedBrandId)) ||
    brands.find((b) => b.slug === "kopi-nuri-indonesia") ||
    brands[0];

  if (!selectedBrand) {
    throw new Error("Data brand tidak ditemukan");
  }

  const [settingsMap, rawUsers, outlets] = await Promise.all([
    getAllSettings(selectedBrand.id),
    prisma.user.findMany({
      where: { role: { in: ["GM", "SM", "CASHIER"] } },
      orderBy: [{ role: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        name: true,
        username: true,
        role: true,
        isActive: true,
        branchId: true,
        brandId: true,
        createdAt: true,
        branch: { select: { id: true, name: true, isActive: true } },
        brand: { select: { id: true, name: true } },
        _count: { select: STAFF_ACTIVITY_COUNT_SELECT },
      },
    }),
    prisma.branch.findMany({
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
      select: { id: true, name: true, brandId: true, isActive: true, smPhone: true },
    }),
  ]);

  const users = rawUsers.map(({ _count, ...user }) => ({
    ...user,
    hasActivity: hasStaffActivity(_count),
  }));

  return {
    brands,
    outlets,
    selectedBrandId: selectedBrand.id,
    settings: {
      earn_rupiah_unit: settingsMap[SETTING_KEYS.EARN_RUPIAH_UNIT] ?? "10000",
      earn_points_per_unit:
        settingsMap[SETTING_KEYS.EARN_POINTS_PER_UNIT] ?? "5",
      signup_bonus: settingsMap[SETTING_KEYS.SIGNUP_BONUS] ?? "10",
      redeem_min_points: settingsMap[SETTING_KEYS.REDEEM_MIN_POINTS] ?? "100",
      redeem_daily_limit: settingsMap[SETTING_KEYS.REDEEM_DAILY_LIMIT] ?? "0",
      level_silver_min: settingsMap[SETTING_KEYS.LEVEL_SILVER_MIN] ?? "0",
      level_gold_min: settingsMap[SETTING_KEYS.LEVEL_GOLD_MIN] ?? "500",
      level_platinum_min:
        settingsMap[SETTING_KEYS.LEVEL_PLATINUM_MIN] ?? "1500",
      wa_inactive_days: settingsMap[SETTING_KEYS.WA_INACTIVE_DAYS] ?? "3",
      wa_cooldown_days: settingsMap[SETTING_KEYS.WA_COOLDOWN_DAYS] ?? "7",
      wa_enable_comeback: settingsMap[SETTING_KEYS.WA_ENABLE_COMEBACK] ?? "true",
      wa_enable_welcome: settingsMap[SETTING_KEYS.WA_ENABLE_WELCOME] ?? "false",
      wa_enable_transaction:
        settingsMap[SETTING_KEYS.WA_ENABLE_TRANSACTION] ?? "false",
      wa_enable_redemption:
        settingsMap[SETTING_KEYS.WA_ENABLE_REDEMPTION] ?? "false",
    },
    users,
  };
}

/**
 * Simpan pengaturan aturan poin/level/WA per Brand (KHUSUS GM)
 */
export async function updateSettings(raw: Record<string, string | number>) {
  const user = await requireGM();

  const parsed = SettingsSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0].message,
    };
  }

  const { brandId, ...settingFields } = parsed.data;
  const brand = await prisma.brand.findUnique({
    where: { id: brandId },
    select: { id: true, name: true },
  });
  if (!brand) {
    return { success: false, error: "Brand tidak ditemukan" };
  }

  const entries = Object.entries(settingFields);
  await prisma.$transaction(async (tx) => {
    const dbActor = await tx.user.findUnique({
      where: { id: user.id },
      select: { isActive: true, role: true },
    });
    if (!dbActor || !dbActor.isActive || dbActor.role !== "GM") {
      throw new Error("Akses ditolak: akun GM tidak aktif");
    }

    for (const [key, val] of entries) {
      await tx.setting.upsert({
        where: { brandId_key: { brandId, key } },
        update: { value: String(val) },
        create: { brandId, key, value: String(val) },
      });
    }

    await recordAuditLog(
      {
        brandId,
        actorId: user.id,
        action: "SETTING_UPDATE",
        targetType: "Brand",
        targetId: brandId,
        reason: `Perbarui pengaturan aturan ${brand.name}`,
      },
      tx
    );
  });

  revalidatePath("/admin/pengaturan");
  revalidatePath("/admin");
  revalidatePath("/kasir");
  revalidatePath("/member");

  return { success: true };
}

const UpdateOutletSmPhoneSchema = z.object({
  branchId: z.string().trim().min(1, "Outlet wajib dipilih"),
  smPhone: z.string().max(30, "Nomor WhatsApp terlalu panjang").default(""),
});

/**
 * Atur nomor WhatsApp Store Manager (SM) untuk satu Outlet (KHUSUS GM)
 */
export async function updateOutletSmPhoneAction(raw: {
  branchId: string;
  smPhone: string;
}) {
  try {
    const actor = await requireGM();
    const parsed = UpdateOutletSmPhoneSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        success: false as const,
        error: parsed.error.issues[0].message,
      };
    }

    const updated = await updateOutletSmPhone({
      branchId: parsed.data.branchId,
      smPhone: parsed.data.smPhone,
      actorId: actor.id,
    });

    revalidatePath("/admin/pengaturan");
    revalidatePath("/admin/audit");
    revalidatePath("/member/chat");
    return { success: true as const, smPhone: updated.smPhone };
  } catch (err) {
    return {
      success: false as const,
      error:
        err instanceof Error
          ? err.message
          : "Gagal memperbarui nomor WhatsApp SM outlet",
    };
  }
}

/**
 * Ambil daftar kasir outlet (untuk halaman SM Kelola Kasir & GM)
 */
export async function getOutletCashiers(requestedBranchId?: string) {
  const actor = await requireManager();

  const targetBranchId = resolveBranchScope(actor, requestedBranchId);

  const users = await prisma.user.findMany({
    where: {
      role: "CASHIER",
      ...(targetBranchId ? { branchId: targetBranchId } : {}),
    },
    orderBy: [{ isActive: "desc" }, { createdAt: "asc" }],
    select: {
      id: true,
      name: true,
      username: true,
      role: true,
      isActive: true,
      branchId: true,
      brandId: true,
      createdAt: true,
      branch: { select: { id: true, name: true } },
    },
  });

  const branch = targetBranchId
    ? await prisma.branch.findUnique({
        where: { id: targetBranchId },
        select: { id: true, name: true },
      })
    : null;

  return {
    role: actor.role,
    branchName: branch?.name ?? actor.branchName ?? "Semua Outlet",
    users,
  };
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

export async function toggleCashierStatus(userId: string) {
  const actor = await requireManager();

  if (userId === actor.id) {
    return { success: false, error: "Tidak dapat menonaktifkan akun sendiri" };
  }

  const targetUser = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, isActive: true, branchId: true, brandId: true, username: true },
  });

  if (!targetUser) {
    return { success: false, error: "User tidak ditemukan" };
  }

  if (targetUser.role === "GM") {
    return {
      success: false,
      error: "Status akun GM hanya dikelola melalui CLI",
    };
  }

  if (actor.role === "SM") {
    if (targetUser.role !== "CASHIER" || targetUser.branchId !== actor.branchId) {
      return {
        success: false,
        error: "Akses ditolak: Anda hanya dapat mengelola kasir di outlet sendiri",
      };
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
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
      throw new Error("Akses ditolak: Anda hanya dapat mengelola kasir di outlet sendiri");
    }

    const row = await tx.user.update({
      where: { id: userId },
      data: {
        isActive: !targetUser.isActive,
        sessionVersion: { increment: 1 },
      },
    });

    await recordAuditLog(
      {
        brandId: targetUser.brandId,
        branchId: targetUser.branchId,
        actorId: actor.id,
        action: "STAFF_TOGGLE",
        targetType: "User",
        targetId: targetUser.id,
        reason: `${row.isActive ? "Aktifkan" : "Nonaktifkan"} staf "${targetUser.username}"`,
      },
      tx
    );

    return row;
  });

  revalidatePath("/admin/pengaturan");
  revalidatePath("/admin/staf");
  return { success: true, isActive: updated.isActive };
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
export async function getAuditLogs(params?: {
  brandId?: string;
  branchId?: string;
  action?: string;
  page?: number;
  limit?: number;
}) {
  await requireGM();

  const page = Math.max(1, params?.page ?? 1);
  const limit = Math.min(50, Math.max(1, params?.limit ?? 20));
  const skip = (page - 1) * limit;

  const where = {
    ...(params?.brandId && params.brandId !== "ALL"
      ? { brandId: params.brandId }
      : {}),
    ...(params?.branchId && params.branchId !== "ALL"
      ? { branchId: params.branchId }
      : {}),
    ...(params?.action && params.action !== "ALL"
      ? { action: params.action }
      : {}),
  };

  const [totalCount, logs, brands, outlets] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
      include: {
        actor: { select: { id: true, name: true, username: true, role: true } },
        brand: { select: { id: true, name: true } },
        branch: { select: { id: true, name: true } },
      },
    }),
    prisma.brand.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    prisma.branch.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, brandId: true },
    }),
  ]);

  return {
    logs,
    brands,
    outlets,
    totalCount,
    totalPages: Math.max(1, Math.ceil(totalCount / limit)),
    currentPage: page,
  };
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
