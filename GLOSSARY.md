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
Transaksi penukaran poin Member dengan produk Reward yang dilakukan di kasir, langsung berstatus selesai saat dikonfirmasi, dan dapat dibatalkan oleh Kasir atau Store Manager outlet terkait dengan alasan wajib.
_Avoid_: Voucher, Klaim terpisah
