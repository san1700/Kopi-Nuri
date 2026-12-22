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
    "src/components/admin/top-rotating-cards.tsx",
    "src/components/admin/dashboard-charts.tsx",
    "src/components/admin/dashboard-comparisons.tsx",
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

  // 2. Kontrak transisi Bento 1 -> 2 -> 3 kolom & keselarasan lg: (1024px+) pada dashboard-client.tsx
  const dashboardClient = read("src/components/admin/dashboard-client.tsx");
  assert.match(
    dashboardClient,
    /grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-4 items-stretch/,
    "Bento Grid utama wajib bertahap 1 -> 2 (tablet 768/1024) -> 3 kolom (1280px+)"
  );
  assert.match(
    dashboardClient,
    /lg:text-\[31px\]/,
    "Judul PageHeader dashboard wajib selaras dengan breakpoint lg: AppShell"
  );
  assert.match(
    dashboardClient,
    /grid-cols-1 min-\[380px\]:grid-cols-2 sm:flex/,
    "Input tanggal custom wajib aman di 320px tanpa memicu overflow"
  );
  assert.match(
    dashboardClient,
    /grid-cols-1 xl:grid-cols-\[1\.9fr_1fr\]/,
    "Grid grafik utama + WhatsApp wajib memberi lebar penuh di <=1024px dan berdampingan di xl:"
  );
  assert.match(
    dashboardClient,
    /grid-cols-1 xl:grid-cols-2 gap-4 mt-4 items-stretch/,
    "Grid Perbandingan Brand & Outlet wajib 1 kolom di <=1024px agar legend donut tidak terjepit"
  );
  console.log("✔ Kontrak grid Bento & breakpoint dashboard-client.tsx lolos");

  // 3. Kontrak kartu rotating: swipe guard & kontrol ramah sentuh hingga <1024px
  const topRotating = read("src/components/admin/top-rotating-cards.tsx");
  assert.match(
    topRotating,
    /Math\.abs\(diffX\) >= SWIPE_THRESHOLD_PX && Math\.abs\(diffX\) > Math\.abs\(diffY\)/,
    "Swipe sentuh wajib memverifikasi gerakan horizontal dominan"
  );
  assert.match(
    topRotating,
    /onTouchCancel/,
    "Touch handler wajib menangani onTouchCancel"
  );
  assert.match(
    topRotating,
    /lg:w-6 lg:h-6/,
    "Tombol panah rotating card tetap nyaman disentuh hingga <1024px"
  );
  assert.match(
    topRotating,
    /touch-pan-y/,
    "Kontainer slide wajib memakai touch-pan-y"
  );
  console.log("✔ Kontrak swipe & tombol sentuh top-rotating-cards.tsx lolos");

  // 4. Kontrak grafik & kartu perbandingan
  const charts = read("src/components/admin/dashboard-charts.tsx");
  assert.match(
    charts,
    /data\.length > 3/,
    "BrandOutletComparisonChart wajib menyediakan scroll horizontal internal untuk 4+ entitas di viewport sempit"
  );

  const comparisons = read("src/components/admin/dashboard-comparisons.tsx");
  assert.match(
    comparisons,
    /grid-cols-2 sm:grid-cols-4 xl:grid-cols-2/,
    "Ringkasan 1-brand pada BrandComparisonCard wajib 2x2 di legend kolom samping xl:"
  );
  assert.match(
    comparisons,
    /flex-wrap items-baseline justify-between gap-x-2 gap-y-0\.5/,
    "Baris OutletComparisonCard wajib membungkus rapi di 320px"
  );

  const ranking = read("src/components/admin/outlet-ranking-cards.tsx");
  assert.match(
    ranking,
    /grid-cols-1 md:grid-cols-2 xl:grid-cols-3/,
    "GmOutletRankingSummaryCard wajib transisi 1 -> 2 -> 3 kolom"
  );
  console.log("✔ Kontrak grafik, perbandingan, dan peringkat outlet lolos");

  console.log("Semua uji kontrak RWD Ticket 02 LULUS!");
}

runTests();
