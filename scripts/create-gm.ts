import { PrismaClient } from "@prisma/client";
import { hash } from "bcryptjs";

const prisma = new PrismaClient();

function getArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx === -1 || idx + 1 >= process.argv.length) return undefined;
  return process.argv[idx + 1];
}

async function main() {
  const username = (getArg("--username") || process.env.GM_USERNAME || "gm")
    .trim()
    .toLowerCase();
  const password = getArg("--password") || process.env.GM_PASSWORD;
  const name = (getArg("--name") || process.env.GM_NAME || "General Manager").trim();

  if (!username || username.length < 2) {
    throw new Error("Username GM minimal 2 karakter.");
  }

  if (!password || password.length < 8) {
    throw new Error(
      "Password GM wajib minimal 8 karakter. Contoh: npx tsx scripts/create-gm.ts --username gm --password \"PasswordKuat123!\""
    );
  }

  const passwordHash = await hash(password, 12);

  const existing = await prisma.user.findUnique({ where: { username } });
  if (existing) {
    const updated = await prisma.user.update({
      where: { id: existing.id },
      data: {
        name,
        passwordHash,
        role: "GM",
        brandId: null,
        branchId: null,
        isActive: true,
      },
    });
    console.log(`✅ Akun GM diperbarui: ${updated.username} (${updated.name})`);
  } else {
    const created = await prisma.user.create({
      data: {
        name,
        username,
        passwordHash,
        role: "GM",
        brandId: null,
        branchId: null,
        isActive: true,
      },
    });
    console.log(`✅ Akun GM dibuat: ${created.username} (${created.name})`);
  }
}

main()
  .catch((err) => {
    console.error("❌ Gagal membuat akun GM:", err.message);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
