import assert from "node:assert/strict";
import prisma from "../src/lib/prisma";
import { completeMemberOnboarding } from "../src/lib/member-onboarding";
import { maskEmailAddress } from "../src/lib/email";

async function main() {
  console.log("=== Pengujian Ticket 02: Onboarding Member & Cek Nomor WA Bentrok ===");

  const brandA = await prisma.brand.findFirst({
    where: {
      isActive: true,
      branches: { some: { isActive: true } },
    },
    orderBy: { createdAt: "asc" },
    include: {
      branches: {
        where: { isActive: true },
        orderBy: { name: "asc" },
      },
    },
  });

  assert(brandA, "Harus ada minimal 1 Brand aktif dengan outlet aktif");
  assert(
    brandA.branches.length >= 1,
    "Brand A harus memiliki minimal 1 outlet aktif"
  );

  const createdMemberIds: string[] = [];
  const createdBranchIds: string[] = [];
  const createdBrandIds: string[] = [];

  try {
    const suffix = Date.now();
    const rawPhoneA = `0819${String(suffix).slice(-8)}`;
    const expectedNormalizedPhoneA = `62819${String(suffix).slice(-8)}`;
    const emailA = `onboard.a.${suffix}@example.com`;
    const emailOtherSameBrand = `onboard.other.${suffix}@example.com`;

    // 1. Sukses onboarding di Brand A (single active branch -> auto-select)
    const resA = await completeMemberOnboarding({
      brandId: brandA.id,
      email: `  ${emailA.toUpperCase()}  `,
      name: "Budi Santoso",
      phone: rawPhoneA,
      segment: "MAHASISWA",
      // branchId sengaja dikosongkan jika brandA hanya punya 1 outlet aktif
      branchId:
        brandA.branches.length === 1 ? undefined : brandA.branches[0].id,
      acceptedTerms: true,
      waOptIn: true,
    });

    assert.equal(resA.success, true, `Onboarding A gagal: ${!resA.success ? resA.error : ""}`);
    createdMemberIds.push(resA.member.id);
    assert.match(resA.member.code, /^MBR-\d{6}$/);
    assert.equal(resA.member.brandId, brandA.id);
    assert.equal(resA.member.branchId, brandA.branches[0].id);
    assert.equal(resA.bonusPoints, 10);

    // Verifikasi Member & PointLedger BONUS tersimpan atomik
    const dbMemberA = await prisma.member.findUnique({
      where: { id: resA.member.id },
      include: { ledger: true },
    });
    assert(dbMemberA, "Member A harus tersimpan di DB");
    assert.equal(dbMemberA.email, emailA);
    assert.equal(dbMemberA.phone, expectedNormalizedPhoneA);
    assert.equal(dbMemberA.pinHash, null);
    assert.equal(dbMemberA.source, "SELF");
    assert.equal(dbMemberA.segment, "MAHASISWA");
    assert.equal(dbMemberA.waOptIn, true);
    assert(dbMemberA.waOptInAt instanceof Date);
    assert(dbMemberA.termsAcceptedAt instanceof Date);
    assert.equal(dbMemberA.ledger.length, 1);
    assert.equal(dbMemberA.ledger[0].type, "BONUS");
    assert.equal(dbMemberA.ledger[0].points, 10);

    // 2. Tolak nomor WA bentrok di Brand yang sama dengan email ter-masking
    const conflictRes = await completeMemberOnboarding({
      brandId: brandA.id,
      email: emailOtherSameBrand,
      name: "Orang Lain",
      phone: rawPhoneA,
      segment: "PEKERJA",
      branchId:
        brandA.branches.length === 1 ? undefined : brandA.branches[0].id,
      acceptedTerms: true,
      waOptIn: false,
    });

    assert.equal(conflictRes.success, false);
    assert(
      conflictRes.error.includes(maskEmailAddress(emailA)),
      `Pesan error harus menyertakan email ter-masking (${maskEmailAddress(emailA)}), aktual: ${conflictRes.error}`
    );
    assert(
      conflictRes.error.includes("Nomor WA ini sudah terdaftar dengan akun lain"),
      `Pesan error bentrok tidak sesuai: ${conflictRes.error}`
    );

    // Pastikan tidak ada member duplikat terbuat
    const shouldNotExist = await prisma.member.findUnique({
      where: { brandId_email: { brandId: brandA.id, email: emailOtherSameBrand } },
    });
    assert.equal(shouldNotExist, null);

    // 3. Boleh memakai nomor WA & email yang sama di Brand berbeda (multi-brand) + uji >1 outlet aktif
    const tempBrandB = await prisma.brand.create({
      data: {
        slug: `test-brand-${suffix}`,
        name: `Test Brand ${suffix}`,
        primaryColor: "#1F5C2E",
        isActive: true,
      },
    });
    createdBrandIds.push(tempBrandB.id);

    const tempBranchB1 = await prisma.branch.create({
      data: {
        brandId: tempBrandB.id,
        slug: `test-branch-1-${suffix}`,
        name: `Outlet Test 1 ${suffix}`,
        isActive: true,
      },
    });
    createdBranchIds.push(tempBranchB1.id);

    const tempBranchB2 = await prisma.branch.create({
      data: {
        brandId: tempBrandB.id,
        slug: `test-branch-2-${suffix}`,
        name: `Outlet Test 2 ${suffix}`,
        isActive: true,
      },
    });
    createdBranchIds.push(tempBranchB2.id);

    // Jika >1 outlet aktif dan branchId kosong -> harus ditolak
    const missingBranchRes = await completeMemberOnboarding({
      brandId: tempBrandB.id,
      email: emailA,
      name: "Budi Brand B",
      phone: rawPhoneA,
      segment: "UMUM",
      acceptedTerms: true,
      waOptIn: false,
    });
    assert.equal(missingBranchRes.success, false);

    // Dengan branchId valid -> sukses
    const resB = await completeMemberOnboarding({
      brandId: tempBrandB.id,
      email: emailA,
      name: "Budi Brand B",
      phone: rawPhoneA,
      segment: "UMUM",
      branchId: tempBranchB2.id,
      acceptedTerms: true,
      waOptIn: false,
    });
    assert.equal(resB.success, true, `Onboarding Brand B gagal: ${!resB.success ? resB.error : ""}`);
    createdMemberIds.push(resB.member.id);
    assert.equal(resB.member.brandId, tempBrandB.id);
    assert.equal(resB.member.branchId, tempBranchB2.id);
    assert.equal(resB.bonusPoints, 10);

    // 4. Double-submit / email sudah terdaftar di Brand yang sama -> idempoten (tidak membuat duplikat)
    const doubleSubmitRes = await completeMemberOnboarding({
      brandId: brandA.id,
      email: emailA,
      name: "Budi Santoso",
      phone: rawPhoneA,
      segment: "MAHASISWA",
      branchId:
        brandA.branches.length === 1 ? undefined : brandA.branches[0].id,
      acceptedTerms: true,
      waOptIn: true,
    });
    assert.equal(doubleSubmitRes.success, true);
    assert.equal(doubleSubmitRes.member.id, resA.member.id);

    console.log("Semua pengujian Ticket 02 lolos!");
  } finally {
    if (createdMemberIds.length > 0) {
      await prisma.pointLedger.deleteMany({
        where: { memberId: { in: createdMemberIds } },
      });
      await prisma.member.deleteMany({
        where: { id: { in: createdMemberIds } },
      });
    }
    if (createdBranchIds.length > 0) {
      await prisma.branch.deleteMany({
        where: { id: { in: createdBranchIds } },
      });
    }
    if (createdBrandIds.length > 0) {
      await prisma.brand.deleteMany({
        where: { id: { in: createdBrandIds } },
      });
    }
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("Pengujian gagal:", err);
  process.exit(1);
});
