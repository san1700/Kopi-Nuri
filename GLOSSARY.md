# Kopi Nuri Loyalty

Sistem loyalitas pelanggan berbasis QR Code untuk Bento Group Indonesia, yang memisahkan pintu akses pelanggan (Member) dan operasional internal (Staff) serta membatasi poin, level, dan reward per Brand.

## Language

**Brand**:
Entitas merek usaha di bawah Bento Group (misalnya Kopi Nuri Indonesia) yang menjadi batas kepemilikan poin, level, katalog reward, dan profil Member.
_Avoid_: Outlet, Cabang, Toko

**Outlet**:
Lokasi fisik tempat Member bertransaksi dan menukar voucher di bawah satu Brand tertentu.
_Avoid_: Brand, Toko

**Member**:
Pelanggan yang terdaftar pada satu Brand untuk mengumpulkan dan menukar poin loyalitas, menggunakan akun Google sebagai identitas masuk portal.
_Avoid_: User, Customer, Akun

**Staff**:
Karyawan internal (General Manager, Store Manager, atau Kasir) yang mengakses portal admin atau kasir menggunakan kredensial internal.
_Avoid_: User, Member

**Penukaran**:
Penyelesaian klaim hadiah dari Voucher Member setelah dipindai dan disetujui (ACC) oleh Kasir atau Store Manager di outlet, yang dapat dibatalkan dengan alasan wajib dan tercatat di AuditLog.
_Avoid_: Klaim tanpa kasir

**Voucher**:
Bukti klaim Reward yang dipilih dan disimpan secara mandiri oleh Member melalui portal Member, mengunci poin saat dibuat dan menunggu pemindaian serta persetujuan Kasir di outlet.
_Avoid_: Kupon, Tiket

**Level Member**:
Tingkatan loyalitas individu Member per Brand (`Silver`, `Gold`, `Platinum`) yang dihitung dari Perolehan Poin.
_Avoid_: Tier, Peringkat Outlet, Tier SM

**Perolehan Poin**:
Akumulasi total poin positif yang pernah dikumpulkan Member sepanjang waktu sebagai penentu Level Member dan peringkat loyalitas.
_Avoid_: Saldo Poin, Total Poin

**Saldo Poin**:
Sisa poin aktif milik Member yang belum ditukar menjadi Voucher atau Penukaran langsung.
_Avoid_: Perolehan Poin, Tier

**Peringkat Outlet**:
Tingkatan kinerja operasional outlet dan Store Manager per bulan (`Putih`, `Silver`, `Gold`) berdasarkan indikator kunjungan ulang Member harian dan penambahan Member baru bulanan.
_Avoid_: Level Member, Level Outlet

**Eskalasi Chat**:
Penerusan satu arah sesi percakapan Member ke WhatsApp Store Manager Outlet terkait karena keluhan operasional atau permintaan langsung Member, terpisah dari gangguan teknis sistem AI.
_Avoid_: Fallback Error AI, Auto-forward Pertanyaan Umum
