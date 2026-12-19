import { PrismaClient, Role } from "@prisma/client";
import { hash } from "bcryptjs";
import {
  ensureBrandsOutletsAndSettings,
  ensureOfficialKopiNuriRewards,
} from "./brand-outlet-data";

const prisma = new PrismaClient();

async function main() {
  const smUsername = (process.env.SM_USERNAME || process.env.ADMIN_USERNAME || "admin")
    .trim()
    .toLowerCase();
  const smPassword = process.env.SM_PASSWORD || process.env.ADMIN_PASSWORD;
  const cashierUsername = (process.env.CASHIER_USERNAME || "kasir")
    .trim()
    .toLowerCase();
  const cashierPassword = process.env.CASHIER_PASSWORD;
  const gmUsername = (process.env.GM_USERNAME || "gm").trim().toLowerCase();
  const gmPassword = process.env.GM_PASSWORD;

  if (!smPassword || smPassword.length < 8 || smPassword === "admin123") {
    throw new Error(
      "SM_PASSWORD (atau ADMIN_PASSWORD) wajib diisi di environment (minimal 8 karakter, bukan password default)."
    );
  }

  if (cashierPassword && (cashierPassword.length < 8 || cashierPassword === "kasir123")) {
    throw new Error(
      "CASHIER_PASSWORD minimal 8 karakter dan tidak boleh memakai password default."
    );
  }

  if (gmPassword && gmPassword.length < 8) {
    throw new Error("GM_PASSWORD minimal 8 karakter.");
  }

  // 1. Seed 5 Brand + 16 Outlet + Setting default per brand (idempoten, tidak menimpa setting eksisting)
  const { brandMap, outletMap } = await ensureBrandsOutletsAndSettings(prisma, {
    overwriteSettings: false,
  });
  const kopiNuri = brandMap.get("kopi-nuri-indonesia")!;
  const concatBranch = outletMap.get("kopi-nuri-concat")!;

  // 2. Akun SM Kopi Nuri Concat produksi (idempoten)
  const existingSm = await prisma.user.findUnique({
    where: { username: smUsername },
  });
  if (!existingSm) {
    await prisma.user.create({
      data: {
        name: "SM Kopi Nuri Concat",
        username: smUsername,
        passwordHash: await hash(smPassword, 12),
        role: Role.SM,
        isActive: true,
        brandId: kopiNuri.id,
        branchId: concatBranch.id,
      },
    });
  }

  // 3. Akun CASHIER produksi (opsional)
  if (cashierPassword) {
    const existingCashier = await prisma.user.findUnique({
      where: { username: cashierUsername },
    });
    if (!existingCashier) {
      await prisma.user.create({
        data: {
          name: "Kasir Kopi Nuri Concat",
          username: cashierUsername,
          passwordHash: await hash(cashierPassword, 12),
          role: Role.CASHIER,
          isActive: true,
          brandId: kopiNuri.id,
          branchId: concatBranch.id,
        },
      });
    }
  }

  // 4. Akun GM produksi (opsional jika GM_PASSWORD diisi)
  if (gmPassword) {
    const existingGm = await prisma.user.findUnique({
      where: { username: gmUsername },
    });
    if (!existingGm) {
      await prisma.user.create({
        data: {
          name: "General Manager Bento Group",
          username: gmUsername,
          passwordHash: await hash(gmPassword, 12),
          role: Role.GM,
          isActive: true,
          brandId: null,
          branchId: null,
        },
      });
    }
  }

  // 5. Katalog 18 reward resmi khusus Kopi Nuri Indonesia (paket poin 100 / 500 / 1000)
  await ensureOfficialKopiNuriRewards(prisma, kopiNuri.id);

  console.log("Seed produksi selesai: 5 Brand, 16 Outlet, Staf, Setting, dan Katalog Kopi Nuri siap.");
}

main()
  .catch((err) => {
    console.error("Seed produksi gagal:", err.message);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
