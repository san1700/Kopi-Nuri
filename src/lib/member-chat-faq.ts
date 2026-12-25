import { DEFAULT_BRAND_SETTINGS_MAP, SETTING_KEYS } from "@/lib/settings";
import { RewardCategory, RewardKind } from "@prisma/client";

export interface AiReplyResult {
  reply: string;
  needsEscalation: boolean;
  escalationReason: string | null;
}

export interface MemberChatContext {
  brandName: string;
  branchName: string;
  branchAddress?: string | null;
  activeBranches?: Array<{
    name: string;
    address?: string | null;
  }>;
  memberName: string;
  balance: number;
  level: string;
  settings: Record<string, string>;
  rewards: Array<{
    name: string;
    pointsCost: number;
    kind: RewardKind;
    category: RewardCategory | null;
    description: string | null;
    isBundleOption?: boolean;
    isRedeemableAlone?: boolean;
    merchStockStatus?: "Tersedia" | "Habis" | null;
  }>;
}

export interface ChatSettings {
  rupiahUnit: number;
  pointsPerUnit: number;
  signupBonus: number;
  redeemMin: number;
  redeemDailyLimit: number;
  silverMin: number;
  goldMin: number;
  platinumMin: number;
  waInactiveDays: number;
  waCooldownDays: number;
}

function readChatSettingNumber(
  settings: Record<string, string>,
  key: keyof typeof DEFAULT_BRAND_SETTINGS_MAP
): number {
  const raw = settings[key] ?? DEFAULT_BRAND_SETTINGS_MAP[key];
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : Number(DEFAULT_BRAND_SETTINGS_MAP[key]);
}

/**
 * Baca seluruh pengaturan poin, level, dan WhatsApp Brand dalam bentuk objek terstruktur.
 */
export function readChatSettings(settings: Record<string, string>): ChatSettings {
  return {
    rupiahUnit: readChatSettingNumber(settings, SETTING_KEYS.EARN_RUPIAH_UNIT),
    pointsPerUnit: readChatSettingNumber(settings, SETTING_KEYS.EARN_POINTS_PER_UNIT),
    signupBonus: readChatSettingNumber(settings, SETTING_KEYS.SIGNUP_BONUS),
    redeemMin: readChatSettingNumber(settings, SETTING_KEYS.REDEEM_MIN_POINTS),
    redeemDailyLimit: readChatSettingNumber(settings, SETTING_KEYS.REDEEM_DAILY_LIMIT),
    silverMin: readChatSettingNumber(settings, SETTING_KEYS.LEVEL_SILVER_MIN),
    goldMin: readChatSettingNumber(settings, SETTING_KEYS.LEVEL_GOLD_MIN),
    platinumMin: readChatSettingNumber(settings, SETTING_KEYS.LEVEL_PLATINUM_MIN),
    waInactiveDays: readChatSettingNumber(settings, SETTING_KEYS.WA_INACTIVE_DAYS),
    waCooldownDays: readChatSettingNumber(settings, SETTING_KEYS.WA_COOLDOWN_DAYS),
  };
}

/**
 * Format keterangan aturan pembulatan poin agar konsisten di prompt AI dan FAQ lokal.
 */
export function formatPointRoundingRule(unitLabel?: string): string {
  const threshold = unitLabel?.trim() || "kelipatan";
  return `kelipatan penuh dengan pembulatan ke bawah, sisa nominal di bawah ${threshold} hangus dan tidak diakumulasi`;
}

/**
 * Cek apakah reward termasuk kategori merchandise yang memiliki stok per Outlet.
 */
export function isMerchReward(
  reward: Pick<MemberChatContext["rewards"][number], "kind" | "category">
): boolean {
  return reward.kind === "MERCH" || reward.category === "MERCH";
}

export function formatRewardAvailabilityTag(
  reward: MemberChatContext["rewards"][number],
  branchName: string
): string {
  if (reward.kind === "BUNDLE") {
    return "Paket 3 komponen (1 Minuman, 1 Snack, 1 Makanan)";
  }
  if (isMerchReward(reward)) {
    const stockLabel = reward.merchStockStatus ?? "Habis";
    return `Dapat ditukar satuan; Stok di ${branchName}: ${stockLabel}`;
  }
  if (reward.isRedeemableAlone === false) {
    return "Khusus opsi paket (tidak dapat ditukar satuan)";
  }
  if (reward.isBundleOption) {
    return "Dapat ditukar satuan & opsi paket";
  }
  return "Dapat ditukar satuan";
}

/**
 * Format daftar Outlet aktif milik Brand dengan penanda Outlet terdaftar Member.
 */
export function formatActiveBranches(
  ctx: Pick<MemberChatContext, "activeBranches" | "branchName" | "branchAddress">,
  options: { bullet?: string; homeLabel?: string } = {}
): string {
  const { bullet = "-", homeLabel = "Outlet terdaftar Member" } = options;
  const branches =
    ctx.activeBranches && ctx.activeBranches.length > 0
      ? ctx.activeBranches
      : [{ name: ctx.branchName, address: ctx.branchAddress ?? null }];

  return branches
    .map((b) => {
      const addr = b.address ? ` (${b.address})` : "";
      const homeTag = b.name === ctx.branchName ? ` [${homeLabel}]` : "";
      return `${bullet} ${b.name}${addr}${homeTag}`;
    })
    .join("\n");
}

function detectExplicitSmRequest(normalizedMsg: string): string | null {
  if (/^(bagaimana|gimana|apa|cara|kapan|fungsi)\b.*(tombol|fitur).*hubungi sm/.test(normalizedMsg)) {
    return null;
  }

  const smTarget =
    "(sm|store manager|manajer|manager|staf|staff|admin|manusia|cs|customer service)";
  const askPatterns = [
    new RegExp(
      `\\b(tolong|mohon|minta|ingin|mau|bisa|harap|perlu)\\b.*\\b(hubungi|hubungin|hubungkan|kontak|telepon|chat|wa|whatsapp|bicara|ngobrol|sambung|sambungkan|teruskan|ketemu|temui)\\b.*\\b${smTarget}\\b`
    ),
    new RegExp(
      `\\b(hubungkan|sambungkan|teruskan|minta dihubungi)\\b.*\\b${smTarget}\\b`
    ),
    new RegExp(`^\\s*(hubungi|bicara dengan|panggil|kontak)\\s+${smTarget}\\b`),
    new RegExp(
      `\\b${smTarget}\\b.*\\b(hubungi saya|hubungin saya|wa saya|chat saya|telepon saya)\\b`
    ),
  ];

  if (askPatterns.some((pattern) => pattern.test(normalizedMsg))) {
    return "Member meminta dihubungi oleh Store Manager Outlet";
  }
  return null;
}

function parseGroupedInt(raw: string): number {
  const digits = raw.replace(/[.,]/g, "");
  const parsed = Number(digits);
  return Number.isFinite(parsed) ? parsed : 0;
}

function extractPurchaseAmountsRupiah(normalizedMsg: string): number[] {
  const amounts: number[] = [];

  for (const match of normalizedMsg.matchAll(/\b(\d+(?:[.,]\d+)?)\s*(?:rb|ribu|k)\b/g)) {
    const raw = match[1].replace(",", ".");
    const num = Number(raw);
    if (Number.isFinite(num) && num > 0) {
      amounts.push(num < 1000 ? Math.round(num * 1000) : Math.round(num));
    }
  }

  for (const match of normalizedMsg.matchAll(
    /\brp\.?\s*(\d{1,3}(?:[.,]\d{3})+|\d+)\b(?!\s*(?:rb|ribu|k)\b)/g
  )) {
    const val = parseGroupedInt(match[1]);
    if (val > 0) {
      amounts.push(val);
    }
  }

  for (const match of normalizedMsg.matchAll(
    /\b(?:belanja|transaksi|bayar|beli|jajan|order|pesan|struk|nominal|total|sebesar|senilai|cuma|hanya|habis)\s+(\d{1,3}(?:\.\d{3})+|\d{3,7})\b(?!\s*(?:rb|ribu|k|hari|kali|x)\b)/g
  )) {
    const val = parseGroupedInt(match[1]);
    if (val > 0) {
      amounts.push(val);
    }
  }

  return amounts;
}

function isPurchaseAmountBelowEarnUnit(normalizedMsg: string, rupiahUnit: number): boolean {
  if (rupiahUnit <= 0) return false;
  const amounts = extractPurchaseAmountsRupiah(normalizedMsg);
  return amounts.length > 0 && amounts.every((amt) => amt > 0 && amt < rupiahUnit);
}

function detectOperationalComplaint(normalizedMsg: string, rupiahUnit: number): string | null {
  const isRoundingRuleQuestion =
    /(di bawah|kurang dari|pembulatan|aturan).*(kelipatan|poin)/.test(normalizedMsg) ||
    /kelipatan.*(tidak|gak|nggak|ga).*poin/.test(normalizedMsg) ||
    isPurchaseAmountBelowEarnUnit(normalizedMsg, rupiahUnit);

  if (
    !isRoundingRuleQuestion &&
    (/\bpoin(?:nya)?\b.*\b(belum|tidak|gak|nggak|ga|tak|gagal)\s*(masuk|bertambah|tercatat|nambah)/.test(
      normalizedMsg
    ) ||
      /\b(sudah|udah|tadi|kemarin|barusan)\b.*\b(belanja|transaksi|bayar|scan\s*qr)\b.*\b(poin(?:nya)?|saldo(?:nya)?)\b.*\b(belum|tidak|gak|nggak|ga|nol|\b0\b|kurang|hilang)/.test(
        normalizedMsg
      ) ||
      /\bpoin(?:nya)?\b.*\b(hilang|salah hitung|tidak sesuai struk)\b/.test(normalizedMsg))
  ) {
    return "Member melaporkan poin transaksi belum masuk atau tidak sesuai";
  }

  if (
    /\b(tertukar|tumpah|bocor|basi|kotor|jorok|pecah|rusak|komplain|keluhan)\b/.test(
      normalizedMsg
    ) ||
    /\b(pesanan|order|minuman|makanan|kopi|snack)\b.*\b(salah|kurang|lama|hilang|dingin|pahit|asin|hambar|tidak sesuai)\b/.test(
      normalizedMsg
    ) ||
    /\b(pelayanan|kasir|staf|staff|outlet)\b.*\b(buruk|jelek|lambat|tidak ramah|kasar|salah)\b/.test(
      normalizedMsg
    )
  ) {
    return "Member melaporkan keluhan pesanan, produk, atau kebersihan/pelayanan Outlet";
  }

  if (
    /\b(voucher|penukaran|tukar|redeem|scan)\b.*\b(ditolak|gagal|error|bermasalah|tidak bisa dipakai|sudah terpakai padahal)\b/.test(
      normalizedMsg
    ) ||
    /\bkasir\b.*\b(menolak|tolak|error|gagal|tidak bisa)\b/.test(normalizedMsg)
  ) {
    return "Member melaporkan kendala penukaran atau pemindaian di kasir Outlet";
  }

  return null;
}

function getDefaultFallbackContext(): MemberChatContext {
  return {
    brandName: "Brand kami",
    branchName: "Outlet terdaftar",
    branchAddress: null,
    activeBranches: [],
    memberName: "Kak",
    balance: 0,
    level: "Silver",
    settings: { ...DEFAULT_BRAND_SETTINGS_MAP },
    rewards: [],
  };
}

/**
 * Penjawab FAQ lokal berbasis kata kunci dan konteks dinamis Brand/Outlet/Setting/Reward.
 */
export function respondWithLocalFaq(
  userMessage: string,
  providedContext?: MemberChatContext
): AiReplyResult {
  const ctx = providedContext ?? getDefaultFallbackContext();
  const normalizedMsg = userMessage.toLowerCase().replace(/\s+/g, " ").trim();
  const cfg = readChatSettings(ctx.settings);

  const smRequestReason = detectExplicitSmRequest(normalizedMsg);
  if (smRequestReason) {
    return {
      reply: `Baik ${ctx.memberName}, permintaan untuk berbicara atau dihubungi langsung oleh Store Manager ${ctx.branchName} kami teruskan melalui WhatsApp ya.`,
      needsEscalation: true,
      escalationReason: smRequestReason,
    };
  }

  const complaintReason = detectOperationalComplaint(normalizedMsg, cfg.rupiahUnit);
  if (complaintReason) {
    return {
      reply: `Mohon maaf atas kendala yang ${ctx.memberName} alami di ${ctx.branchName}. Laporan ini kami teruskan ke Store Manager outlet terkait agar dapat segera ditindaklanjuti melalui WhatsApp.`,
      needsEscalation: true,
      escalationReason: complaintReason,
    };
  }

  const answers: string[] = [];

  const hasNonPriceOutOfScope =
    /\b(jam\s*buka|jam\s*tutup|buka\s*jam|tutup\s*jam|wifi|wi-fi|parkir|lowongan|loker|reservasi|booking\s*meja|ketersediaan\s*meja)\b/.test(
      normalizedMsg
    );
  const isRewardPointPriceQuery =
    /\bharga\b/.test(normalizedMsg) &&
    /\b(poin|reward|hadiah|katalog|tukar|penukaran|merch|merchandise|tumbler|kaos|paket|bundle)\b/.test(
      normalizedMsg
    ) &&
    !/\b(rupiah|rp)\b/.test(normalizedMsg);
  const isMenuPriceOutOfScope =
    /\bharga\b/.test(normalizedMsg) && !isRewardPointPriceQuery;
  const isOutOfScopeQuestion = hasNonPriceOutOfScope || isMenuPriceOutOfScope;

  const isPersonalTxHistoryQuery =
    !isOutOfScopeQuestion &&
    (/\b(transaksi\s+terakhir|riwayat\s+transaksi|histori\s+transaksi|daftar\s+transaksi|mutasi\s+poin|riwayat\s+poin|histori\s+poin|catatan\s+poin)\b/.test(
      normalizedMsg
    ) ||
      (/\b(transaksi|mutasi)\b/.test(normalizedMsg) &&
        /\b(saya|terakhir|riwayat|histori|cek|lihat|daftar)\b/.test(normalizedMsg)));

  if (isPersonalTxHistoryQuery) {
    answers.push(
      "Demi menjaga privasi data Member, rincian transaksi maupun mutasi poin pribadi tidak ditampilkan di chat. Kakak dapat melihat riwayat lengkap transaksi, poin masuk, bonus, penukaran, dan penyesuaian langsung di tab Riwayat."
    );
  }

  const isPersonalVoucherQuery =
    /\bvoucher\b/.test(normalizedMsg) &&
    /\b(saya|aktif|daftar|kode|apa\s+saja|punya|milik|cek|lihat)\b/.test(normalizedMsg);

  if (
    !isOutOfScopeQuestion &&
    (/\b(voucher|unused|used|penukaran|terkunci|mengunci)\b/.test(normalizedMsg) ||
      (/\bbatal(kan)?\b/.test(normalizedMsg) && /\b(voucher|penukaran|poin)\b/.test(normalizedMsg)) ||
      (/\bberkurang\b/.test(normalizedMsg) && /\b(poin|saldo)\b/.test(normalizedMsg)))
  ) {
    const voucherLines = [
      ...(isPersonalVoucherQuery
        ? [
            "Demi privasi Member, daftar Voucher aktif maupun kode Voucher pribadi tidak ditampilkan di chat. Silakan buka tab Voucher untuk melihat Voucher aktif (UNUSED), QR/kode untuk kasir, atau membatalkan Voucher UNUSED, dan buka tab Riwayat untuk melihat Voucher yang sudah dipakai (USED) atau dibatalkan.",
          ]
        : []),
      "Alur Voucher mandiri & Penukaran di kasir:",
      "• Voucher mandiri dibuat di tab Reward dan langsung mengunci/memotong Saldo Poin dengan status UNUSED. Tunjukkan QR/kode Voucher di tab Voucher kepada Kasir/SM di Outlet untuk dipindai dan disetujui (status menjadi USED).",
      "• Selama Voucher masih berstatus UNUSED, Kakak dapat membatalkannya sendiri di tab Voucher agar poin kembali ke Saldo Poin (ini juga menjelaskan bila Saldo Poin berkurang setelah membuat Voucher).",
      "• Alternatif lainnya, Kakak bisa meminta Penukaran langsung 1 langkah oleh Kasir di Outlet (status langsung USED, hanya bisa dibatalkan oleh Kasir/SM dengan alasan wajib).",
    ];
    answers.push(voucherLines.join("\n"));
  }

  if (!isOutOfScopeQuestion && /\b(paket|1\.?000|bundle|komponen|opsi paket)\b/.test(normalizedMsg)) {
    const bundleRewards = ctx.rewards.filter((r) => r.kind === "BUNDLE");
    const bundleOnlyItems = ctx.rewards.filter((r) => r.isRedeemableAlone === false);
    const aloneItems = ctx.rewards.filter(
      (r) => r.kind !== "BUNDLE" && r.isRedeemableAlone !== false
    );
    const bundleSummary =
      bundleRewards.length > 0
        ? bundleRewards.map((r) => `${r.name} (${r.pointsCost} poin)`).join(", ")
        : "Reward bertipe Paket (BUNDLE)";
    const bundleOnlyText =
      bundleOnlyItems.length > 0
        ? `Contoh item khusus opsi paket (tidak bisa ditukar satuan): ${bundleOnlyItems
            .map((r) => r.name)
            .join(", ")}.`
        : "Item bertanda khusus opsi paket hanya dapat dipilih di dalam Paket dan tidak dapat ditukar satuan.";
    const aloneText =
      aloneItems.length > 0
        ? ` Sedangkan item yang dapat ditukar satuan misalnya: ${aloneItems
            .slice(0, 3)
            .map((r) => r.name)
            .join(", ")}.`
        : "";

    answers.push(
      `Untuk ${bundleSummary}, Kakak perlu memilih tepat 3 komponen (1 Minuman, 1 Snack, dan 1 Makanan) dari daftar item opsi paket di tab Reward. ${bundleOnlyText}${aloneText}`
    );
  }

  const asksRewardCatalog =
    /\b(reward|hadiah|katalog|merch|merchandise|tumbler|kaos|stok)\b/.test(normalizedMsg) ||
    (/\bharga\b/.test(normalizedMsg) && /\b(poin|tukar|penukaran)\b/.test(normalizedMsg)) ||
    /\b(tukar\s+poin|poin\s+tukar)\b/.test(normalizedMsg);

  if (
    !isOutOfScopeQuestion &&
    asksRewardCatalog &&
    !/\b(paket|1\.?000|bundle)\b/.test(normalizedMsg)
  ) {
    const dailyLimitRule =
      cfg.redeemDailyLimit > 0
        ? `maksimal ${cfg.redeemDailyLimit} kali per hari`
        : "tanpa batas harian";
    const rewardSummary =
      ctx.rewards.length > 0
        ? ctx.rewards
            .map(
              (r) =>
                `• ${r.name}: ${r.pointsCost} poin (${formatRewardAvailabilityTag(
                  r,
                  ctx.branchName
                )})`
            )
            .join("\n")
        : "• Belum ada reward aktif yang terdaftar saat ini.";
    answers.push(
      `Daftar Reward aktif ${ctx.brandName} (minimal tukar ${cfg.redeemMin} poin, ${dailyLimitRule}):\n${rewardSummary}\nKakak dapat membuat Voucher langsung di tab Reward.`
    );
  }

  if (
    !isOutOfScopeQuestion &&
    /\b(bonus\s*daftar|daftar\s*member|member\s*baru|pendaftaran|registrasi)\b/.test(normalizedMsg)
  ) {
    answers.push(
      `Bonus daftar member baru ${ctx.brandName} adalah ${cfg.signupBonus} poin, yang diberikan satu kali setelah profil pendaftaran dilengkapi.`
    );
  }

  if (
    !isOutOfScopeQuestion &&
    /\b(level|silver|gold|platinum|perolehan\s*poin|naik\s*level|turun)\b/.test(normalizedMsg)
  ) {
    answers.push(
      [
        `Saat ini Level Member ${ctx.memberName} adalah ${ctx.level}.`,
        `• Perbedaan Perolehan Poin vs Saldo Poin: Level Member dihitung dari Perolehan Poin (akumulasi total poin positif yang pernah dikumpulkan sepanjang waktu), BUKAN dari Saldo Poin. Karena itu, Level Member tidak akan turun setelah Kakak menukar poin atau membuat Voucher.`,
        `• Ambang Level Member ${ctx.brandName}: Silver >= ${cfg.silverMin.toLocaleString("id-ID")}, Gold >= ${cfg.goldMin.toLocaleString("id-ID")}, Platinum >= ${cfg.platinumMin.toLocaleString("id-ID")}.`,
        "• Untuk melihat angka Perolehan Poin dan sisa poin menuju level berikutnya, silakan cek tab Beranda.",
      ].join("\n")
    );
  }

  if (
    !isOutOfScopeQuestion &&
    /\b(qr|kartu\s*member|barcode|kode\s*member|layar\s*penuh)\b/.test(normalizedMsg)
  ) {
    answers.push(
      `QR Kartu Member Kakak tersedia di tab Beranda (bisa diperbesar layar penuh). QR ini bersifat statis (hanya memuat kode member) dan cukup ditunjukkan ke kasir setiap bertransaksi agar poin masuk otomatis, atau saat melakukan Penukaran langsung di kasir.`
    );
  }

  const belowEarnUnit = isPurchaseAmountBelowEarnUnit(normalizedMsg, cfg.rupiahUnit);
  if (
    !isOutOfScopeQuestion &&
    (/\b(poin(?:nya)?|saldo(?:nya)?|kelipatan|pembulatan|hangus|kedaluwarsa|kadaluwarsa|hitung)\b/.test(
      normalizedMsg
    ) ||
      /\bdapat\s*poin\b/.test(normalizedMsg) ||
      belowEarnUnit) &&
    answers.length === 0
  ) {
    const unitLabel = cfg.rupiahUnit.toLocaleString("id-ID");
    const roundingLead = belowEarnUnit
      ? `Nominal belanja di bawah kelipatan minimum Rp ${unitLabel} belum menghasilkan poin (sisa di bawah kelipatan tidak diakumulasi/hangus).\n`
      : "";
    answers.push(
      [
        `${roundingLead}Aturan poin ${ctx.brandName} (Saldo Poin ${ctx.memberName} saat ini: ${ctx.balance} poin):`,
        `• Cara mengumpulkan poin: tunjukkan QR Kartu Member di tab Beranda ke kasir saat bertransaksi. Setiap kelipatan penuh Rp ${unitLabel} menghasilkan ${cfg.pointsPerUnit} poin (${formatPointRoundingRule(`Rp ${unitLabel}`)}).`,
        `• Poin belum memiliki masa kedaluwarsa, minimal penukaran ${cfg.redeemMin} poin, dan detail mutasi poin dapat dilihat di tab Riwayat.`,
      ].join("\n")
    );
  }

  if (
    !isOutOfScopeQuestion &&
    (/\b(daftar|mana|apa saja|aktif|lokasi|alamat|dimana|di mana)\b.*\b(outlet|cabang)\b/.test(
      normalizedMsg
    ) ||
      /\b(outlet|cabang)\b.*\b(mana|apa saja|aktif|lokasi|alamat)\b/.test(normalizedMsg) ||
      /\b(cabang|brand|isolasi|lintas brand|brand lain)\b/.test(normalizedMsg))
  ) {
    const branchText = formatActiveBranches(ctx, {
      bullet: "•",
      homeLabel: "Outlet terdaftar",
    });
    answers.push(
      `Outlet aktif di bawah Brand ${ctx.brandName}:\n${branchText}\nSebagai catatan, poin, Level Member, Voucher, katalog Reward, dan profil Member berlaku terpisah (isolasi) per Brand dan tidak digabung antar Brand.`
    );
  }

  if (
    !isOutOfScopeQuestion &&
    /\b(profil|google|email|wa|whatsapp|stop|opt-in|opt in|ajakan|ganti nomor|ubah nomor)\b/.test(
      normalizedMsg
    )
  ) {
    answers.push(
      [
        "Pengaturan Profil, akun Google & WhatsApp:",
        "• Portal Member masuk menggunakan akun Google, sehingga email Google terkunci mengikuti akun login.",
        "• Nama, nomor WhatsApp, Status/segmen, dan persetujuan (opt-in) pesan WhatsApp dapat diubah kapan saja di tab Profil.",
        `• Pesan WhatsApp ajakan kembali hanya dikirim ke Member yang mengaktifkan opt-in jika tidak berkunjung selama ${cfg.waInactiveDays} hari (dengan jeda minimal ${cfg.waCooldownDays} hari antar pesan). Untuk berhenti, cukup nonaktifkan opt-in di tab Profil atau balas STOP di WhatsApp.`,
      ].join("\n")
    );
  }

  if (
    !isOutOfScopeQuestion &&
    answers.length === 0 &&
    /\b(tab|menu|beranda|riwayat|fitur)\b/.test(normalizedMsg)
  ) {
    answers.push(
      "Navigasi portal Member: tab Beranda (Kartu & QR statis, Saldo Poin, Level Member, progress Perolehan Poin), tab Voucher (Voucher UNUSED & pembatalan mandiri), tab Reward (katalog Reward, paket, stok merch Outlet, buat Voucher), tab Riwayat (mutasi poin & transaksi), tab Chat (tanya asisten & Hubungi SM Outlet), dan tab Profil (ubah Nama/WA/Status/opt-in WA)."
    );
  }

  if (answers.length > 0) {
    return {
      reply: answers.join("\n\n"),
      needsEscalation: false,
      escalationReason: null,
    };
  }

  if (
    /\b(halo|hai|hi|selamat pagi|selamat siang|selamat sore|selamat malam|terima kasih|makasih|thanks|saran|masukan)\b/.test(
      normalizedMsg
    )
  ) {
    return {
      reply: `Halo ${ctx.memberName}, terima kasih sudah menghubungi asisten ${ctx.brandName}! Kakak bisa menanyakan seputar poin, bonus daftar, Level Member, QR Member, Voucher, Paket 1.000 Poin, daftar Reward, Outlet aktif, maupun pengaturan Profil & WhatsApp.`,
      needsEscalation: false,
      escalationReason: null,
    };
  }

  return {
    reply: `Maaf ${ctx.memberName}, informasi untuk pertanyaan tersebut belum tersedia di data sistem asisten (asisten hanya memiliki informasi seputar poin, Level Member, Voucher, katalog Reward, Outlet aktif, dan pengaturan Profil/WhatsApp ${ctx.brandName}). Jika ingin menanyakan detail seperti harga menu kafe, jam buka Outlet, atau hal lainnya secara langsung, silakan tekan tombol "Hubungi SM Outlet".`,
    needsEscalation: false,
    escalationReason: null,
  };
}
