import assert from "node:assert/strict";
import {
  getNextRotateIndex,
  sortStoreManagers,
  MOCK_TOP_STORE_MANAGERS,
  type TopStoreManagerItem,
} from "../src/lib/top-rotating-helpers";

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function luminance([r, g, b]: [number, number, number]): number {
  const chan = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * chan(r) + 0.7152 * chan(g) + 0.0722 * chan(b);
}

function contrastRatio(hex1: string, hex2: string): number {
  const l1 = luminance(hexToRgb(hex1));
  const l2 = luminance(hexToRgb(hex2));
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function runTests() {
  console.log("=== UJI HELPER ROTATING TOP 5 & KONTRAS KARTU #0D3B22 ===");

  // 1. getNextRotateIndex wrap-around & batas nol
  assert.equal(getNextRotateIndex(0, 0, 1), 0);
  assert.equal(getNextRotateIndex(2, -1, 1), 0);
  assert.equal(getNextRotateIndex(0, 5, 1), 1);
  assert.equal(getNextRotateIndex(4, 5, 1), 0);
  assert.equal(getNextRotateIndex(0, 5, -1), 4);
  assert.equal(getNextRotateIndex(2, 5, -1), 1);
  console.log("✔ getNextRotateIndex lolos");

  // 2. sortStoreManagers (skor -> txCount -> omzet -> nama, non-mutating)
  const unsorted: TopStoreManagerItem[] = [
    {
      id: "sm-b",
      name: "Budi",
      branchId: "br-2",
      branchName: "Outlet 2",
      brandId: "b-1",
      brandName: "Brand 1",
      totalScore: 100,
      maxTotalScore: 150,
      tier: "Silver",
      txCount: 10,
      omzet: 500_000,
    },
    {
      id: "sm-a",
      name: "Andi",
      branchId: "br-1",
      branchName: "Outlet 1",
      brandId: "b-1",
      brandName: "Brand 1",
      totalScore: 100,
      maxTotalScore: 150,
      tier: "Silver",
      txCount: 15,
      omzet: 300_000,
    },
    {
      id: "sm-c",
      name: "Citra",
      branchId: "br-3",
      branchName: "Outlet 3",
      brandId: "b-1",
      brandName: "Brand 1",
      totalScore: 150,
      maxTotalScore: 150,
      tier: "Gold",
      txCount: 5,
      omzet: 200_000,
    },
  ];
  const sorted = sortStoreManagers(unsorted);
  assert.deepEqual(
    unsorted.map((s) => s.id),
    ["sm-b", "sm-a", "sm-c"],
    "sortStoreManagers tidak boleh memutasi array asal"
  );
  assert.deepEqual(
    sorted.map((s) => s.id),
    ["sm-c", "sm-a", "sm-b"]
  );
  console.log("✔ sortStoreManagers lolos");

  // 3. MOCK_TOP_STORE_MANAGERS
  assert.equal(MOCK_TOP_STORE_MANAGERS.length, 5);
  assert.equal(MOCK_TOP_STORE_MANAGERS[0].tier, "Gold");
  console.log("✔ MOCK_TOP_STORE_MANAGERS lolos");

  // 4. Kontras warna teks & segmen shift cerah di atas latar #0D3B22
  const darkHero = "#0D3B22";
  assert.ok(contrastRatio("#FFFFFF", darkHero) >= 4.5);
  assert.ok(contrastRatio("#D5EAD9", darkHero) >= 4.5);
  assert.ok(contrastRatio("#34D399", darkHero) >= 3.0); // Pagi (non-text & besar)
  assert.ok(contrastRatio("#FACC15", darkHero) >= 3.0); // Siang
  assert.ok(contrastRatio("#FB7185", darkHero) >= 3.0); // Malam
  console.log("✔ Kontras palet shift & teks di atas #0D3B22 lolos");

  console.log("Semua pengujian Rotating Top 5 & Bento Kontras LULUS!");
}

runTests();
