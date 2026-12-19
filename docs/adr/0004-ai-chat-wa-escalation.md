# Chat Masukan Member dengan AI dan Eskalasi Satu Arah ke WhatsApp SM Outlet

## Status

accepted

## Context

Member membutuhkan menu chat untuk mengirim saran, kritik, dan masukan dengan jawaban instan oleh AI, serta eskalasi ke Store Manager (SM) outlet ketika AI tidak mampu menjawab. Dibutuhkan keputusan arsitektur untuk cara SM berkomunikasi dengan Member setelah eskalasi terjadi.

## Decision

Pesan Member diproses oleh Gemini API menggunakan konteks aturan poin, katalog reward, dan informasi Brand/Outlet. Apabila AI menilai pertanyaan membutuhkan tindak lanjut manusia atau Member memilih eskalasi manual, sistem mengirim notifikasi satu arah melalui WAGateway ke nomor WhatsApp SM outlet (`Branch.smPhone`) berisi nama Member, ringkasan percakapan, dan tautan `wa.me/` Member agar SM langsung melanjutkan percakapan di WhatsApp secara manual.

## Considered Options

- **Jembatan chat dua arah via webhook WhatsApp**: Ditolak karena menambah kompleksitas sinkronisasi sesi pesan masuk dari berbagai nomor SM pribadi/outlet ke dalam portal Member, sementara alur operasional cukup dengan SM menghubungi Member langsung via WhatsApp.

## Consequences

- Model `Branch` memerlukan kolom nomor WhatsApp SM (`smPhone`) yang dikonfigurasi oleh GM.
- Balasan lanjutan SM terjadi di aplikasi WhatsApp di luar portal Member dan tidak ditarik balik ke riwayat chat portal.
