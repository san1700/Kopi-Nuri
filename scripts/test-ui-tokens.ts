import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

type RGB = [number, number, number];

function parseColor(raw: string): { rgb: RGB; alpha: number } {
  const value = raw.trim();
  const hexMatch = /^#([0-9a-fA-F]{6})$/.exec(value);
  if (hexMatch) {
    const hex = hexMatch[1];
    return {
      rgb: [
        parseInt(hex.slice(0, 2), 16),
        parseInt(hex.slice(2, 4), 16),
        parseInt(hex.slice(4, 6), 16),
      ],
      alpha: 1,
    };
  }

  const rgbaMatch =
    /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([0-9.]+)\s*)?\)$/.exec(
      value
    );
  if (rgbaMatch) {
    return {
      rgb: [
        Number(rgbaMatch[1]),
        Number(rgbaMatch[2]),
        Number(rgbaMatch[3]),
      ],
      alpha: rgbaMatch[4] !== undefined ? Number(rgbaMatch[4]) : 1,
    };
  }

  throw new Error(`Unsupported color format: ${raw}`);
}

function compositeOver(fg: { rgb: RGB; alpha: number }, bg: RGB): RGB {
  const a = fg.alpha;
  return [
    fg.rgb[0] * a + bg[0] * (1 - a),
    fg.rgb[1] * a + bg[1] * (1 - a),
    fg.rgb[2] * a + bg[2] * (1 - a),
  ];
}

function relativeLuminance([r, g, b]: RGB): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(c1: RGB, c2: RGB): number {
  const l1 = relativeLuminance(c1);
  const l2 = relativeLuminance(c2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function extractCssBlockTokens(
  css: string,
  selectorPrefix: string
): Record<string, string> {
  const escaped = selectorPrefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const blockRegex = new RegExp(`${escaped}\\s*\\{([\\s\\S]*?)\\}`, "m");
  const match = blockRegex.exec(css);
  assert.ok(match, `CSS block not found for selector: ${selectorPrefix}`);

  const tokens: Record<string, string> = {};
  const propRegex = /--([a-zA-Z0-9-]+)\s*:\s*([^;]+);/g;
  let propMatch: RegExpExecArray | null;
  while ((propMatch = propRegex.exec(match[1])) !== null) {
    tokens[`--${propMatch[1]}`] = propMatch[2].trim();
  }
  return tokens;
}

function assertContrast(
  label: string,
  fg: RGB,
  bg: RGB,
  minRatio: number
): void {
  const ratio = contrastRatio(fg, bg);
  assert.ok(
    ratio >= minRatio,
    `${label} contrast ${ratio.toFixed(2)}:1 is below WCAG ${minRatio}:1`
  );
}

function runTests() {
  const rootDir = path.resolve(__dirname, "..");
  const read = (rel: string) =>
    fs.readFileSync(path.join(rootDir, rel), "utf8");

  console.log("=== UJI TOKEN KONTRAS WCAG & SEMANTIK AKSESIBILITAS UI ===");

  // 1. Verifikasi token CSS di src/app/globals.css
  const globalsCss = read("src/app/globals.css");
  const rootTokens = extractCssBlockTokens(globalsCss, ":root");
  const memberTokens = extractCssBlockTokens(
    globalsCss,
    ":root:has(.member-shell)"
  );
  const loginTokens = extractCssBlockTokens(
    globalsCss,
    ':root:has([data-portal-login="true"])'
  );

  for (const [scopeName, tokens] of [
    [":root", rootTokens],
    [":root:has(.member-shell)", memberTokens],
  ] as const) {
    const card = parseColor(tokens["--card"]).rgb;
    const bg = parseColor(tokens["--bg"]).rgb;
    const inn = parseColor(tokens["--in"]).rgb;
    const ink = parseColor(tokens["--ink"]).rgb;
    const mut = parseColor(tokens["--mut"]).rgb;
    const brand = parseColor(tokens["--brand"]).rgb;
    const btn = parseColor(tokens["--btn"]).rgb;
    const mint = parseColor(tokens["--mint"]).rgb;
    const warn = parseColor(tokens["--warn"]).rgb;
    const warnbg = parseColor(tokens["--warnbg"]);
    const bad = parseColor(tokens["--bad"]).rgb;
    const badbg = parseColor(tokens["--badbg"]);
    const white: RGB = [255, 255, 255];

    assertContrast(`${scopeName} --ink on --card`, ink, card, 4.5);
    assertContrast(`${scopeName} --ink on --bg`, ink, bg, 4.5);
    assertContrast(`${scopeName} --ink on --in`, ink, inn, 4.5);
    assertContrast(`${scopeName} --mut on --card`, mut, card, 4.5);
    assertContrast(`${scopeName} --mut on --bg`, mut, bg, 4.5);
    assertContrast(`${scopeName} --mut on --in`, mut, inn, 4.5);
    assertContrast(`${scopeName} --brand on --mint`, brand, mint, 4.5);
    assertContrast(`${scopeName} --brand on --card`, brand, card, 4.5);
    assertContrast(`${scopeName} white on --btn`, white, btn, 4.5);
    assertContrast(`${scopeName} white on --bad`, white, bad, 4.5);

    assertContrast(`${scopeName} --warn on --card`, warn, card, 4.5);
    assertContrast(
      `${scopeName} --warn on --warnbg/--card`,
      warn,
      compositeOver(warnbg, card),
      4.5
    );
    assertContrast(
      `${scopeName} --warn on --warnbg/--bg`,
      warn,
      compositeOver(warnbg, bg),
      4.5
    );
    assertContrast(
      `${scopeName} --warn on --warnbg/--in`,
      warn,
      compositeOver(warnbg, inn),
      4.5
    );

    assertContrast(`${scopeName} --bad on --card`, bad, card, 4.5);
    assertContrast(
      `${scopeName} --bad on --badbg/--card`,
      bad,
      compositeOver(badbg, card),
      4.5
    );
    assertContrast(
      `${scopeName} --bad on --badbg/--bg`,
      bad,
      compositeOver(badbg, bg),
      4.5
    );
    assertContrast(
      `${scopeName} --bad on --badbg/--in`,
      bad,
      compositeOver(badbg, inn),
      4.5
    );
  }

  // Portal login token overrides
  const loginCard = parseColor(loginTokens["--card"]).rgb;
  const loginBg = parseColor(loginTokens["--bg"]).rgb;
  const loginMut = parseColor(loginTokens["--mut"]).rgb;
  const loginBad = parseColor(loginTokens["--bad"]).rgb;
  const loginBadBg = parseColor(loginTokens["--badbg"]);

  assertContrast("portal-login --mut on --card", loginMut, loginCard, 4.5);
  assertContrast("portal-login --mut on --bg", loginMut, loginBg, 4.5);
  assertContrast("portal-login --bad on --card", loginBad, loginCard, 4.5);
  assertContrast(
    "portal-login --bad on --badbg/--card",
    loginBad,
    compositeOver(loginBadBg, loginCard),
    4.5
  );
  assertContrast(
    "portal-login --bad on --badbg/--bg",
    loginBad,
    compositeOver(loginBadBg, loginBg),
    4.5
  );

  // WCAG 1.4.11 (non-text >= 3:1, target >= 3.5:1) for olive progress-bar fill
  const oliveBarFill = parseColor("#727912").rgb;
  assertContrast(
    "Olive progress fill #727912 on --in",
    oliveBarFill,
    parseColor(rootTokens["--in"]).rgb,
    3.5
  );
  assertContrast(
    "Olive progress fill #727912 on --bg",
    oliveBarFill,
    parseColor(rootTokens["--bg"]).rgb,
    3.5
  );

  // 2. Verifikasi tidak ada dark: mati pada file UI target Light Mode
  const lightModeFiles = [
    "src/components/ui/kopi-ui.tsx",
    "src/components/admin/outlet-ranking-cards.tsx",
    "src/components/admin/dashboard-comparisons.tsx",
    "src/components/admin/top-members-card.tsx",
    "src/components/admin/dashboard-client.tsx",
    "src/components/admin/dashboard-charts.tsx",
    "src/components/admin/scope-popover-dropdown.tsx",
  ];
  for (const rel of lightModeFiles) {
    const content = read(rel);
    assert.equal(
      /\bdark:/.test(content),
      false,
      `${rel} still contains unused dark: utility classes`
    );
  }

  // 3. Verifikasi kontrak aksesibilitas primitif kopi-ui.tsx
  const kopiUi = read("src/components/ui/kopi-ui.tsx");
  assert.match(kopiUi, /<th[\s\S]*?scope="col"/, "DataTable <th> must have scope='col'");
  assert.match(
    kopiUi,
    /aria-pressed=\{active\}/,
    "SegmentedControl, FilterChips, and PreviewSimToggle must expose aria-pressed={active}"
  );
  const ariaPressedMatches = kopiUi.match(/aria-pressed=\{active\}/g) ?? [];
  assert.equal(
    ariaPressedMatches.length,
    3,
    "SegmentedControl, FilterChips, and PreviewSimToggle must each set aria-pressed={active}"
  );
  assert.match(
    kopiUi,
    /title=\{label\}/,
    "StatCard truncated label must provide title attribute"
  );
  assert.match(
    kopiUi,
    /export function SwitchToggle/,
    "kopi-ui must export shared SwitchToggle component"
  );
  assert.equal(
    kopiUi.includes("translate-x-0.5"),
    true,
    "SwitchToggle thumb markup must exist in kopi-ui"
  );
  assert.equal(
    kopiUi.includes("rounded-full bg-white shadow-xs transition-transform"),
    false,
    "SwitchToggle unchecked thumb must not remain white on light track"
  );
  assert.match(
    kopiUi,
    /aria-hidden="true"/,
    "SwitchToggle decorative track must carry aria-hidden='true'"
  );

  // 4. Verifikasi perbaikan kontras & a11y di outlet-ranking-cards.tsx
  const rankingCards = read("src/components/admin/outlet-ranking-cards.tsx");
  assert.equal(
    rankingCards.includes("bg-[#9FA631]"),
    false,
    "Olive stacked bar/legend must not use low-contrast #9FA631 on --in/--bg"
  );
  assert.equal(
    rankingCards.includes("bg-[var(--olive)]"),
    false,
    "SmOutletRankingCard olive bar must not use low-contrast --olive on --bg"
  );
  assert.equal(
    rankingCards.includes("bg-[#94A3B8]"),
    false,
    "Putih dot must not use low-contrast #94A3B8 on white"
  );
  assert.equal(
    rankingCards.includes("bg-[#D97706]"),
    false,
    "Gold dot/bar must not use low-contrast #D97706 (< 3:1 on --in)"
  );
  assert.match(
    rankingCards,
    /SwitchToggle/,
    "outlet-ranking-cards must reuse shared SwitchToggle"
  );
  assert.match(
    rankingCards,
    /aria-hidden="true"/,
    "Decorative dots/icons in outlet-ranking-cards must carry aria-hidden='true'"
  );
  assert.match(
    rankingCards,
    /title="Hari Hijau Kunjungan Ulang"/,
    "Truncated Hari Hijau label must expose title attribute"
  );
  assert.match(
    rankingCards,
    /title="Member Baru Bulan Ini"/,
    "Truncated Member Baru label must expose title attribute"
  );
  assert.match(
    rankingCards,
    /kunjungan ulang\/hari/,
    "Outlet ranking cards must use canonical Indonesian 'kunjungan ulang/hari'"
  );
  assert.equal(
    rankingCards.includes("repeat/hari"),
    false,
    "Outlet ranking cards must not expose English 'repeat/hari' in UI tooltip"
  );
  assert.equal(
    rankingCards.includes("<OutletDrilldownTrigger"),
    false,
    "Outlet ranking cards must not nest link/button triggers inside clickable divs"
  );

  // 5. Verifikasi perbaikan kontras heatmap, badge, & switch di dashboard-comparisons.tsx
  const comparisons = read("src/components/admin/dashboard-comparisons.tsx");
  assert.equal(
    comparisons.includes("opacity-80"),
    false,
    "Heatmap labels must not apply opacity-80 over --mut (drops below 4.5:1)"
  );
  assert.match(
    comparisons,
    /SwitchToggle/,
    "dashboard-comparisons must reuse shared SwitchToggle"
  );
  assert.match(
    comparisons,
    /PreviewSimToggle/,
    "dashboard-comparisons must reuse shared PreviewSimToggle"
  );
  assert.match(
    comparisons,
    /5 Teratas/,
    "OutletComparisonCard must use Indonesian label '5 Teratas'"
  );
  assert.match(
    comparisons,
    /5 Terbawah/,
    "OutletComparisonCard must use Indonesian label '5 Terbawah'"
  );
  assert.match(
    comparisons,
    /Poin Terbit/,
    "BrandComparisonCard 1-brand fallback must include Poin Terbit metric"
  );
  assert.equal(
    comparisons.includes("+12,4% vs mgg lalu"),
    false,
    "BrandComparisonCard must not render hardcoded '+12,4% vs mgg lalu' comparison figure"
  );
  assert.equal(
    comparisons.includes("Pilot Spotlight"),
    false,
    "dashboard-comparisons must not show English 'Pilot Spotlight' badge"
  );
  assert.match(
    comparisons,
    /Hanya brand aktif/,
    "dashboard-comparisons must use concise 'Hanya brand aktif' toggle label"
  );
  assert.match(
    comparisons,
    /aria-hidden="true"/,
    "Decorative icons in dashboard-comparisons must carry aria-hidden='true'"
  );

  // 6. Verifikasi kontrak aksesibilitas & kontras di dashboard-client.tsx, top-members-card.tsx, top-rotating-cards.tsx
  assertContrast(
    "WhatsApp highlight sublabel #425548 on #E8F3EB",
    parseColor("#425548").rgb,
    parseColor("#E8F3EB").rgb,
    4.5
  );

  const dashboardClient = read("src/components/admin/dashboard-client.tsx");
  assert.match(
    dashboardClient,
    /bg-\[#E8F3EB\][\s\S]*text-\[#425548\]/,
    "WhatsApp highlight card must use dark sage text-[#425548] for >= 4.5:1 contrast"
  );
  assert.equal(
    dashboardClient.includes("Redemption rate"),
    false,
    "dashboard-client must use Indonesian 'Rasio tukar' instead of 'Redemption rate'"
  );
  assert.match(
    dashboardClient,
    /aria-hidden="true"/,
    "Decorative legend dots in dashboard-client must carry aria-hidden='true'"
  );
  assert.match(
    dashboardClient,
    /title=\{s\.label\}/,
    "Shift legend truncated label in dashboard-client must provide title={s.label}"
  );

  const topMembersCard = read("src/components/admin/top-members-card.tsx");
  assert.match(
    topMembersCard,
    /LevelMemberBadge/,
    "TopMembersCard must reuse shared LevelMemberBadge"
  );
  assert.match(
    topMembersCard,
    /5 Member Teratas/,
    "TopMembersCard must use Indonesian heading '5 Member Teratas'"
  );
  assert.match(
    topMembersCard,
    /Level Member/,
    "TopMembersCard must display canonical 'Level Member' label"
  );
  assert.equal(
    /\bTier\b/.test(topMembersCard),
    false,
    "TopMembersCard must not use non-canonical term 'Tier'"
  );
  assert.match(
    topMembersCard,
    /aria-hidden="true"/,
    "Decorative avatar/icons in TopMembersCard must carry aria-hidden='true'"
  );

  const topRotatingCards = read("src/components/admin/top-rotating-cards.tsx");
  assert.match(
    topRotatingCards,
    /LevelMemberBadge/,
    "top-rotating-cards must reuse shared LevelMemberBadge"
  );
  assert.match(
    topRotatingCards,
    /PreviewSimToggle/,
    "top-rotating-cards must reuse shared PreviewSimToggle"
  );
  assert.match(
    topRotatingCards,
    /5 SM Teratas/,
    "RotatingTopSmCard must use Indonesian heading '5 SM Teratas'"
  );
  assert.match(
    topRotatingCards,
    /5 Member Teratas/,
    "RotatingTopMemberCard must use Indonesian heading '5 Member Teratas'"
  );

  console.log("Semua token kontras WCAG & semantik aksesibilitas LULUS!");
}

runTests();
