-- Tambah enum MemberSegment (Mahasiswa, Pelajar, Pekerja, Umum) dan kolom opsional segment pada Member
CREATE TYPE "MemberSegment" AS ENUM ('MAHASISWA', 'PELAJAR', 'PEKERJA', 'UMUM');

ALTER TABLE "Member"
ADD COLUMN "segment" "MemberSegment";
