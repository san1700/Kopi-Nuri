import assert from "node:assert/strict";
import {
  resolveComparisonDisplayMode,
  computeAvgBasket,
  sortComparisonItems,
  computeSharePct,
  getComparisonMetricValue,
  computeComparisonTotal,
  filterVisibleOutletComparisons,
  sliceOutletsByRankScope,
  computeBarRelativePct,
  formatCompactComparisonCenterValue,
  MOCK_BRAND_COMPARISONS,
  MOCK_OUTLET_COMPARISONS,
  type ComparisonMetric,
} from "../src/lib/dashboard-comparisons-helpers";

function runTests() {
  console.log("=== UJI HELPER PERBANDINGAN BRAND & OUTLET ===");

  // 1. resolveComparisonDisplayMode
  assert.equal(resolveComparisonDisplayMode(0), "empty");
  assert.equal(resolveComparisonDisplayMode(-3), "empty");
  assert.equal(resolveComparisonDisplayMode(Number.NaN), "empty");
  assert.equal(resolveComparisonDisplayMode(Number.POSITIVE_INFINITY), "empty");
  assert.equal(resolveComparisonDisplayMode(1), "spotlight");
  assert.equal(resolveComparisonDisplayMode(2), "comparative");
  assert.equal(resolveComparisonDisplayMode(16), "comparative");
  console.log("✔ resolveComparisonDisplayMode lolos");

  // 2. computeAvgBasket (aman terhadap nol & pembulatan integer Rupiah)
  assert.equal(computeAvgBasket(0, 0), 0);
  assert.equal(computeAvgBasket(150000, 0), 0);
  assert.equal(computeAvgBasket(150000, -2), 0);
  assert.equal(computeAvgBasket(Number.NaN, 3), 0);
  assert.equal(computeAvgBasket(150000, Number.NaN), 0);
  assert.equal(computeAvgBasket(-5000, 2), 0);
  assert.equal(computeAvgBasket(100000, 4), 25000);
  assert.equal(computeAvgBasket(100000, 3), 33333);
  assert.equal(computeAvgBasket(50000, 3), 16667);
  console.log("✔ computeAvgBasket lolos");

  // 3. sortComparisonItems (omzet | txCount | memberCount + non-mutating + tie-break)
  const sampleOutlets = [
    {
      branchId: "b-seturan",
      branchName: "Kopi Nuri Seturan",
      brandId: "br-1",
      brandName: "Kopi Nuri Indonesia",
      isActive: true,
      memberCount: 90,
      txCount: 40,
      omzet: 1_200_000,
      pointsEarned: 600,
    },
    {
      branchId: "b-concat",
      branchName: "Kopi Nuri Concat",
      brandId: "br-1",
      brandName: "Kopi Nuri Indonesia",
      isActive: true,
      memberCount: 60,
      txCount: 80,
      omzet: 2_000_000,
      pointsEarned: 1000,
    },
    {
      branchId: "b-jakal",
      branchName: "Kopi Nuri Jakal",
      brandId: "br-1",
      brandName: "Kopi Nuri Indonesia",
      isActive: true,
      memberCount: 150,
      txCount: 30,
      omzet: 1_200_000,
      pointsEarned: 600,
    },
  ];
  const snapshotOrder = sampleOutlets.map((o) => o.branchId);

  const byOmzet = sortComparisonItems(sampleOutlets, "omzet");
  assert.deepEqual(
    sampleOutlets.map((o) => o.branchId),
    snapshotOrder,
    "sortComparisonItems tidak boleh memutasi array input"
  );
  // Concat (2jt) #1; Seturan vs Jakal sama-sama 1.2jt -> Seturan txCount 40 > Jakal txCount 30
  assert.deepEqual(
    byOmzet.map((o) => o.branchId),
    ["b-concat", "b-seturan", "b-jakal"]
  );

  const byTx = sortComparisonItems(sampleOutlets, "txCount");
  assert.deepEqual(
    byTx.map((o) => o.branchId),
    ["b-concat", "b-seturan", "b-jakal"]
  );

  const byMember = sortComparisonItems(sampleOutlets, "memberCount");
  assert.deepEqual(
    byMember.map((o) => o.branchId),
    ["b-jakal", "b-seturan", "b-concat"]
  );

  // Brand tie-break alphabetical fallback when all numbers match
  const tiedBrands = [
    { brandId: "2", brandName: "Koat Kopi", omzet: 0, txCount: 0, memberCount: 0 },
    { brandId: "1", brandName: "Bento Kopi", omzet: 0, txCount: 0, memberCount: 0 },
  ];
  const sortedBrands = sortComparisonItems(tiedBrands, "omzet");
  assert.deepEqual(
    sortedBrands.map((b) => b.brandName),
    ["Bento Kopi", "Koat Kopi"]
  );
  console.log("✔ sortComparisonItems lolos");

  // 4. computeSharePct & metric total helpers
  assert.equal(computeSharePct(0, 0), 0);
  assert.equal(computeSharePct(50, 0), 0);
  assert.equal(computeSharePct(-10, 100), 0);
  assert.equal(computeSharePct(Number.NaN, 100), 0);
  assert.equal(computeSharePct(100, 100), 100);
  assert.equal(computeSharePct(50, 200), 25);
  assert.equal(computeSharePct(150, 100), 100);

  const shareA = computeSharePct(1, 3);
  const shareB = computeSharePct(2, 3);
  assert.equal(shareA, 33.3);
  assert.equal(shareB, 66.7);
  assert.equal(Number((shareA + shareB).toFixed(1)), 100);

  const metrics: ComparisonMetric[] = ["omzet", "txCount", "memberCount"];
  assert.deepEqual(
    metrics.map((m) => computeComparisonTotal(sampleOutlets, m)),
    [4_400_000, 150, 300]
  );
  assert.equal(getComparisonMetricValue(sampleOutlets[0], "omzet"), 1_200_000);
  assert.equal(getComparisonMetricValue(sampleOutlets[0], "txCount"), 40);
  assert.equal(getComparisonMetricValue(sampleOutlets[0], "memberCount"), 90);
  console.log("✔ computeSharePct & metric helpers lolos");

  // 5. filterVisibleOutletComparisons (menyertakan outlet nonaktif yang sedang dipilih)
  const mixedOutlets = [
    { branchId: "o-active", isActive: true, name: "Aktif" },
    { branchId: "o-inactive-1", isActive: false, name: "Nonaktif 1" },
    { branchId: "o-inactive-2", isActive: false, name: "Nonaktif 2" },
  ];
  assert.deepEqual(
    filterVisibleOutletComparisons(mixedOutlets, true).map((o) => o.branchId),
    ["o-active"]
  );
  assert.deepEqual(
    filterVisibleOutletComparisons(mixedOutlets, true, "o-inactive-2").map(
      (o) => o.branchId
    ),
    ["o-active", "o-inactive-2"]
  );
  assert.deepEqual(
    filterVisibleOutletComparisons(mixedOutlets, false).map((o) => o.branchId),
    ["o-active", "o-inactive-1", "o-inactive-2"]
  );
  console.log("✔ filterVisibleOutletComparisons lolos");

  // 6. sliceOutletsByRankScope, computeBarRelativePct, formatCompactComparisonCenterValue
  const sixteen = Array.from({ length: 16 }, (_, i) => ({ id: `o-${i + 1}` }));
  const top5 = sliceOutletsByRankScope(sixteen, "top5");
  assert.equal(top5.length, 5);
  assert.deepEqual(
    top5.map((x) => x.rank),
    [1, 2, 3, 4, 5]
  );

  const bottom5 = sliceOutletsByRankScope(sixteen, "bottom5");
  assert.equal(bottom5.length, 5);
  assert.deepEqual(
    bottom5.map((x) => x.rank),
    [12, 13, 14, 15, 16]
  );

  const allItems = sliceOutletsByRankScope(sixteen, "all");
  assert.equal(allItems.length, 16);
  assert.equal(allItems[15].rank, 16);

  assert.equal(computeBarRelativePct(0, 100), 0);
  assert.equal(computeBarRelativePct(50, 0), 0);
  assert.equal(computeBarRelativePct(32_500_000, 32_500_000), 100);
  assert.equal(computeBarRelativePct(16_250_000, 32_500_000), 50);

  assert.equal(formatCompactComparisonCenterValue("omzet", 125_000_000), "Rp 125.0M");
  assert.equal(formatCompactComparisonCenterValue("omzet", 50_000), "Rp 50K");
  assert.equal(formatCompactComparisonCenterValue("omzet", 0), "Rp 0");
  assert.equal(formatCompactComparisonCenterValue("txCount", 42), "42 tx");
  assert.equal(formatCompactComparisonCenterValue("memberCount", 1250), "1.3K");
  console.log("✔ sliceOutletsByRankScope, computeBarRelativePct & center formatter lolos");

  // 7. Mock preview datasets (5 brand & 16 outlet)
  assert.equal(MOCK_BRAND_COMPARISONS.length, 5);
  assert.equal(MOCK_OUTLET_COMPARISONS.length, 16);
  const mockTop5Outlets = sliceOutletsByRankScope(
    sortComparisonItems(MOCK_OUTLET_COMPARISONS, "omzet"),
    "top5"
  );
  const mockBottom5Outlets = sliceOutletsByRankScope(
    sortComparisonItems(MOCK_OUTLET_COMPARISONS, "omzet"),
    "bottom5"
  );
  assert.equal(mockTop5Outlets[0].rank, 1);
  assert.equal(mockBottom5Outlets[4].rank, 16);
  console.log("✔ MOCK_BRAND_COMPARISONS & MOCK_OUTLET_COMPARISONS lolos");

  console.log("Semua pengujian helper perbandingan brand & outlet LULUS!");
}

runTests();
