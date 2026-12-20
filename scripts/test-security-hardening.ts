import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { NextRequest } from "next/server";
import { getMemberSessionSecretString } from "../src/lib/member-session-token";
import { resolveCanonicalOAuthOrigin } from "../src/lib/member-google-oauth";
import { validateSafeGatewayBaseUrl } from "../src/lib/whatsapp";
import { escapeCsv } from "../src/lib/csv";
import {
  buildPeriodChartSkeleton,
  resolveDashboardPeriod,
} from "../src/lib/dashboard-metrics";
import { generateVoucherCode, UNAMBIGUOUS_CHARS } from "../src/lib/redemption";
import { GET as waWebhookGet, POST as waWebhookPost } from "../src/app/api/wa/webhook/route";

async function main() {
  console.log("=== Pengujian Regresi Hardening Keamanan (Offline) ===");

  // 1. AUTH_SECRET wajib terisi (fail-closed)
  const prevAuthSecret = process.env.AUTH_SECRET;
  delete process.env.AUTH_SECRET;
  assert.throws(
    () => getMemberSessionSecretString(),
    /AUTH_SECRET/,
    "Harus gagal tertutup jika AUTH_SECRET kosong"
  );
  process.env.AUTH_SECRET = "unit-test-secret-minimum-32-chars-ok";
  assert.equal(
    getMemberSessionSecretString(),
    "unit-test-secret-minimum-32-chars-ok"
  );
  if (prevAuthSecret !== undefined) {
    process.env.AUTH_SECRET = prevAuthSecret;
  } else {
    delete process.env.AUTH_SECRET;
  }
  console.log("✔ 1. AUTH_SECRET fail-closed lolos");

  // 2. Webhook WA GET & POST authentication
  const prevVerify = process.env.WA_WEBHOOK_VERIFY_TOKEN;
  const prevGwSecret = process.env.WA_GATEWAY_WEBHOOK_SECRET;
  const prevMetaSecret = process.env.WA_META_APP_SECRET;
  delete process.env.WA_WEBHOOK_VERIFY_TOKEN;
  delete process.env.WA_GATEWAY_WEBHOOK_SECRET;
  delete process.env.WA_META_APP_SECRET;

  const getUnconfigured = await waWebhookGet(
    new NextRequest(
      "https://example.com/api/wa/webhook?hub.mode=subscribe&hub.verify_token=kopi-nuri-wa-verify-token&hub.challenge=abc"
    )
  );
  assert.equal(getUnconfigured.status, 503);

  process.env.WA_WEBHOOK_VERIFY_TOKEN = "real-verify-secret";
  const getBad = await waWebhookGet(
    new NextRequest(
      "https://example.com/api/wa/webhook?hub.mode=subscribe&hub.verify_token=kopi-nuri-wa-verify-token&hub.challenge=abc"
    )
  );
  assert.equal(getBad.status, 403);

  const getOk = await waWebhookGet(
    new NextRequest(
      "https://example.com/api/wa/webhook?hub.mode=subscribe&hub.verify_token=real-verify-secret&hub.challenge=abc123"
    )
  );
  assert.equal(getOk.status, 200);
  assert.equal(await getOk.text(), "abc123");

  const payload = JSON.stringify({ event: "message.sent", data: { id: "1" } });
  const postUnconfigured = await waWebhookPost(
    new NextRequest("https://example.com/api/wa/webhook", {
      method: "POST",
      body: payload,
    })
  );
  assert.equal(postUnconfigured.status, 503);

  process.env.WA_GATEWAY_WEBHOOK_SECRET = "gw-secret-123";
  const postBadGw = await waWebhookPost(
    new NextRequest("https://example.com/api/wa/webhook", {
      method: "POST",
      headers: { "x-webhook-secret": "wrong" },
      body: payload,
    })
  );
  assert.equal(postBadGw.status, 401);

  process.env.WA_META_APP_SECRET = "meta-secret-123";
  const postBadMeta = await waWebhookPost(
    new NextRequest("https://example.com/api/wa/webhook", {
      method: "POST",
      headers: { "x-hub-signature-256": "sha256=deadbeef" },
      body: payload,
    })
  );
  assert.equal(postBadMeta.status, 401);

  const validMetaSig =
    "sha256=" +
    createHmac("sha256", "meta-secret-123").update(payload, "utf8").digest("hex");
  const postValidEmptyMeta = await waWebhookPost(
    new NextRequest("https://example.com/api/wa/webhook", {
      method: "POST",
      headers: { "x-hub-signature-256": validMetaSig },
      body: JSON.stringify({ entry: [] }),
    })
  );
  // Signature mismatch on different body -> 401; matching body -> 200
  assert.equal(postValidEmptyMeta.status, 401);

  if (prevVerify !== undefined) process.env.WA_WEBHOOK_VERIFY_TOKEN = prevVerify;
  else delete process.env.WA_WEBHOOK_VERIFY_TOKEN;
  if (prevGwSecret !== undefined) process.env.WA_GATEWAY_WEBHOOK_SECRET = prevGwSecret;
  else delete process.env.WA_GATEWAY_WEBHOOK_SECRET;
  if (prevMetaSecret !== undefined) process.env.WA_META_APP_SECRET = prevMetaSecret;
  else delete process.env.WA_META_APP_SECRET;
  console.log("✔ 2. Webhook WA GET/POST auth lolos");

  // 3. OAuth canonical origin mengabaikan Host palsu
  const prevAppUrl = process.env.NEXT_PUBLIC_APP_URL;
  process.env.NEXT_PUBLIC_APP_URL = "https://kopi-nuri.vercel.app";
  const spoofedReq = new NextRequest("https://evil.example.com/api/member/auth/google", {
    headers: { host: "evil.example.com", "x-forwarded-host": "evil.example.com" },
  });
  assert.equal(resolveCanonicalOAuthOrigin(spoofedReq), "https://kopi-nuri.vercel.app");
  if (prevAppUrl !== undefined) process.env.NEXT_PUBLIC_APP_URL = prevAppUrl;
  else delete process.env.NEXT_PUBLIC_APP_URL;
  console.log("✔ 3. OAuth canonical origin lolos");

  // 4. SSRF blocklist pada WA Gateway URL
  for (const badUrl of [
    "http://eatoreh-api.alifauzan.my.id/api/v1",
    "https://localhost/api/v1",
    "https://127.0.0.1/api/v1",
    "https://169.254.169.254/latest/meta-data",
    "https://10.0.0.5/api",
    "https://192.168.1.1/api",
    "https://user:pass@example.com/api",
    "https://internal.local/api",
  ]) {
    await assert.rejects(
      () => validateSafeGatewayBaseUrl(badUrl),
      /HTTPS|kredensial|Host|IP|publik|privat/i,
      `URL tidak aman harus ditolak: ${badUrl}`
    );
  }
  console.log("✔ 4. SSRF validation WAGateway lolos");

  // 5. CSV formula injection & CR quoting
  assert.equal(escapeCsv("=CMD()"), "'=CMD()");
  assert.equal(escapeCsv("+1+2"), "'+1+2");
  assert.equal(escapeCsv("-100"), "'-100");
  assert.equal(escapeCsv("@SUM(A1)"), "'@SUM(A1)");
  assert.equal(escapeCsv("\t=HYPERLINK()"), "'\t=HYPERLINK()");
  assert.equal(escapeCsv("\r=1"), '"\'\r=1"');
  assert.equal(escapeCsv("halo\rdunia"), '"halo\rdunia"');
  console.log("✔ 5. CSV formula neutralization & CR quoting lolos");

  // 6. Dashboard period clamping
  const clamped = resolveDashboardPeriod({
    period: "CUSTOM",
    from: "0100-01-01",
    to: "9999-12-31",
  });
  assert(clamped.dayCount <= 731, `dayCount harus <= 731, aktual: ${clamped.dayCount}`);
  const buckets = buildPeriodChartSkeleton(clamped);
  assert(buckets.length <= 26, `Jumlah bucket harus <= 26, aktual: ${buckets.length}`);
  console.log("✔ 6. Dashboard period clamping lolos");

  // 7. Voucher code CSPRNG format
  for (let i = 0; i < 20; i++) {
    const code = generateVoucherCode("VCR-");
    assert.match(code, /^VCR-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/);
    for (const ch of code.slice(4)) {
      assert(UNAMBIGUOUS_CHARS.includes(ch));
    }
  }
  console.log("✔ 7. Voucher code CSPRNG format lolos");

  console.log("Semua pengujian regresi hardening keamanan lolos!");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
