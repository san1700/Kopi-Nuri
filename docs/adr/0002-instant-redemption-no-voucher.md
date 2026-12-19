# Penukaran Reward 1 Langkah di Kasir Tanpa Alur Voucher Terpisah

## Status

superseded by ADR-0003

## Context

Sebelumnya, penukaran poin di `/kasir/tukar` menerbitkan voucher berstatus `UNUSED` yang harus divalidasi ulang di `/kasir/voucher` agar menjadi `USED`, serta tampil di tab `/member/voucher`. Karena penukaran poin hanya dilakukan langsung oleh kasir di meja kasir, langkah validasi voucher terpisah memperlambat antrean dan membingungkan operasional.

## Decision

Penukaran poin oleh Kasir atau SM di `/kasir/tukar` wajib melalui dialog konfirmasi terlebih dahulu, lalu langsung disimpan berstatus `USED` (`usedById` dan `usedAt` terisi saat transaksi). Menu dan halaman terpisah `/kasir/voucher` dan `/member/voucher` dihapus dari navigasi dan dialihkan ke `/kasir/tukar` serta `/member/riwayat`. Pembatalan penukaran diperluas agar **Kasir dan SM** di outlet terkait dapat membatalkan penukaran (dengan alasan wajib dan pencatatan `AuditLog`, mengembalikan poin dan stok merch), sementara `GM` tetap baca-saja.

## Considered Options

- **Alur 2 langkah (`UNUSED` → validasi `USED`)**: Ditolak karena tidak ada fitur tukar mandiri dari HP Member, sehingga validasi ulang di kasir menjadi redundan.
- **Pembatalan pasca-penukaran khusus SM saja**: Ditolak agar Kasir di shift aktif bisa langsung membatalkan kesalahan dengan jejak `AuditLog` wajib tanpa menunggu SM.

## Consequences

- Kolom dan enum `VoucherStatus` pada skema database tetap dipertahankan agar tidak merusak data lama maupun riwayat migrasi, namun semua penukaran baru langsung berstatus `USED`.
- `/kasir/riwayat` (atau aksi pembatalan di kasir) perlu menyediakan tombol batal penukaran dengan alasan wajib untuk Kasir dan SM outletnya.
