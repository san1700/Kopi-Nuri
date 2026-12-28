# Kopi Nuri Loyalty

Sistem loyalitas pelanggan berbasis QR Code dan retensi otomatis multi-brand untuk Bento Group Indonesia, yang memisahkan pintu akses pelanggan (Member) dan operasional internal (Staff) serta membatasi poin, level, dan reward per Brand.

## Language

### Struktur Organisasi & Peran

**Brand**:
Entitas merek usaha di bawah Bento Group (misalnya Kopi Nuri Indonesia) yang menjadi batas kepemilikan poin, level, katalog reward, dan profil Member.
_Avoid_: Outlet, Cabang, Toko

**Outlet**:
Lokasi fisik tempat Member bertransaksi dan menukar reward atau voucher di bawah satu Brand tertentu.
_Avoid_: Brand, Toko

**Staff**:
Karyawan internal (General Manager, Store Manager, atau Kasir) yang mengakses portal admin atau kasir menggunakan kredensial internal.
_Avoid_: User, Member

**General Manager (GM)**:
Pengelola tingkat grup yang memantau kinerja lintas Brand dan Outlet serta menetapkan aturan poin, katalog reward, dan parameter retensi tanpa melakukan transaksi kasir.
_Avoid_: Super admin, admin pusat

**Store Manager (SM)**:
Penanggung jawab satu Outlet yang mengelola Kasir, data Member outlet, Stok Merchandise Outlet, serta koreksi poin dan pembatalan Penukaran di outletnya.
_Avoid_: Admin cabang, kepala toko

**Kasir**:
Staff operasional satu Outlet yang memindai identitas Member, mencatat transaksi belanja, dan memproses Penukaran pada shift berjalan.
_Avoid_: Pelayan, operator

### Keanggotaan, Poin, & Retensi

**Member**:
Pelanggan yang terdaftar pada satu Brand untuk mengumpulkan dan menukar poin loyalitas, menggunakan akun Google sebagai identitas masuk portal.
_Avoid_: User, Customer, Akun

**Buku Besar Poin**:
Catatan mutasi poin yang hanya boleh ditambah (*append-only*) dan menjadi satu-satunya sumber perhitungan Saldo Poin maupun Perolehan Poin Member.
_Avoid_: Tabel saldo, histori poin

**Perolehan Poin**:
Akumulasi total poin positif yang pernah dikumpulkan Member sepanjang waktu sebagai penentu Level Member dan peringkat loyalitas.
_Avoid_: Saldo Poin, Total Poin

**Saldo Poin**:
Sisa poin aktif milik Member yang belum ditukar menjadi Voucher atau Penukaran langsung.
_Avoid_: Perolehan Poin, Tier

**Level Member**:
Tingkatan loyalitas individu Member per Brand (`Silver`, `Gold`, `Platinum`) yang dihitung dari Perolehan Poin dan tidak turun saat poin ditukar.
_Avoid_: Tier, Peringkat Outlet, Tier SM

**Penukaran**:
Penyelesaian klaim hadiah oleh Member setelah diproses atau disetujui (ACC) oleh Kasir atau Store Manager di Outlet, yang dapat dibatalkan dengan alasan wajib dan tercatat di log audit.
_Avoid_: Klaim tanpa kasir

**Voucher**:
Bukti klaim Reward yang dipilih dan disimpan secara mandiri oleh Member melalui portal Member, mengunci poin saat dibuat dan menunggu pemindaian serta persetujuan Kasir di Outlet.
_Avoid_: Kupon, Tiket

**Stok Merchandise Outlet**:
Persediaan fisik hadiah kategori merchandise yang dimiliki dan dikelola secara terpisah di masing-masing Outlet.
_Avoid_: Stok pusat, stok katalog

**Peringkat Outlet**:
Tingkatan kinerja operasional Outlet dan Store Manager per bulan (`Putih`, `Silver`, `Gold`) berdasarkan indikator kunjungan ulang Member harian dan penambahan Member baru bulanan.
_Avoid_: Level Member, Level Outlet

**Pesan Ajakan Kembali**:
Pesan retensi WhatsApp terjadwal bagi Member yang memberi persetujuan (*opt-in*) dan belum bertransaksi kembali melampaui batas hari tidak berkunjung Brand.
_Avoid_: Blast promo, spam WA, broadcast massal

**Eskalasi Chat**:
Penerusan satu arah sesi percakapan Member ke WhatsApp Store Manager Outlet terkait karena keluhan operasional atau permintaan langsung Member, terpisah dari gangguan teknis sistem AI.
_Avoid_: Fallback Error AI, Auto-forward Pertanyaan Umum

### Klasifikasi Data

**Data Master & Konfigurasi**:
Struktur dan aturan bisnis dasar sistem yang mencakup daftar Brand, Outlet, aturan perhitungan poin dan Level Member, katalog reward, serta pengaturan saluran Pesan Ajakan Kembali.
_Avoid_: Semua data, data sistem

**Data Operasional**:
Seluruh rekaman aktivitas berjalan yang mencakup profil Member, transaksi belanja, mutasi Buku Besar Poin, Penukaran dan Voucher, percakapan bantuan Member, log pengiriman pesan, percobaan login, kode OTP, dan log audit.
_Avoid_: Semua data, data transaksi saja
