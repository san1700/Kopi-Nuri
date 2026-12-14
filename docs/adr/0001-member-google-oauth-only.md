# Autentikasi Member Menggunakan Google OAuth Saja

## Status

accepted

## Context

Portal Member sebelumnya menggunakan login Nomor HP + PIN serta alur Lupa Sandi. Untuk mempercepat proses pendaftaran dan login pelanggan di kafe tanpa perlu mengingat sandi atau PIN, kita memisahkan mekanisme autentikasi antara Staff dan Member.

## Decision

Member masuk dan mendaftar melalui satu pintu menggunakan **Google OAuth ("Lanjutkan dengan Google")**, sementara **Staff** (`GM`, `SM`, `CASHIER`) tetap menggunakan username dan kata sandi internal. Login Nomor HP + PIN serta halaman Lupa Sandi dihapus. Profil Member tetap terpisah per `Brand` dengan kunci unik `(brandId, email)` dan `(brandId, phone)`, serta pendaftaran awal menggunakan form Lengkapi Profil tanpa OTP WhatsApp.

## Considered Options

- **Google OAuth + cadangan Nomor HP & PIN**: Ditolak agar antarmuka lebih sederhana (1 pintu masuk) dan tidak perlu memelihara alur PIN/Lupa Sandi.
- **Verifikasi OTP WhatsApp saat nomor bentrok**: Ditunda untuk menjaga kecepatan pendaftaran di kasir; bentrokan nomor WA ditangani dengan menolak penggabungan otomatis dan mengarahkan pelanggan ke akun Google asalnya.

## Consequences

- Store Manager wajib mengisi email Google saat mendaftarkan Member secara manual agar Member dapat langsung masuk dengan Google.
- Diperlukan kredensial `GOOGLE_CLIENT_ID` dan `GOOGLE_CLIENT_SECRET` di environment variable.
