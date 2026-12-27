import type { Prisma } from "@prisma/client";
import { recordAuditLog } from "@/lib/audit";
import type { SettingChange } from "@/lib/brand-settings-fields";
import { normalizeSmPhoneInput, updateOutletSmPhone } from "@/lib/member-chat";
import prisma from "@/lib/prisma";
import type { AuthenticatedStaff } from "@/lib/staff-scope";

/* GM mengelola Brand dan Outlet. Yang sudah punya data hanya bisa dinonaktifkan. */

export const BRAND_USAGE = { branches: true, users: true, members: true, rewards: true } as const;
export const OUTLET_USAGE = {
  users: true,
  members: true,
  transactions: true,
  ledger: true,
  redemptions: true,
  rewardStocks: { where: { stock: { gt: 0 } } },
} as const;

/** Belum punya data apa pun, jadi aman dihapus permanen. */
export const isUnused = (count: Record<string, number>) =>
  Object.values(count).every((n) => n === 0);

function assertGM(actor: AuthenticatedStaff) {
  if (actor.role !== "GM") throw new Error("Akses ditolak: hanya GM yang diizinkan");
}

/** Alamat unik dari nama. Dibuat sekali dan tidak ikut berubah, karena dipakai kunci WhatsApp. */
async function uniqueSlug(name: string, taken: (slug: string) => Promise<unknown>) {
  const base =
    name
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "baru";
  let slug = base;
  for (let n = 2; await taken(slug); n++) slug = `${base}-${n}`;
  return slug;
}

const changed = (
  fields: Array<[key: string, from: string | null, to: string | null]>
): SettingChange[] =>
  fields
    .filter(([, from, to]) => from !== to)
    .map(([key, from, to]) => ({ key, from: from ?? "kosong", to: to ?? "kosong" }));

async function assertBrandName(tx: Prisma.TransactionClient, name: string, id?: string) {
  const same = await tx.brand.findFirst({
    where: { name: { equals: name, mode: "insensitive" }, NOT: { id } },
    select: { id: true },
  });
  if (same) throw new Error(`Brand "${name}" sudah ada`);
}

async function assertOutletName(
  tx: Prisma.TransactionClient,
  brandId: string,
  name: string,
  id?: string
) {
  const same = await tx.branch.findFirst({
    where: { brandId, name: { equals: name, mode: "insensitive" }, NOT: { id } },
    select: { id: true },
  });
  if (same) throw new Error(`Outlet "${name}" sudah ada di Brand ini`);
}

export interface BrandInput {
  name: string;
  primaryColor: string;
}

/** Brand baru selalu nonaktif, dengan aturan poin bawaan. */
export function createBrand(actor: AuthenticatedStaff, input: BrandInput) {
  assertGM(actor);
  return prisma.$transaction(async (tx) => {
    await assertBrandName(tx, input.name);
    const slug = await uniqueSlug(input.name, (s) => tx.brand.findUnique({ where: { slug: s } }));
    const brand = await tx.brand.create({ data: { ...input, slug, isActive: false } });
    await recordAuditLog(
      {
        brandId: brand.id,
        actorId: actor.id,
        action: "BRAND_CREATE",
        targetType: "Brand",
        targetId: brand.id,
        reason: `Tambah Brand "${brand.name}"`,
      },
      tx
    );
    return brand;
  });
}

export function updateBrand(actor: AuthenticatedStaff, id: string, input: BrandInput) {
  assertGM(actor);
  return prisma.$transaction(async (tx) => {
    const brand = await tx.brand.findUnique({ where: { id } });
    if (!brand) throw new Error("Brand tidak ditemukan");
    const changes = changed([
      ["name", brand.name, input.name],
      ["primaryColor", brand.primaryColor.toUpperCase(), input.primaryColor.toUpperCase()],
    ]);
    if (changes.length === 0) return;
    await assertBrandName(tx, input.name, id);
    await tx.brand.update({ where: { id }, data: input });
    await recordAuditLog(
      {
        brandId: id,
        actorId: actor.id,
        action: "BRAND_UPDATE",
        targetType: "Brand",
        targetId: id,
        reason: `Ubah Brand "${brand.name}"`,
        metadata: { changes: changes.map((c) => ({ ...c })) },
      },
      tx
    );
  });
}

/** Brand aktif harus punya outlet aktif, karena member memilih outlet saat mendaftar. */
export function setBrandActive(actor: AuthenticatedStaff, id: string, isActive: boolean) {
  assertGM(actor);
  return prisma.$transaction(async (tx) => {
    const brand = await tx.brand.findUnique({
      where: { id },
      select: { name: true, _count: { select: { branches: { where: { isActive: true } } } } },
    });
    if (!brand) throw new Error("Brand tidak ditemukan");
    if (isActive && brand._count.branches === 0) {
      throw new Error("Aktifkan minimal satu outlet Brand ini dulu");
    }
    const { count } = await tx.brand.updateMany({
      where: { id, isActive: !isActive },
      data: { isActive },
    });
    if (count === 0) return; // sudah dalam status yang diminta
    await recordAuditLog(
      {
        brandId: id,
        actorId: actor.id,
        action: "BRAND_TOGGLE",
        targetType: "Brand",
        targetId: id,
        reason: `${isActive ? "Aktifkan" : "Nonaktifkan"} Brand "${brand.name}"`,
      },
      tx
    );
  });
}

export function deleteUnusedBrand(actor: AuthenticatedStaff, id: string) {
  assertGM(actor);
  return prisma.$transaction(async (tx) => {
    const brand = await tx.brand.findUnique({
      where: { id },
      select: { name: true, isActive: true, _count: { select: BRAND_USAGE } },
    });
    if (!brand) throw new Error("Brand tidak ditemukan");
    if (brand.isActive) throw new Error("Nonaktifkan Brand dulu sebelum dihapus");
    if (!isUnused(brand._count)) {
      throw new Error("Brand masih punya outlet, staf, member, atau reward");
    }
    await tx.setting.deleteMany({ where: { brandId: id } });
    await tx.brand.delete({ where: { id } });
    await recordAuditLog(
      {
        actorId: actor.id,
        action: "BRAND_DELETE",
        targetType: "Brand",
        targetId: id,
        reason: `Hapus Brand "${brand.name}"`,
      },
      tx
    );
  });
}

export interface OutletInput {
  name: string;
  address: string | null;
  smPhone: string;
}

/** Outlet baru selalu nonaktif sampai staf dan stoknya siap. */
export function createOutlet(
  actor: AuthenticatedStaff,
  brandId: string,
  { name, address, smPhone }: OutletInput
) {
  assertGM(actor);
  const phone = normalizeSmPhoneInput(smPhone);
  return prisma.$transaction(async (tx) => {
    const brand = await tx.brand.findUnique({ where: { id: brandId }, select: { name: true } });
    if (!brand) throw new Error("Brand tidak ditemukan");
    await assertOutletName(tx, brandId, name);
    const slug = await uniqueSlug(name, (s) => tx.branch.findUnique({ where: { slug: s } }));
    const outlet = await tx.branch.create({
      data: { brandId, slug, name, address, smPhone: phone, isActive: false },
    });
    await recordAuditLog(
      {
        brandId,
        branchId: outlet.id,
        actorId: actor.id,
        action: "BRANCH_CREATE",
        targetType: "Branch",
        targetId: outlet.id,
        reason: `Tambah outlet "${name}" di ${brand.name}`,
      },
      tx
    );
    return outlet;
  });
}

export async function updateOutlet(
  actor: AuthenticatedStaff,
  id: string,
  { name, address, smPhone }: OutletInput
) {
  assertGM(actor);
  // Nomor yang salah ditolak sebelum nama dan alamat tersimpan
  const phone = normalizeSmPhoneInput(smPhone);
  const previousPhone = await prisma.$transaction(async (tx) => {
    const outlet = await tx.branch.findUnique({ where: { id } });
    if (!outlet) throw new Error("Outlet tidak ditemukan");
    const changes = changed([
      ["name", outlet.name, name],
      ["address", outlet.address, address],
    ]);
    if (changes.length > 0) {
      await assertOutletName(tx, outlet.brandId, name, id);
      await tx.branch.update({ where: { id }, data: { name, address } });
      await recordAuditLog(
        {
          brandId: outlet.brandId,
          branchId: id,
          actorId: actor.id,
          action: "BRANCH_UPDATE",
          targetType: "Branch",
          targetId: id,
          reason: `Ubah outlet "${outlet.name}"`,
          metadata: { changes: changes.map((c) => ({ ...c })) },
        },
        tx
      );
    }
    return outlet.smPhone;
  });
  if (phone !== previousPhone) {
    await updateOutletSmPhone({ branchId: id, smPhone, actorId: actor.id });
  }
}

export function setOutletActive(actor: AuthenticatedStaff, id: string, isActive: boolean) {
  assertGM(actor);
  return prisma.$transaction(async (tx) => {
    const outlet = await tx.branch.findUnique({
      where: { id },
      select: { name: true, brandId: true, brand: { select: { name: true, isActive: true } } },
    });
    if (!outlet) throw new Error("Outlet tidak ditemukan");
    if (!isActive && outlet.brand.isActive) {
      const others = await tx.branch.count({
        where: { brandId: outlet.brandId, isActive: true, NOT: { id } },
      });
      if (others === 0) {
        throw new Error(
          `Ini outlet aktif terakhir ${outlet.brand.name}. Aktifkan outlet lain atau nonaktifkan Brand-nya dulu`
        );
      }
    }
    const { count } = await tx.branch.updateMany({
      where: { id, isActive: !isActive },
      data: { isActive },
    });
    if (count === 0) return; // sudah dalam status yang diminta
    await recordAuditLog(
      {
        brandId: outlet.brandId,
        branchId: id,
        actorId: actor.id,
        action: "BRANCH_TOGGLE",
        targetType: "Branch",
        targetId: id,
        reason: `${isActive ? "Aktifkan" : "Nonaktifkan"} outlet "${outlet.name}"`,
      },
      tx
    );
  });
}

export function deleteUnusedOutlet(actor: AuthenticatedStaff, id: string) {
  assertGM(actor);
  return prisma.$transaction(async (tx) => {
    const outlet = await tx.branch.findUnique({
      where: { id },
      select: { name: true, brandId: true, isActive: true, _count: { select: OUTLET_USAGE } },
    });
    if (!outlet) throw new Error("Outlet tidak ditemukan");
    if (outlet.isActive) throw new Error("Nonaktifkan outlet dulu sebelum dihapus");
    if (!isUnused(outlet._count)) {
      throw new Error("Outlet sudah punya staf, member, transaksi, atau stok");
    }
    await tx.branchRewardStock.deleteMany({ where: { branchId: id } });
    await tx.branch.delete({ where: { id } });
    await recordAuditLog(
      {
        brandId: outlet.brandId,
        actorId: actor.id,
        action: "BRANCH_DELETE",
        targetType: "Branch",
        targetId: id,
        reason: `Hapus outlet "${outlet.name}"`,
      },
      tx
    );
  });
}
