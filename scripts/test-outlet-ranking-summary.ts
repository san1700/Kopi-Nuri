import assert from "node:assert/strict";
import type { OutletMonthlyRanking } from "../src/lib/outlet-ranking";
import {
  computeStackedScoreSegments,
  filterVisibleOutletRankings,
  partitionOutletRankings,
  resolveRepeatDailyTarget,
} from "../src/lib/outlet-ranking-summary";

function makeRanking(
  overrides: Partial<OutletMonthlyRanking> & {
    branchId: string;
    branchName: string;
  }
): OutletMonthlyRanking {
  const repeatScore = overrides.repeatScore ?? 0;
  const newMemberScore = overrides.newMemberScore ?? 0;
  const totalScore = overrides.totalScore ?? repeatScore + newMemberScore;
  const tier =
    overrides.tier ??
    (totalScore >= 150 ? "Gold" : totalScore >= 100 ? "Silver" : "Putih");

  return {
    branchId: overrides.branchId,
    branchName: overrides.branchName,
    brandId: overrides.brandId ?? "brand-1",
    brandName: overrides.brandName ?? "Kopi Nuri Indonesia",
    isActive: overrides.isActive ?? true,
    monthKey: overrides.monthKey ?? "2026-12",
    monthLabel: overrides.monthLabel ?? "Desember 2026",
    from: overrides.from ?? "2026-12-01",
    to: overrides.to ?? "2026-12-20",
    greenDaysCount: overrides.greenDaysCount ?? 0,
    repeatDaysTarget: overrides.repeatDaysTarget ?? 30,
    repeatDailyMemberTarget: overrides.repeatDailyMemberTarget ?? 5,
    repeatScore,
    newMembersCount: overrides.newMembersCount ?? 0,
    newMembersTarget: overrides.newMembersTarget ?? 50,
    newMemberScore,
    totalScore,
    maxTotalScore: overrides.maxTotalScore ?? 150,
    tier,
  };
}

function runTests() {
  console.log("=== UJI HELPER REKAP PERINGKAT OUTLET (TICKET 04) ===");

  // Slice 1: Partition active vs inactive and exclude inactive from tier counts
  const pilotDataset: OutletMonthlyRanking[] = [
    makeRanking({
      branchId: "b-active-putih",
      branchName: "Kopi Nuri Concat",
      isActive: true,
      repeatScore: 25,
      newMemberScore: 30,
      totalScore: 55,
      tier: "Putih",
    }),
    makeRanking({
      branchId: "b-active-silver",
      branchName: "Kopi Nuri Gejayan",
      isActive: true,
      repeatScore: 60,
      newMemberScore: 45,
      totalScore: 105,
      tier: "Silver",
    }),
    makeRanking({
      branchId: "b-active-gold",
      branchName: "Kopi Nuri Jakal",
      isActive: true,
      repeatScore: 75,
      newMemberScore: 75,
      totalScore: 150,
      tier: "Gold",
    }),
    // 3 inactive outlets that should NOT inflate Putih/Silver/Gold counts
    makeRanking({
      branchId: "b-inactive-1",
      branchName: "Bento Kopi Tahap 2 A",
      isActive: false,
      repeatScore: 0,
      newMemberScore: 0,
      totalScore: 0,
      tier: "Putih",
    }),
    makeRanking({
      branchId: "b-inactive-2",
      branchName: "Bento Kopi Tahap 2 B",
      isActive: false,
      repeatScore: 0,
      newMemberScore: 0,
      totalScore: 0,
      tier: "Putih",
    }),
    // Even if an inactive outlet had historical score, activeTierCounts must ignore it
    makeRanking({
      branchId: "b-inactive-3",
      branchName: "Koat Kopi Nonaktif",
      isActive: false,
      repeatScore: 75,
      newMemberScore: 75,
      totalScore: 150,
      tier: "Gold",
    }),
  ];

  const partitioned = partitionOutletRankings(pilotDataset);
  assert.equal(partitioned.activeItems.length, 3);
  assert.equal(partitioned.inactiveItems.length, 3);
  assert.equal(partitioned.inactiveCount, 3);
  assert.deepEqual(partitioned.activeTierCounts, {
    Gold: 1,
    Silver: 1,
    Putih: 1,
  });

  const emptyPartition = partitionOutletRankings([]);
  assert.equal(emptyPartition.activeItems.length, 0);
  assert.equal(emptyPartition.inactiveItems.length, 0);
  assert.equal(emptyPartition.inactiveCount, 0);
  assert.deepEqual(emptyPartition.activeTierCounts, {
    Gold: 0,
    Silver: 0,
    Putih: 0,
  });

  console.log("✔ Slice 1: Partisi aktif vs nonaktif & hitung tier aktif lolos");

  // Slice 2: Stacked dual-segment progress bar percentages & threshold markers
  const segZero = computeStackedScoreSegments({
    repeatScore: 0,
    newMemberScore: 0,
    maxTotalScore: 150,
  });
  assert.deepEqual(segZero, {
    repeatPct: 0,
    newMemberPct: 0,
    totalPct: 0,
    silverMarkerPct: 66.67,
    goldMarkerPct: 100,
  });

  const segMid = computeStackedScoreSegments({
    repeatScore: 60,
    newMemberScore: 40,
    maxTotalScore: 150,
  });
  assert.equal(segMid.repeatPct, 40);
  assert.equal(segMid.newMemberPct, 26.67);
  assert.equal(segMid.totalPct, 66.67);
  assert.equal(segMid.silverMarkerPct, 66.67);
  assert.equal(segMid.goldMarkerPct, 100);

  const segGold = computeStackedScoreSegments({
    repeatScore: 75,
    newMemberScore: 75,
    maxTotalScore: 150,
  });
  assert.equal(segGold.repeatPct, 50);
  assert.equal(segGold.newMemberPct, 50);
  assert.equal(segGold.totalPct, 100);

  // Overflow & invalid number clamping
  const segClamped = computeStackedScoreSegments({
    repeatScore: 120,
    newMemberScore: 80,
    maxTotalScore: 150,
  });
  assert.equal(segClamped.repeatPct, 80);
  assert.equal(segClamped.newMemberPct, 20);
  assert.equal(segClamped.totalPct, 100);
  assert.ok(segClamped.repeatPct + segClamped.newMemberPct <= 100);

  const segUnsafe = computeStackedScoreSegments({
    repeatScore: -10,
    newMemberScore: Number.NaN,
  });
  assert.equal(segUnsafe.repeatPct, 0);
  assert.equal(segUnsafe.newMemberPct, 0);
  assert.equal(segUnsafe.totalPct, 0);
  assert.equal(segUnsafe.silverMarkerPct, 66.67);
  assert.equal(segUnsafe.goldMarkerPct, 100);

  console.log("✔ Slice 2: Segmen stacked bar & penanda ambang Silver/Gold lolos");

  // Slice 3: Dynamic daily repeat target resolution & active-only filtering
  assert.equal(resolveRepeatDailyTarget([]), 5);
  assert.equal(
    resolveRepeatDailyTarget([
      makeRanking({
        branchId: "b-custom-target",
        branchName: "Outlet Target Baru",
        repeatDailyMemberTarget: 8,
      }),
    ]),
    8
  );
  assert.equal(
    resolveRepeatDailyTarget([
      makeRanking({
        branchId: "b-bad-target",
        branchName: "Outlet Target Nol",
        repeatDailyMemberTarget: 0,
      }),
    ]),
    5
  );

  const onlyActiveFiltered = filterVisibleOutletRankings(pilotDataset, true);
  assert.equal(onlyActiveFiltered.length, 3);
  assert.ok(onlyActiveFiltered.every((item) => item.isActive));

  // Selected inactive outlet must still remain visible when onlyActive is true
  const withSelectedInactive = filterVisibleOutletRankings(
    pilotDataset,
    true,
    "b-inactive-2"
  );
  assert.equal(withSelectedInactive.length, 4);
  assert.ok(
    withSelectedInactive.some((item) => item.branchId === "b-inactive-2"),
    "Outlet nonaktif yang sedang dipilih wajib tetap muncul saat onlyActive=true"
  );

  const allVisible = filterVisibleOutletRankings(pilotDataset, false);
  assert.equal(allVisible.length, 6);

  console.log("✔ Slice 3: Target harian dinamis & filter aktif lolos");
  console.log("Semua pengujian helper Rekap Peringkat Outlet LULUS!");
}

runTests();
