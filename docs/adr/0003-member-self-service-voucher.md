# Voucher Mandiri Member dengan Pemotongan Poin di Awal dan Validasi Kasir

## Status

accepted (supersedes ADR-0002)

## Context

Keputusan pada ADR-0002 menghapus alur voucher mandiri dan mewajibkan penukaran 1 langkah di meja kasir. Dalam operasional aktual, pelanggan membutuhkan kemampuan memilih dan menyimpan hadiah sendiri dari portal Member menjadi Voucher sebelum tiba di kasir, sehingga di meja kasir pelanggan cukup menunjukkan Voucher untuk dipindai dan disetujui (ACC) oleh Kasir.

## Decision

Member dapat memilih Reward di portal Member dan menyimpannya menjadi **Voucher** berstatus `UNUSED`. Saat Voucher dibuat, poin Member langsung dipotong/dikunci pada `PointLedger` agar satu saldo tidak dapat digandakan menjadi beberapa Voucher sekaligus; pembatalan atau kedaluwarsa Voucher mengembalikan poin secara otomatis. Di outlet, Kasir memindai Voucher tersebut, sistem memvalidasi keabsahan serta ketersediaan stok merchandise outlet tujuan, dan Kasir menekan ACC untuk mengubah status menjadi `USED` serta mengurangi stok outlet. Penukaran langsung 1 langkah di `/kasir/tukar` tetap dipertahankan sebagai jalur cadangan bila Member belum membuat Voucher.

## Considered Options

- **Potong poin baru saat Kasir ACC**: Ditolak sementara karena membutuhkan reservasi poin terpisah di luar ledger untuk mencegah pembuatan banyak Voucher `UNUSED` melebihi saldo.
- **Pertahankan tanpa Voucher (ADR-0002)**: Ditolak karena pengguna meminta pelanggan bisa menyiapkan pilihan hadiahnya sendiri sebelum datang ke kasir.

## Consequences

- `GLOSSARY.md` mengembalikan istilah **Voucher** dan memisahkan maknanya dari **Penukaran**.
- Status `UNUSED` pada `VoucherStatus` kembali aktif digunakan untuk Voucher yang belum dipindai Kasir.
- Validasi stok merchandise outlet dilakukan saat Kasir ACC (dan dapat diberi peringatan ketersediaan saat Member memilih reward).
