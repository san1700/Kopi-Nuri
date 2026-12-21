import Link from "next/link";
import Image from "next/image";
import { ArrowLeft, ShieldCheck, FileText, MessageCircle } from "lucide-react";

export default function KebijakanPage() {
  return (
    <div className="min-h-screen px-4 sm:px-5 py-6 sm:py-7 pb-14">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/member/daftar"
          className="inline-flex items-center gap-1.5 min-h-[40px] px-1.5 text-[13px] font-bold text-[var(--brand)] hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          Kembali
        </Link>
        <Link
          href="/member/login"
          className="inline-flex items-center min-h-[40px] px-1.5 text-[12.5px] font-semibold text-[var(--mut)] hover:text-[var(--ink)]"
        >
          Masuk Portal
        </Link>
      </div>

      <div className="flex flex-col items-center text-center mb-6">
        <div className="w-16 h-16 rounded-[18px] bg-white border border-[var(--line)] shadow-xs flex items-center justify-center overflow-hidden p-1 mb-3">
          <Image
            src="/logo.png"
            alt="Kopi Nuri"
            width={56}
            height={56}
            className="w-full h-full object-contain"
          />
        </div>
        <h1 className="text-[18px] sm:text-[20px] font-extrabold text-[var(--ink)]">
          Syarat &amp; Ketentuan dan Kebijakan Privasi
        </h1>
        <p className="text-[12.5px] text-[var(--mut)] mt-1">
          Program Loyalitas Member — Bento Group Indonesia (Kopi Nuri)
        </p>
      </div>

      <div className="space-y-4">
        {/* Syarat & Ketentuan Program Poin */}
        <section className="bg-[var(--card)] border border-[var(--line)] rounded-[18px] sm:rounded-[20px] p-4 sm:p-5 shadow-xs space-y-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-[10px] bg-[var(--mint)] text-[var(--brand)] flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <h2 className="text-[15px] font-extrabold text-[var(--ink)]">
              1. Syarat &amp; Ketentuan Program Poin
            </h2>
          </div>

          <ul className="space-y-2 text-[13px] text-[var(--ink)] leading-relaxed list-disc pl-5">
            <li>
              <strong>Keanggotaan per Brand:</strong> Akun member, saldo poin,
              level, voucher, dan katalog reward berlaku khusus pada masing-masing
              brand di bawah Bento Group Indonesia dan dapat digunakan di seluruh
              outlet brand tersebut.
            </li>
            <li>
              <strong>Perolehan Poin &amp; Level:</strong> Transaksi di kasir
              memperoleh poin sesuai ketentuan aktif (default Rp10.000 = 5 poin,
              pembulatan ke bawah per kelipatan penuh). Level member (Silver,
              Gold, Platinum) dihitung dari total poin yang pernah diperoleh dan
              tidak turun saat poin ditukar.
            </li>
            <li>
              <strong>Penukaran Reward &amp; Voucher:</strong> Penukaran dilakukan
              di kasir outlet menggunakan kode QR member untuk item satuan, Paket
              1.000 Poin, atau merchandise (selama stok outlet tersedia). Voucher
              yang telah digunakan tidak dapat ditukar kembali.
            </li>
            <li>
              <strong>Koreksi &amp; Pembatalan (Void):</strong> Pengelola outlet
              (Store Manager) berhak melakukan koreksi poin, pembatalan transaksi
              salah input (<em>void</em>), atau pembatalan penukaran dengan alasan
              tercatat pada log audit sistem.
            </li>
          </ul>
        </section>

        {/* Kebijakan Privasi UU PDP */}
        <section className="bg-[var(--card)] border border-[var(--line)] rounded-[18px] sm:rounded-[20px] p-4 sm:p-5 shadow-xs space-y-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-[10px] bg-[var(--mint)] text-[var(--brand)] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <h2 className="text-[15px] font-extrabold text-[var(--ink)]">
              2. Kebijakan Privasi &amp; Perlindungan Data
            </h2>
          </div>

          <ul className="space-y-2 text-[13px] text-[var(--ink)] leading-relaxed list-disc pl-5">
            <li>
              <strong>Data yang Dikumpulkan:</strong> Nama lengkap, nomor
              WhatsApp, alamat email (wajib untuk verifikasi pemulihan kata
              sandi), kategori status (Mahasiswa/Pelajar/Pekerja/Umum), serta
              riwayat transaksi, poin, dan penukaran reward.
            </li>
            <li>
              <strong>Tujuan Penggunaan:</strong> Pengelolaan akun member,
              perhitungan poin dan level, penerbitan voucher, pemulihan kata
              sandi melalui email, serta pengiriman pengingat/ajakan kembali bila
              Anda memberikan persetujuan (<em>opt-in</em>).
            </li>
            <li>
              <strong>Pemrosesan Pihak Ketiga &amp; Lokasi Data:</strong> Aplikasi
              dan basis data dikelola melalui layanan cloud Vercel dan Neon
              (wilayah Singapura). Pengiriman pesan WhatsApp menggunakan layanan
              gateway pihak ketiga dengan nomor khusus brand, dan pengiriman
              kode reset kata sandi menggunakan layanan email transaksional.
            </li>
            <li>
              <strong>Keamanan &amp; Hak Member:</strong> Kata sandi disimpan dalam
              bentuk terenkripsi (hash). Kami tidak menjual atau membagikan data
              pribadi member kepada pihak lain di luar kepentingan operasional
              program loyalitas, sesuai ketentuan perlindungan data pribadi yang
              berlaku (UU PDP).
            </li>
          </ul>
        </section>

        {/* Pengaturan Persetujuan WhatsApp */}
        <section className="bg-[var(--card)] border border-[var(--line)] rounded-[18px] sm:rounded-[20px] p-4 sm:p-5 shadow-xs space-y-2.5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-[10px] bg-[var(--mint)] text-[var(--brand)] flex items-center justify-center shrink-0">
              <MessageCircle className="w-4 h-4" />
            </div>
            <h2 className="text-[15px] font-extrabold text-[var(--ink)]">
              3. Persetujuan Pesan WhatsApp (Opt-In)
            </h2>
          </div>
          <p className="text-[13px] text-[var(--mut)] leading-relaxed">
            Pesan ajakan kembali dan promo WhatsApp hanya dikirim kepada member
            yang menyetujui opsi tersebut. Anda dapat menghentikan pengiriman
            kapan saja dengan membalas <strong>STOP</strong> atau{" "}
            <strong>BERHENTI</strong> pada WhatsApp, atau menonaktifkan saklar
            notifikasi di menu <strong>Profil</strong> portal member.
          </p>
        </section>
      </div>
    </div>
  );
}
