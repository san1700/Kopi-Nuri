import assert from "node:assert/strict";
import prisma from "../src/lib/prisma";
import { setCashiersActive, setMembersActive, setMerchStocks } from "../src/lib/bulk";
import { queryLedgerList, queryMembersList } from "../src/lib/gm-drilldown";
import {
  prepareRedemptionExport,
  prepareTransactionExport,
  queryRedemptionList,
  queryReportSummary,
  queryTransactionList,
} from "../src/lib/laporan";
import type { AuthenticatedStaff } from "../src/lib/staff-scope";

const TAG = "ZZAdmin";
const DAY = { startDate: "2026-01-15", endDate: "2026-01-15" };
const createdAt = new Date("2026-01-15T05:00:00Z");

async function cleanup() {
  const member = { name: { startsWith: TAG } };
  const user = { username: { startsWith: "zzadmin_" } };
  await prisma.pointLedger.deleteMany({ where: { member } });
  await prisma.redemptionItem.deleteMany({ where: { redemption: { member } } });
  await prisma.redemption.deleteMany({ where: { member } });
  await prisma.transaction.deleteMany({ where: { member } });
  await prisma.member.deleteMany({ where: member });
  await prisma.branchRewardStock.deleteMany({ where: { reward: { name: { startsWith: TAG } } } });
  await prisma.reward.deleteMany({ where: { name: { startsWith: TAG } } });
  await prisma.auditLog.deleteMany({ where: { actor: user } });
  await prisma.user.deleteMany({ where: user });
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
  const brandId = own.brandId;
  const makeUser = (name: string, role: "SM" | "CASHIER", branchId: string) =>
    prisma.user.create({
      data: { name, username: `zzadmin_${name}`, passwordHash: "x", role, brandId, branchId },
    });
  const [smUser, c1, c2, foreignCashier] = await Promise.all([
    makeUser("sm", "SM", own.id),
    makeUser("c1", "CASHIER", own.id),
    makeUser("c2", "CASHIER", own.id),
    makeUser("lain", "CASHIER", other.id),
  ]);
  const sm: AuthenticatedStaff = {
    id: smUser.id,
    name: smUser.name,
    role: "SM",
    brandId,
    branchId: own.id,
    brandName: null,
    branchName: null,
  };
  const cashier: AuthenticatedStaff = { ...sm, id: c1.id, role: "CASHIER" };
  const makeMember = (n: number, branchId: string, lastVisitAt: Date | null) =>
    prisma.member.create({
      data: {
        brandId,
        branchId,
        code: `MBR-ZA${n}`,
        name: `${TAG} ${n}`,
        phone: `62899000022${n}`,
        lastVisitAt,
      },
    });
  const a = await makeMember(1, own.id, new Date());
  const b = await makeMember(2, own.id, new Date("2026-01-01T05:00:00Z"));
  const c = await makeMember(3, own.id, null);
  const foreign = await makeMember(4, other.id, null);

  // 250 transaksi aktif + 1 void + 1 outlet lain
  await prisma.transaction.createMany({
    data: [
      ...Array.from({ length: 250 }, (_, i) => ({
        brandId,
        branchId: own.id,
        memberId: a.id,
        cashierId: i % 2 ? c1.id : c2.id,
        shift: i < 100 ? ("PAGI" as const) : ("MALAM" as const),
        amount: 1000 + i,
        pointsEarned: 1,
        createdAt,
      })),
      {
        brandId,
        branchId: own.id,
        memberId: a.id,
        cashierId: c1.id,
        shift: "PAGI",
        amount: 9_000_000,
        pointsEarned: 900,
        isVoided: true,
        createdAt,
      },
      {
        brandId,
        branchId: other.id,
        memberId: a.id,
        cashierId: foreignCashier.id,
        shift: "PAGI",
        amount: 7_777_777,
        pointsEarned: 1,
        createdAt,
      },
    ],
  });

  const base = { ...DAY, search: TAG };
  const pages = await Promise.all(
    [1, 2, 3].map((page) => queryTransactionList(sm, { ...base, page, limit: 100 }))
  );
  assert.equal(pages[0].totalCount, 251, "outlet lain tidak ikut, void ikut");
  assert.equal(new Set(pages.flatMap((p) => p.items).map((t) => t.id)).size, 251);
  const active = await queryTransactionList(sm, {
    ...base,
    txStatus: ["ACTIVE"],
    shifts: ["PAGI"],
    cashierIds: [c1.id],
    sort: "amount",
    dir: "desc",
  });
  assert.equal(active.totalCount, 50);
  assert.equal(active.items[0].amount, 1099);

  const tx = await prepareTransactionExport(sm, base, 50);
  const txLines = await read(tx.chunks);
  assert.equal(tx.count, 251);
  assert.equal(txLines.length, 1 + 251 + 1 + 5, "semua baris + ringkasan per shift");
  assert.ok(!txLines.join().includes("7777777"));
  assert.ok(txLines.includes("PAGI,100,104950,100"), "void tidak masuk ringkasan");
  const foreignTx = await prisma.transaction.findFirstOrThrow({ where: { branchId: other.id, memberId: a.id } });
  const picked = await prepareTransactionExport(sm, {
    ...base,
    ids: [pages[0].items[0].id, foreignTx.id],
  });
  assert.equal(picked.count, 1, "id outlet lain tidak bisa diekspor");
  await assert.rejects(() => prepareTransactionExport(cashier, base), /Akses ditolak/);
  await assert.rejects(() => queryTransactionList(cashier, base), /Akses ditolak/);
  await assert.rejects(
    () => queryTransactionList(sm, { ...base, branchId: other.id }),
    /Akses ditolak/
  );

  // Lebih dari 200 penukaran: rekap harus menghitung semuanya
  const makeReward = (name: string, extra: object) =>
    prisma.reward.create({ data: { brandId, name: `${TAG} ${name}`, pointsCost: 100, ...extra } });
  const drink = await makeReward("Kopi", { category: "DRINK" });
  const bundle = await makeReward("Paket", { kind: "BUNDLE" });
  const topi = await makeReward("Topi", { kind: "MERCH", merchType: "TOPI", stock: 7 });
  const before = await queryReportSummary(sm, DAY);
  await prisma.redemption.createMany({
    data: Array.from({ length: 230 }, (_, i) => ({
      brandId,
      branchId: own.id,
      memberId: a.id,
      rewardId: drink.id,
      pointsSpent: 100,
      voucherCode: `VCR-ZA${i}`,
      status: i < 210 ? ("USED" as const) : i < 220 ? ("CANCELLED" as const) : ("UNUSED" as const),
      shift: i < 220 ? ("SIANG" as const) : null,
      createdAt,
    })),
  });
  await prisma.redemption.create({
    data: {
      brandId,
      branchId: own.id,
      memberId: a.id,
      rewardId: bundle.id,
      pointsSpent: 500,
      voucherCode: "VCR-ZAP",
      status: "USED",
      shift: "PAGI",
      createdAt,
      items: { create: { rewardId: drink.id, slot: "DRINK" } },
    },
  });
  const after = await queryReportSummary(sm, DAY);
  const usage = after.rewardUsage.find((r) => r.rewardId === drink.id)!;
  assert.deepEqual(
    [usage.singleCount, usage.bundleCount, usage.totalCount, usage.byShift.SIANG, usage.byShift.PAGI],
    [220, 1, 221, 210, 1]
  );
  const delta = after.redemptions.map((r, i) => r.count - before.redemptions[i].count);
  assert.deepEqual(delta, [1, 210, 0, 10], "pagi, siang, malam, belum dipakai");
  const cancelled = await queryRedemptionList(sm, { ...base, voucherStatus: ["CANCELLED"] });
  assert.equal(cancelled.totalCount, 10);
  const rd = await prepareRedemptionExport(sm, base, 100);
  assert.equal((await read(rd.chunks)).length, 1 + 231);

  // Riwayat poin: filter shift
  const pagiTx = await prisma.transaction.findFirstOrThrow({
    where: { memberId: a.id, branchId: own.id, shift: "PAGI", isVoided: false },
  });
  await prisma.pointLedger.createMany({
    data: [
      { brandId, branchId: own.id, memberId: a.id, points: 1, type: "EARN", transactionId: pagiTx.id },
      { brandId, branchId: own.id, memberId: a.id, points: 100_000, type: "BONUS" },
    ],
  });
  const shifted = await queryLedgerList(sm, { search: TAG, shifts: ["PAGI"] });
  assert.equal(shifted.totalCount, 1);
  assert.equal((await queryLedgerList(sm, { search: TAG, shifts: ["SIANG"] })).totalCount, 0);

  // Filter member: level dihitung, kunjungan, status
  const names = async (f: object) =>
    (await queryMembersList(sm, { search: TAG, limit: 50, ...f })).members.map((m) => m.id).sort();
  assert.deepEqual(await names({ levels: ["Platinum"] }), [a.id]);
  assert.deepEqual(await names({ levels: ["Silver"] }), [b.id, c.id].sort());
  assert.deepEqual(await names({ levels: ["Silver", "Platinum"] }), [a.id, b.id, c.id].sort());
  assert.deepEqual(await names({ visits: ["IDLE"] }), [b.id]);
  assert.deepEqual(await names({ visits: ["RECENT", "NEVER"] }), [a.id, c.id].sort());

  // Aksi massal: outlet lain gagal dengan alasan, sisanya tetap jalan
  const off = await setMembersActive(sm, [b.id, b.id, foreign.id, c.id, "tidak-ada"], false);
  assert.equal(off.done, 2);
  assert.deepEqual(off.failed.map((f) => f.id), [foreign.id, "tidak-ada"]);
  assert.deepEqual(await names({ isActive: false }), [b.id, c.id].sort());
  const again = await setMembersActive(sm, [b.id], false);
  assert.equal(again.done, 1);
  const bNow = await prisma.member.findUniqueOrThrow({ where: { id: b.id } });
  assert.equal(bNow.tokenVersion, b.tokenVersion + 1, "status yang sama tidak diproses ulang");
  assert.equal(
    (await prisma.member.findUniqueOrThrow({ where: { id: foreign.id } })).isActive,
    true
  );
  const audits = (action: string) =>
    prisma.auditLog.count({ where: { actorId: sm.id, action } });
  assert.equal(await audits("MEMBER_TOGGLE"), 2);

  const staff = await setCashiersActive(sm, [c1.id, foreignCashier.id, sm.id], false);
  assert.equal(staff.done, 1);
  assert.equal(staff.failed.length, 2);
  const c1Now = await prisma.user.findUniqueOrThrow({ where: { id: c1.id } });
  assert.deepEqual([c1Now.isActive, c1Now.sessionVersion], [false, c1.sessionVersion + 1]);
  await assert.rejects(() => setMembersActive(cashier, [b.id], true), /Akses ditolak/);
  await assert.rejects(() => setCashiersActive({ ...sm, role: "GM" }, [c1.id], true), /Akses ditolak/);

  // Stok: angka basi ditolak, tidak menimpa
  const saved = await setMerchStocks(sm, [
    { rewardId: topi.id, stock: 12, expectedStock: 7 },
    { rewardId: drink.id, stock: 3, expectedStock: 0 },
  ]);
  assert.equal(saved.done, 1);
  assert.equal(saved.failed[0].id, drink.id);
  const stale = await setMerchStocks(sm, [{ rewardId: topi.id, stock: 20, expectedStock: 7 }]);
  assert.match(stale.failed[0].error, /sudah berubah menjadi 12/);
  const stock = await prisma.branchRewardStock.findFirstOrThrow({
    where: { branchId: own.id, rewardId: topi.id },
  });
  assert.equal(stock.stock, 12);

  assert.equal(await audits("TRANSACTION_EXPORT"), 2);
  assert.equal(await audits("REDEMPTION_EXPORT"), 1);
  console.log("OK: laporan, ekspor, filter member, dan aksi massal SM");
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
