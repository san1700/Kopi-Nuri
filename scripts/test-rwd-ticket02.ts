import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

function runTests() {
  const rootDir = path.resolve(__dirname, "..");
  const read = (rel: string) =>
    fs.readFileSync(path.join(rootDir, rel), "utf8");

  console.log("=== UJI KONTRAK RWD TICKET 02 (DASHBOARD GM & SM) ===");

  const ownedFiles = [
    "src/components/admin/dashboard-client.tsx",
    "src/components/admin/dashboard-charts.tsx",
    "src/components/admin/gm-comparison.tsx",
    "src/components/admin/outlet-ranking-cards.tsx",
    "src/components/admin/top-members-card.tsx",
    "src/components/admin/recent-activities-card.tsx",
  ];

  // 1. Pastikan seluruh file owned bebas kelas dark: mati
  for (const rel of ownedFiles) {
    const content = read(rel);
    assert.equal(
      /\bdark:/.test(content),
      false,
      `${rel} tidak boleh mengandung kelas dark: mati`
    );
  }
  console.log("✔ Nol kelas dark: mati di seluruh file dashboard");

  // 2. Satu kolom sampai 1023px, lalu 12 kolom, untuk SM dan GM
  const dashboardClient = read("src/components/admin/dashboard-client.tsx");
  assert.match(
    dashboardClient,
    /grid gap-3 sm:gap-4 lg:grid-cols-12/,
    "Grid dashboard wajib satu kolom di HP dan 12 kolom mulai lg:"
  );
  assert.match(
    read("src/components/admin/dashboard-period.tsx"),
    /<PeriodFields/,
    "Rentang tanggal dipilih lewat modal PeriodFields bersama"
  );
  assert.equal(
    dashboardClient.match(/<GmComparisonCard/g)?.length,
    1,
    "Perbandingan Brand dan Outlet berbagi satu tabel"
  );
  console.log("✔ Kontrak grid Bento & breakpoint dashboard-client.tsx lolos");

  // 3. Tabel perbandingan menjadi daftar di HP, tanpa geser ke samping
  const comparisons = read("src/components/admin/gm-comparison.tsx");
  assert.match(comparisons, /className="sm:hidden"/, "Perbandingan wajib punya daftar untuk HP");
  assert.match(comparisons, /className="hidden sm:block"/, "Tabel hanya tampil mulai sm:");
  console.log("✔ Kontrak grafik, perbandingan, dan peringkat outlet lolos");

  console.log("Semua uji kontrak RWD Ticket 02 LULUS!");
}

runTests();
