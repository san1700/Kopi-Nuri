import assert from "node:assert/strict";
import prisma from "../src/lib/prisma";
import {
  createBrand,
  createOutlet,
  deleteUnusedBrand,
  deleteUnusedOutlet,
  setBrandActive,
  setOutletActive,
  updateBrand,
  updateOutlet,
} from "../src/lib/brand-outlet";
import type { AuthenticatedStaff } from "../src/lib/staff-scope";

async function cleanup() {
  const brand = { slug: { startsWith: "zzbo-" } };
  const user = { username: { startsWith: "zzbo_" } };
  await prisma.auditLog.deleteMany({ where: { OR: [{ actor: user }, { brand }] } });
  await prisma.user.deleteMany({ where: user });
  await prisma.branch.deleteMany({ where: { brand } });
  await prisma.brand.deleteMany({ where: brand });
}

async function main() {
  await cleanup();
  const user = await prisma.user.create({
    data: { name: "ZZBO GM", username: "zzbo_gm", passwordHash: "x", role: "GM" },
  });
  const gm: AuthenticatedStaff = {
    id: user.id,
    name: user.name,
    role: "GM",
    brandId: null,
    branchId: null,
    brandName: null,
    branchName: null,
  };
  const color = { primaryColor: "#112233" };

  // Hanya GM
  for (const role of ["SM", "CASHIER"] as const) {
    assert.throws(() => createBrand({ ...gm, role }, { name: "ZZBO X", ...color }), /hanya GM/);
    assert.throws(() => setOutletActive({ ...gm, role }, "x", true), /hanya GM/);
  }

  // Brand baru nonaktif, nama kembar ditolak, slug tidak ikut berubah
  const brand = await createBrand(gm, { name: "ZZBO Kopi & Teh", ...color });
  assert.equal(brand.slug, "zzbo-kopi-teh");
  assert.equal(brand.isActive, false);
  await assert.rejects(createBrand(gm, { name: "zzbo kopi & teh", ...color }), /sudah ada/);
  await updateBrand(gm, brand.id, { name: "ZZBO Kopi Baru", ...color });
  const renamed = await prisma.brand.findUniqueOrThrow({ where: { id: brand.id } });
  assert.deepEqual([renamed.name, renamed.slug], ["ZZBO Kopi Baru", "zzbo-kopi-teh"]);

  // Outlet baru: slug yang sudah terpakai diberi nomor
  const input = { address: null, smPhone: "" };
  const a = await createOutlet(gm, brand.id, { name: "ZZBO Satu", ...input });
  const b = await createOutlet(gm, brand.id, { name: "ZZBO-Satu", ...input });
  assert.deepEqual([a.slug, b.slug, a.isActive], ["zzbo-satu", "zzbo-satu-2", false]);
  await assert.rejects(createOutlet(gm, brand.id, { name: "zzbo satu", ...input }), /sudah ada/);

  // Nomor salah membatalkan seluruh perubahan
  await assert.rejects(updateOutlet(gm, a.id, { name: "ZZBO Lain", address: "Jl", smPhone: "12" }));
  assert.equal((await prisma.branch.findUniqueOrThrow({ where: { id: a.id } })).name, "ZZBO Satu");
  await updateOutlet(gm, a.id, { name: "ZZBO Satu", address: "Jl. Uji 1", smPhone: "081234567890" });
  const saved = await prisma.branch.findUniqueOrThrow({ where: { id: a.id } });
  assert.deepEqual([saved.address, saved.smPhone], ["Jl. Uji 1", "6281234567890"]);

  // Brand aktif selalu punya outlet aktif
  await assert.rejects(setBrandActive(gm, brand.id, true), /minimal satu outlet/);
  await setOutletActive(gm, a.id, true);
  await setBrandActive(gm, brand.id, true);
  await assert.rejects(setOutletActive(gm, a.id, false), /outlet aktif terakhir/);
  await setOutletActive(gm, b.id, true);
  await setOutletActive(gm, a.id, false);

  // Hapus: hanya yang nonaktif dan belum terpakai
  await assert.rejects(deleteUnusedOutlet(gm, b.id), /Nonaktifkan outlet dulu/);
  const staff = await prisma.user.create({
    data: {
      name: "ZZBO Kasir",
      username: "zzbo_kasir",
      passwordHash: "x",
      role: "CASHIER",
      brandId: brand.id,
      branchId: a.id,
    },
  });
  await assert.rejects(deleteUnusedOutlet(gm, a.id), /sudah punya staf/);
  await prisma.user.delete({ where: { id: staff.id } });
  await deleteUnusedOutlet(gm, a.id);
  await setBrandActive(gm, brand.id, false);
  await assert.rejects(deleteUnusedBrand(gm, brand.id), /masih punya outlet/);
  await setOutletActive(gm, b.id, false);
  await deleteUnusedOutlet(gm, b.id);
  await deleteUnusedBrand(gm, brand.id);
  assert.equal(await prisma.brand.count({ where: { id: brand.id } }), 0);

  // Riwayat audit tetap ada setelah datanya dihapus
  const actions = await prisma.auditLog.groupBy({ by: ["action"], where: { actorId: gm.id } });
  assert.deepEqual(actions.map((x) => x.action).sort(), [
    "BRANCH_CREATE",
    "BRANCH_DELETE",
    "BRANCH_SM_PHONE_UPDATE",
    "BRANCH_TOGGLE",
    "BRANCH_UPDATE",
    "BRAND_CREATE",
    "BRAND_DELETE",
    "BRAND_TOGGLE",
    "BRAND_UPDATE",
  ]);
  console.log("Kelola Brand dan Outlet: lolos");
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await cleanup();
    await prisma.$disconnect();
  });
