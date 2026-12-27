import assert from "node:assert/strict";
import prisma from "../src/lib/prisma";
import { previewBrandSettings, saveBrandSettings } from "../src/lib/brand-settings";
import { setRewardsActive, setStaffActive } from "../src/lib/bulk";
import type { AuthenticatedStaff } from "../src/lib/staff-scope";

const TAG = "ZZGm";

async function cleanup() {
  const brand = { slug: { startsWith: "zzgm-" } };
  const user = { username: { startsWith: "zzgm_" } };
  await prisma.pointLedger.deleteMany({ where: { brand } });
  await prisma.member.deleteMany({ where: { brand } });
  await prisma.reward.deleteMany({ where: { brand } });
  await prisma.setting.deleteMany({ where: { brand } });
  await prisma.auditLog.deleteMany({ where: { OR: [{ actor: user }, { brand }] } });
  await prisma.user.deleteMany({ where: user });
  await prisma.branch.deleteMany({ where: { brand } });
  await prisma.brand.deleteMany({ where: brand });
}

async function main() {
  await cleanup();
  const brand = await prisma.brand.create({ data: { slug: "zzgm-brand", name: `${TAG} Brand` } });
  const branch = await prisma.branch.create({
    data: { slug: "zzgm-outlet", name: `${TAG} Outlet`, brandId: brand.id },
  });
  const makeUser = (name: string, role: "GM" | "SM" | "CASHIER") =>
    prisma.user.create({
      data: {
        name,
        username: `zzgm_${name}`,
        passwordHash: "x",
        role,
        ...(role === "GM" ? {} : { brandId: brand.id, branchId: branch.id }),
      },
    });
  const [gmUser, otherGm, smUser, cashier] = await Promise.all([
    makeUser("gm", "GM"),
    makeUser("gm2", "GM"),
    makeUser("sm", "SM"),
    makeUser("kasir", "CASHIER"),
  ]);
  const gm: AuthenticatedStaff = {
    id: gmUser.id,
    name: gmUser.name,
    role: "GM",
    brandId: null,
    branchId: null,
    brandName: null,
    branchName: null,
  };
  const sm: AuthenticatedStaff = {
    ...gm,
    id: smUser.id,
    role: "SM",
    brandId: brand.id,
    branchId: branch.id,
  };

  // Aturan poin: jumlah member yang pindah level dihitung sebelum disimpan
  const rules = { level_silver_min: 0, level_gold_min: 500, level_platinum_min: 1000 };
  await saveBrandSettings({ actorId: gm.id, brandId: brand.id, title: "Atur", values: rules });
  for (const [i, points] of [0, 300, 600, 1200].entries()) {
    const member = await prisma.member.create({
      data: {
        brandId: brand.id,
        branchId: branch.id,
        code: `MBR-ZG${i}`,
        name: `${TAG} ${i}`,
        phone: `62899000033${i}`,
      },
    });
    if (points === 0) continue;
    await prisma.pointLedger.create({
      data: {
        brandId: brand.id,
        branchId: branch.id,
        memberId: member.id,
        type: "EARN",
        points,
      },
    });
  }
  const lower = await previewBrandSettings(brand.id, { ...rules, level_gold_min: 200 });
  assert.deepEqual(lower.changes, [{ key: "level_gold_min", from: "500", to: "200" }]);
  assert.deepEqual([lower.up, lower.down], [1, 0]);
  const higher = await previewBrandSettings(brand.id, {
    ...rules,
    level_gold_min: 700,
    level_platinum_min: 5000,
  });
  assert.deepEqual([higher.up, higher.down], [0, 2]);
  assert.deepEqual((await previewBrandSettings(brand.id, rules)).changes, []);

  // Menyimpan: hanya yang berubah, nilai lama dan baru masuk log audit
  const save = (actorId: string, values: Record<string, number>) =>
    saveBrandSettings({ actorId, brandId: brand.id, title: "Ubah aturan poin", values });
  const updates = () =>
    prisma.auditLog.findMany({
      where: { brandId: brand.id, action: "SETTING_UPDATE" },
      orderBy: { createdAt: "desc" },
    });
  const before = (await updates()).length;
  await save(gm.id, { ...rules, level_gold_min: 200 });
  const [log] = await updates();
  assert.match(log.reason ?? "", /Gold mulai \(poin\) 500 → 200/);
  assert.deepEqual(log.metadata, {
    changes: [{ key: "level_gold_min", from: "500", to: "200" }],
  });
  await save(gm.id, { ...rules, level_gold_min: 200 });
  assert.equal((await updates()).length, before + 1, "tanpa perubahan tidak dicatat");
  await assert.rejects(() => save(sm.id, rules), /Akses ditolak/);

  // Akun staf: GM boleh SM dan kasir, tidak boleh sesama GM
  const staff = await setStaffActive(gm, [smUser.id, cashier.id, otherGm.id], false);
  assert.equal(staff.done, 2);
  assert.deepEqual(staff.failed.map((f) => f.id), [otherGm.id]);
  const smNow = await prisma.user.findUniqueOrThrow({ where: { id: smUser.id } });
  assert.deepEqual([smNow.isActive, smNow.sessionVersion], [false, smUser.sessionVersion + 1]);
  await assert.rejects(() => setStaffActive(sm, [cashier.id], true), /Akses ditolak/);

  // Reward: aktif/nonaktif massal, status yang sama tidak dicatat dua kali
  const reward = await prisma.reward.create({
    data: { brandId: brand.id, name: `${TAG} Kopi`, pointsCost: 100, category: "DRINK" },
  });
  const off = await setRewardsActive(gm, [reward.id, "tidak-ada"], false);
  assert.deepEqual([off.done, off.failed.map((f) => f.id)], [1, ["tidak-ada"]]);
  await setRewardsActive(gm, [reward.id], false);
  assert.equal(await prisma.auditLog.count({ where: { targetId: reward.id } }), 1);
  await assert.rejects(() => setRewardsActive(sm, [reward.id], true), /Akses ditolak/);

  console.log("OK: aturan poin, akun staf, dan reward untuk GM");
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
