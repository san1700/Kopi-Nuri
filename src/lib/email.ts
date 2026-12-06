export interface SendPasswordResetEmailParams {
  to: string;
  memberName: string;
  brandName: string;
  otp: string;
  expiresMinutes?: number;
}

export interface SendEmailResult {
  sent: boolean;
  dryRun: boolean;
  provider: "resend" | "dry-run";
  error?: string;
}

/**
 * Kirim kode OTP reset kata sandi member via email.
 * - Jika EMAIL_DRY_RUN !== "false" atau RESEND_API_KEY belum diisi, berjalan di mode simulasi (dry-run).
 * - Mode live menggunakan Resend REST API agar tanpa dependency tambahan di Vercel.
 */
export async function sendPasswordResetEmail(
  params: SendPasswordResetEmailParams
): Promise<SendEmailResult> {
  const expiresMinutes = params.expiresMinutes ?? 15;
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const isDryRun = process.env.EMAIL_DRY_RUN !== "false" || !apiKey;

  if (isDryRun) {
    return {
      sent: false,
      dryRun: true,
      provider: "dry-run",
    };
  }

  const from =
    process.env.EMAIL_FROM?.trim() || `${params.brandName} <no-reply@kopinuri.com>`;
  const subject = `[${params.brandName}] Kode Verifikasi Reset Kata Sandi`;
  const text = [
    `Halo ${params.memberName},`,
    "",
    `Anda mengajukan pengaturan ulang kata sandi akun member ${params.brandName}.`,
    `Kode verifikasi Anda: ${params.otp}`,
    "",
    `Kode ini berlaku selama ${expiresMinutes} menit dan hanya dapat digunakan satu kali.`,
    "Jika Anda tidak merasa meminta reset kata sandi, abaikan email ini.",
  ].join("\n");

  const html = `
    <div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#111D15">
      <h2 style="margin:0 0 12px;color:#1F5C2E">${params.brandName}</h2>
      <p>Halo <strong>${params.memberName}</strong>,</p>
      <p>Gunakan kode berikut untuk mengatur ulang kata sandi portal member Anda:</p>
      <div style="margin:20px 0;padding:16px;border-radius:12px;background:#F4F2EC;text-align:center;font-size:28px;font-weight:700;letter-spacing:6px;color:#1F5C2E">
        ${params.otp}
      </div>
      <p style="font-size:13px;color:#556358">Kode berlaku ${expiresMinutes} menit. Jangan bagikan kode ini kepada siapa pun.</p>
    </div>
  `;

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [params.to],
        subject,
        text,
        html,
      }),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      return {
        sent: false,
        dryRun: false,
        provider: "resend",
        error: `Email API error (${res.status}): ${errBody || res.statusText}`,
      };
    }

    return {
      sent: true,
      dryRun: false,
      provider: "resend",
    };
  } catch (err: unknown) {
    return {
      sent: false,
      dryRun: false,
      provider: "resend",
      error: err instanceof Error ? err.message : "Gagal mengirim email",
    };
  }
}

export function maskEmailAddress(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return "***";
  const prefix = local.slice(0, Math.min(2, local.length));
  return `${prefix}***@${domain}`;
}
