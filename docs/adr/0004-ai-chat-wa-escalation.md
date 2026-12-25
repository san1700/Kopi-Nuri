# Chat Masukan Member dengan AI dan Eskalasi Satu Arah ke WhatsApp SM Outlet

## Status

accepted

## Context

Member membutuhkan menu chat untuk mengirim saran, kritik, dan masukan dengan jawaban instan oleh AI, serta eskalasi ke Store Manager (SM) outlet ketika AI tidak mampu menjawab. Dibutuhkan keputusan arsitektur untuk cara SM berkomunikasi dengan Member setelah eskalasi terjadi.

## Decision

Pesan Member diproses oleh Gemini API menggunakan konteks pengetahuan lengkap alur sistem loyalitas (QR Member, aturan poin dari `Setting`, `Voucher` mandiri & `Penukaran`, Paket 1.000 Poin, status stok merchandise `Outlet`, daftar `Outlet` aktif `Brand`, dan fungsi tab portal Member) serta profil ringkas Member (nama, `Level Member`, dan `Saldo Poin` saja). Apabila AI menilai terdapat keluhan/insiden operasional nyata atau Member meminta bicara langsung dengan manusia, atau Member menekan tombol manual eskalasi, sistem melakukan **Eskalasi Chat** satu arah melalui WAGateway ke nomor WhatsApp SM outlet (`Branch.smPhone`) berisi nama Member, ringkasan percakapan (tanpa pesan gangguan teknis AI), dan tautan `wa.me/<nomor>?text=...` yang telah diisi draf pesan pembuka berbasis topik percakapan Member (atau draf pembuka umum bila Member belum mengirim pesan) agar SM dapat langsung menghubungi Member di WhatsApp tanpa menyusun diksi dari awal.

Batas konteks dan eskalasi ditetapkan sebagai berikut:
- **Batas privasi konteks LLM**: Riwayat transaksi, daftar `Voucher` aktif, dan `Perolehan Poin` tidak dikirim ke prompt LLM; untuk detail pribadi tersebut AI mengarahkan Member ke tab **Beranda**, **Reward**, atau **Riwayat**.
- **Eskalasi selektif**: Pertanyaan aturan sistem (misal pembulatan poin, poin terkunci karena `Voucher`, atau cara naik level) dijawab oleh AI tanpa eskalasi; pertanyaan di luar data sistem (harga menu kafe, jam buka outlet) dijawab jujur dengan saran tombol manual **"Hubungi SM Outlet"** tanpa auto-eskalasi.
- **Isolasi gangguan teknis AI**: Kegagalan panggilan Gemini API (timeout, HTTP error, rate limit) tidak memicu eskalasi WA ke SM dan menjaga sesi tetap `OPEN`; jika `GEMINI_API_KEY` belum dikonfigurasi, sistem memakai fallback FAQ lokal berbasis data `Brand`/`Outlet`/`Setting`/`Reward`.

## Considered Options

- **Jembatan chat dua arah via webhook WhatsApp**: Ditolak karena menambah kompleksitas sinkronisasi sesi pesan masuk dari berbagai nomor SM pribadi/outlet ke dalam portal Member, sementara alur operasional cukup dengan SM menghubungi Member langsung via WhatsApp.
- **Menyuplai seluruh riwayat transaksi & daftar Voucher Member ke prompt LLM**: Ditolak demi menjaga privasi data mutasi Member dan efisiensi ukuran prompt, karena Member sudah dapat melihat detailnya di tab **Beranda**, **Reward**, dan **Riwayat**.
- **Auto-eskalasi ke WhatsApp SM saat API AI gagal atau AI tidak tahu jawaban**: Ditolak karena menyebabkan spam notifikasi ke SM dan mengunci sesi untuk pertanyaan sederhana maupun gangguan teknis sementara.

## Consequences

- Model `Branch` memerlukan kolom nomor WhatsApp SM (`smPhone`) yang dikonfigurasi oleh GM.
- Balasan lanjutan SM terjadi di aplikasi WhatsApp di luar portal Member dan tidak ditarik balik ke riwayat chat portal.
- UI `/member/chat` tetap terbuka (`OPEN`) saat terjadi gangguan teknis AI atau pertanyaan di luar cakupan data sistem, sehingga Member dapat mencoba ulang atau memilih eskalasi manual secara sadar.
