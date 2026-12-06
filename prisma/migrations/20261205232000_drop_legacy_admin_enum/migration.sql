-- Migrasi C: Bersihkan nilai enum lama 'ADMIN' dari Role dan MemberSource
-- agar PostgreSQL enum persis sama dengan prisma/schema.prisma (GM, SM, CASHIER).

ALTER TYPE "Role" RENAME TO "Role_old";
CREATE TYPE "Role" AS ENUM ('GM', 'SM', 'CASHIER');
ALTER TABLE "User" ALTER COLUMN "role" TYPE "Role" USING ("role"::text::"Role");
DROP TYPE "Role_old";

ALTER TYPE "MemberSource" RENAME TO "MemberSource_old";
CREATE TYPE "MemberSource" AS ENUM ('SM', 'SELF');
ALTER TABLE "Member" ALTER COLUMN "source" DROP DEFAULT;
ALTER TABLE "Member" ALTER COLUMN "source" TYPE "MemberSource" USING ("source"::text::"MemberSource");
ALTER TABLE "Member" ALTER COLUMN "source" SET DEFAULT 'SM';
DROP TYPE "MemberSource_old";
