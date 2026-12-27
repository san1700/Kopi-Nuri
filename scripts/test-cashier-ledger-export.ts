import assert from "node:assert/strict";
import prisma from "../src/lib/prisma";
import { queryLedgerList } from "../src/lib/gm-drilldown";
import { prepareLedgerExport } from "../src/lib/ledger-export";
import {
  maskPhone,
  queryCashierRules,
  queryRecentServed,
  queryWaitingVouchers,
  searchMembersByName,
} from "../src/lib/cashier";
import type { AuthenticatedStaff } from "../src/lib/staff-scope";

const TAG = "ZZEkspor";
const USERNAME = "test_ledger_export";

async function cleanup() {
  const members = await prisma.member.findMany({
    where: { name: { startsWith: TAG } },
    select: { id: true },
  });
  const memberId = { in: members.map((m) => m.id) };
  await prisma.pointLedger.deleteMany({ where: { memberId } });
  await prisma.redemption.deleteMany({ where: { memberId } });
  await prisma.member.deleteMany({ where: { id: memberId } });
  await prisma.reward.deleteMany({ where: { name: { startsWith: TAG } } });
  await prisma.auditLog.deleteMany({ where: { actor: { username: USERNAME } } });
  await prisma.user.deleteMany({ where: { username: USERNAME } });
}

async function read(chunks: AsyncGenerator<string>) {
  let text = "";
  for await (const chunk of chunks) text += chunk;
  return text.trimEnd().split("\r\n");
}

async function main() {
  await cleanup();
  const own = await prisma.branch.findFirstOrThrow({ orderBy: { createdAt: "asc" } });
  const other = await prisma.branch.findFirstOrThrow({
    where: { brandId: own.brandId, id: { not: own.id } },
  });
  const user = await prisma.user.create({
    data: {
      name: "Uji Ekspor",
      username: USERNAME,
      passwordHash: "x",
      role: "CASHIER",
      brandId: own.brandId,
      branchId: own.id,
    },
  });
  const cashier: AuthenticatedStaff = {
    id: user.id,
    name: user.name,
    role: "CASHIER",
    brandId: own.brandId,
    branchId: own.id,
    brandName: null,
    branchName: null,
  };

  const makeMember = (suffix: string, branchId: string, n: number) =>
    prisma.member.create({
      data: {
        brandId: own.brandId,
        branchId,
        code: `MBR-ZZ${n}`,
        name: `${TAG} ${suffix}`,
        phone: `62899000011${n}`,
      },
    });
  const a = await makeMember("Sendiri", own.id, 1);
  const b = await makeMember("Lain", other.id, 2);

  // 125 baris dengan waktu SAMA: menguji urutan stabil antar halaman dan antar batch
  const createdAt = new Date("2026-01-15T05:00:00Z");
  await prisma.pointLedger.createMany({
    data: [
      ...Array.from({ length: 125 }, (_, i) => ({
        brandId: own.brandId,
        branchId: own.id,
        memberId: a.id,
        points: i + 1,
        type: i < 5 ? ("ADJUST" as const) : ("EARN" as const),
        note: i === 0 ? '=1+1,"x"' : null,
        createdAt,
      })),
      {
        brandId: own.brandId,
        branchId: other.id,
        memberId: b.id,
        points: 9999,
        type: "EARN" as const,
        createdAt,
      },
    ],
  });

  // Tabel: 100 per halaman, tidak ada baris dobel atau hilang
  const p1 = await queryLedgerList(cashier, { search: TAG, limit: 100, page: 1 });
  const p2 = await queryLedgerList(cashier, { search: TAG, limit: 100, page: 2 });
  assert.equal(p1.items.length, 100);
  assert.equal(p1.totalCount, 125, "outlet lain tidak ikut");
  assert.equal(new Set([...p1.items, ...p2.items].map((r) => r.id)).size, 125);
  const capped = await queryLedgerList(cashier, { search: TAG, limit: 5000 });
  assert.equal(capped.items.length, 100, "limit dibatasi 100");

  // Ekspor: semua baris sesuai filter, bukan hanya halaman yang tampil
  const all = await prepareLedgerExport(cashier, { search: TAG }, 50);
  const lines = await read(all.chunks);
  assert.equal(all.count, 125);
  assert.equal(lines.length, 126);
  assert.equal(new Set(lines).size, 126);
  assert.ok(!lines[0].includes("No HP") && !lines.join().includes(a.phone), "Kasir tanpa no. HP");
  assert.ok(!lines.join().includes("9999"));
  assert.ok(lines.some((l) => l.includes(`"'=1+1,""x"""`)), "formula dinetralkan");

  const filtered = await prepareLedgerExport(cashier, {
    search: TAG,
    types: ["ADJUST"],
    startDate: "2026-01-15",
    endDate: "2026-01-15",
  });
  assert.equal((await read(filtered.chunks)).length, 6);
  const bothTypes = await queryLedgerList(cashier, { search: TAG, types: ["ADJUST", "EARN"] });
  assert.equal(bothTypes.totalCount, p1.totalCount, "dua jenis sekaligus = gabungan keduanya");
  const onlyAdjust = await queryLedgerList(cashier, { search: TAG, types: ["ADJUST"] });
  assert.ok(onlyAdjust.totalCount > 0 && onlyAdjust.totalCount < p1.totalCount);
  const noTypes = await queryLedgerList(cashier, { search: TAG, types: [] });
  assert.equal(noTypes.totalCount, p1.totalCount, "tanpa jenis = semua");

  const empty = await prepareLedgerExport(cashier, { search: TAG, startDate: "2026-01-16" });
  assert.equal((await read(empty.chunks)).length, 1);

  const sm = await prepareLedgerExport({ ...cashier, role: "SM" }, { search: TAG });
  assert.ok((await read(sm.chunks)).join().includes(a.phone), "SM mendapat no. HP");
  await assert.rejects(
    () => prepareLedgerExport(cashier, { branchId: other.id }),
    /Akses ditolak/
  );
  assert.equal(
    await prisma.auditLog.count({ where: { actorId: user.id, action: "LEDGER_EXPORT" } }),
    4
  );

  // Cari nama: Brand sendiri, minimal 3 huruf, HP disamarkan, wildcard tidak berlaku
  const hits = await searchMembersByName(cashier, "zzeks");
  assert.equal(hits.length, 2);
  assert.ok(!JSON.stringify(hits).includes("899000"));
  assert.equal((await searchMembersByName(cashier, "zz")).length, 0);
  assert.equal((await searchMembersByName(cashier, "%%%")).length, 0);
  const foreign = await prisma.brand.findFirst({ where: { id: { not: own.brandId } } });
  if (foreign) {
    assert.equal(
      (await searchMembersByName({ ...cashier, brandId: foreign.id }, TAG)).length,
      0
    );
  }
  assert.match(maskPhone("628123456789"), /^\+62 812-•+-?•*789$/);

  // Voucher menunggu dan baru dilayani: outlet sendiri saja
  const reward = await prisma.reward.create({
    data: { brandId: own.brandId, name: `${TAG} Kopi`, pointsCost: 100, category: "DRINK" },
  });
  const redemption = (memberId: string, branchId: string, code: string, used: boolean) =>
    prisma.redemption.create({
      data: {
        brandId: own.brandId,
        branchId,
        memberId,
        rewardId: reward.id,
        pointsSpent: 100,
        voucherCode: code,
        ...(used ? { status: "USED" as const, usedAt: new Date() } : {}),
      },
    });
  await redemption(a.id, own.id, "VCR-ZZ0001", false);
  await redemption(b.id, other.id, "VCR-ZZ0002", false);
  await redemption(a.id, own.id, "VCR-ZZ0003", true);
  const waiting = (await queryWaitingVouchers(cashier, 1000)).items.map((v) => v.voucherCode);
  assert.ok(waiting.includes("VCR-ZZ0001"));
  assert.ok(!waiting.includes("VCR-ZZ0002") && !waiting.includes("VCR-ZZ0003"));
  const recent = await queryRecentServed(cashier);
  assert.ok(recent.length <= 5 && recent[0].memberName === a.name && recent[0].points === -100);

  assert.ok((await queryCashierRules(cashier)).earnUnit > 0);
  console.log("OK: riwayat, ekspor, cari nama, dan daftar Kasir");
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
