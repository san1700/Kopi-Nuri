import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  computeAdaptiveQrBoxSize,
  getSegmentedGridColsClass,
} from "../src/lib/rwd-helpers";

function runTests() {
  const rootDir = path.resolve(__dirname, "..");
  const read = (rel: string) =>
    fs.readFileSync(path.join(rootDir, rel), "utf8");

  console.log("=== UJI KONTRAK RWD TICKET 01 (SHELL, PRIMITIF, MODAL) ===");

  // 1. SegmentedControl grid column helper
  assert.equal(getSegmentedGridColsClass(1), "grid-cols-1");
  assert.equal(getSegmentedGridColsClass(2), "grid-cols-2");
  assert.equal(getSegmentedGridColsClass(3), "grid-cols-3");
  assert.equal(getSegmentedGridColsClass(4), "grid-cols-4");
  assert.equal(
    getSegmentedGridColsClass(5),
    "grid-flow-col auto-cols-[minmax(0,1fr)]"
  );
  assert.equal(getSegmentedGridColsClass(0), "grid-cols-1");
  console.log("✔ getSegmentedGridColsClass lolos");

  // 2. Adaptive QR scanner box sizing
  assert.deepEqual(computeAdaptiveQrBoxSize(264, 264), {
    width: 190,
    height: 190,
  });
  assert.deepEqual(computeAdaptiveQrBoxSize(352, 352), {
    width: 250,
    height: 250,
  });
  assert.deepEqual(computeAdaptiveQrBoxSize(200, 240), {
    width: 144,
    height: 144,
  });
  assert.deepEqual(computeAdaptiveQrBoxSize(100, 120), {
    width: 100,
    height: 100,
  });
  console.log("✔ computeAdaptiveQrBoxSize lolos");

  // 3. Staff shell breakpoint pindah ke lg: (1024px+)
  const appShell = read("src/components/app-shell.tsx");
  assert.match(appShell, /lg:grid-cols-\[var\(--nav\)_1fr\]/);
  assert.match(appShell, /lg:hidden/);
  assert.match(appShell, /hidden lg:flex/);
  assert.equal(appShell.includes("md:grid-cols-[var(--nav)_1fr]"), false);
  assert.equal(appShell.includes("md:hidden"), false);
  assert.equal(appShell.includes("hidden md:flex"), false);
  assert.match(appShell, /min-h-\[54px\]/);
  assert.match(appShell, /w-11 h-11/);

  const pageHeaderCtx = read("src/components/page-header-context.tsx");
  assert.match(pageHeaderCtx, /\(min-width:\s*1024px\)/);
  assert.equal(pageHeaderCtx.includes("(min-width: 768px)"), false);
  console.log("✔ Kontrak breakpoint Staff shell (lg / 1024px+) lolos");

  // 4. Primitif kopi-ui.tsx
  const kopiUi = read("src/components/ui/kopi-ui.tsx");
  assert.match(kopiUi, /getSegmentedGridColsClass/);
  assert.equal(
    kopiUi.includes("grid grid-cols-4 sm:inline-flex"),
    false,
    "SegmentedControl tidak boleh hardcode grid-cols-4"
  );
  console.log("✔ Kontrak SegmentedControl dinamis lolos");

  // 5. Semua 7 modal bersama aman di viewport kecil & bebas dark: mati
  const modalFiles = [
    "src/components/member-card-modal.tsx",
    "src/components/member-form-modal.tsx",
    "src/components/reward-form-modal.tsx",
    "src/components/adjust-points-modal.tsx",
    "src/components/camera-scanner-modal.tsx",
    "src/components/voucher-card-modal.tsx",
    "src/components/member/member-voucher-qr-modal.tsx",
  ];
  for (const rel of modalFiles) {
    // Modal staf memakai Overlay bersama, jadi batas tinggi dan tombol tutup dicek di sana
    const usesOverlay = read(rel).includes("<Overlay");
    const content = usesOverlay ? read("src/components/ui/overlay.tsx") : read(rel);
    assert.match(
      content,
      /max-h-\[9[02]dvh\][\s\S]*overflow-y-auto|overflow-y-auto[\s\S]*max-h-\[9[02]dvh\]/,
      `${rel} wajib memiliki max-h-[90dvh|92dvh] dan overflow-y-auto`
    );
    assert.match(
      content,
      /size-10|w-10 h-10|min-w-\[40px\] min-h-\[40px\]/,
      `${rel} wajib memiliki tombol tutup minimal 40px`
    );
    assert.equal(
      /\bdark:/.test(read(rel)),
      false,
      `${rel} tidak boleh mengandung kelas dark: mati`
    );
  }

  const memberCardModal = read("src/components/member-card-modal.tsx");
  assert.match(memberCardModal, /w-\[180px\] h-\[180px\]/);
  assert.match(memberCardModal, /min-\[420px\]:flex-row/);

  const memberVoucherQrModal = read(
    "src/components/member/member-voucher-qr-modal.tsx"
  );
  assert.match(
    memberVoucherQrModal,
    /w-48 h-48 min-\[380px\]:w-56 min-\[380px\]:h-56/
  );
  console.log("✔ Kontrak 7 modal bersama lolos");

  console.log("Semua uji kontrak RWD Ticket 01 LULUS!");
}

runTests();
