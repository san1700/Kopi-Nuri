import assert from "node:assert/strict";
import prisma from "../src/lib/prisma";
import {
  updateMemberProfileForMember,
  createMemberBySM,
  updateMemberBySM,
} from "../src/lib/member-service";
import type { AuthenticatedStaff } from "../src/lib/auth-guard";

async function main() {
  console.log("=== Pengujian Ticket 04: Profil Member & Input SM ===");

  const brands = await prisma.brand.findMany({
    take: 2,
    orderBy: { createdAt: "asc" },
    include: {
      branches: {
        take: 1,
        orderBy: { createdAt: "asc" },
      },
    },
  });

  assert(brands.length >= 1, "Minimal 1 Brand harus tersedia");
  const brandA = brands[0];
  assert(brandA.branches.length >= 1, "Brand A harus memiliki minimal 1 outlet");
  const branchA = brandA.branches[0];

  const createdMemberIds: string[] = [];
  const createdUserIds: string[] = [];

  try {
    const suffix = Date.now();
    const originalEmail = `profil.asli.${suffix}@gmail.com`;
    const originalPhone = `62851${String(suffix).slice(-8)}`;
    const newPhone = `62852${String(suffix).slice(-8)}`;

    const memberA = await prisma.member.create({
      data: {
        brandId: brandA.id,
        branchId: branchA.id,
        code: `TST-PROF-A-${suffix}`,
        name: "Member Awal",
        phone: originalPhone,
        email: originalEmail,
        segment: "UMUM",
        waOptIn: false,
        source: "SELF",
        isActive: true,
        termsAcceptedAt: new Date(),
      },
    });
    createdMemberIds.push(memberA.id);

    // Slice 1: Update profil mengupdate name, phone, segment, waOptIn,
    // namun email tetap terkunci meskipun client mengirim email berbeda
    const payloadWithEmail = {
      name: "Member Diperbarui",
      phone: `0${newPhone.slice(2)}`, // format 08... harus dinormalisasi ke 628...
      segment: "MAHASISWA",
      waOptIn: true,
      email: `attacker.${suffix}@gmail.com`,
    };
    const updateRes = await updateMemberProfileForMember(
      memberA.id,
      payloadWithEmail
    );

    assert.equal(updateRes.success, true, "Update profil harus berhasil");

    const updatedA = await prisma.member.findUniqueOrThrow({
      where: { id: memberA.id },
    });
    assert.equal(updatedA.name, "Member Diperbarui");
    assert.equal(updatedA.phone, newPhone);
    assert.equal(updatedA.segment, "MAHASISWA");
    assert.equal(updatedA.waOptIn, true);
    assert.ok(updatedA.waOptInAt !== null, "waOptInAt harus terisi saat opt-in aktif");
    assert.equal(
      updatedA.email,
      originalEmail,
      "Email member tidak boleh berubah meskipun client mengirim email baru"
    );

    // Slice 2: Update profil menolak nomor HP yang sudah dipakai member lain di Brand yang sama
    const memberBPhone = `62853${String(suffix).slice(-8)}`;
    const memberB = await prisma.member.create({
      data: {
        brandId: brandA.id,
        branchId: branchA.id,
        code: `TST-PROF-B-${suffix}`,
        name: "Member Lain",
        phone: memberBPhone,
        email: `profil.lain.${suffix}@gmail.com`,
        segment: "PEKERJA",
        waOptIn: false,
        source: "SELF",
        isActive: true,
        termsAcceptedAt: new Date(),
      },
    });
    createdMemberIds.push(memberB.id);

    const dupPhoneRes = await updateMemberProfileForMember(memberA.id, {
      name: "Member Diperbarui",
      phone: memberBPhone,
      segment: "MAHASISWA",
      waOptIn: true,
    });
    assert.equal(
      dupPhoneRes.success,
      false,
      "Update profil dengan nomor HP milik member lain di Brand yang sama harus ditolak"
    );

    // Menyimpan ulang dengan nomor HP milik sendiri harus tetap berhasil
    const samePhoneRes = await updateMemberProfileForMember(memberA.id, {
      name: "Member Tetap",
      phone: newPhone,
      segment: "PEKERJA",
      waOptIn: false,
    });
    assert.equal(samePhoneRes.success, true, "Menyimpan nomor HP milik sendiri harus berhasil");

    // Slice 2b: Validasi Zod menolak nama terlalu pendek, nomor HP tidak valid, dan segment tidak valid
    const badNameRes = await updateMemberProfileForMember(memberA.id, {
      name: "A",
      phone: newPhone,
      segment: "PEKERJA",
      waOptIn: false,
    });
    assert.equal(badNameRes.success, false, "Nama < 2 karakter harus ditolak");

    const badPhoneRes = await updateMemberProfileForMember(memberA.id, {
      name: "Member Valid",
      phone: "123",
      segment: "PEKERJA",
      waOptIn: false,
    });
    assert.equal(badPhoneRes.success, false, "Nomor HP < 8 digit harus ditolak");

    const badSegmentRes = await updateMemberProfileForMember(memberA.id, {
      name: "Member Valid",
      phone: newPhone,
      segment: "INVALID_SEGMENT",
      waOptIn: false,
    });
    assert.equal(badSegmentRes.success, false, "Segment tidak valid harus ditolak");

    // Slice 3: SM createMember & updateMember wajib email Google valid dan menolak duplikat (brandId, email)
    const tempSm = await prisma.user.create({
      data: {
        name: "Test SM Ticket 04",
        username: `test_sm_t04_${suffix}`,
        passwordHash: "dummy-hash",
        role: "SM",
        brandId: brandA.id,
        branchId: branchA.id,
      },
    });
    createdUserIds.push(tempSm.id);

    const smUser: AuthenticatedStaff = {
      id: tempSm.id,
      name: tempSm.name,
      role: "SM",
      brandId: brandA.id,
      branchId: branchA.id,
      brandName: brandA.name,
      branchName: branchA.name,
    };

    // 3a. Email kosong / tidak valid ditolak
    await assert.rejects(
      () =>
        createMemberBySM(smUser, {
          name: "Member Tanpa Email",
          phone: `62854${String(suffix).slice(-8)}`,
          email: "",
          waOptIn: false,
        }),
      /Email Google wajib diisi|wajib/i
    );

    await assert.rejects(
      () =>
        createMemberBySM(smUser, {
          name: "Member Email Salah",
          phone: `62854${String(suffix).slice(-8)}`,
          email: "bukan-email",
          waOptIn: false,
        }),
      /Format email/i
    );

    // 3b. Pendaftaran valid oleh SM berhasil dan menyimpan email lowercase
    const smEmail = `Sm.Member.${suffix}@gmail.com`;
    const smPhone = `62855${String(suffix).slice(-8)}`;
    const smCreated = await createMemberBySM(smUser, {
      name: "Member Input SM",
      phone: smPhone,
      email: smEmail,
      waOptIn: true,
    });
    assert.equal(smCreated.success, true);
    createdMemberIds.push(smCreated.member.id);
    assert.equal(smCreated.member.email, smEmail.toLowerCase());

    // 3c. Duplikat (brandId, email) pada createMemberBySM ditolak dengan pesan Bahasa Indonesia yang jelas
    await assert.rejects(
      () =>
        createMemberBySM(smUser, {
          name: "Member Duplikat Email",
          phone: `62856${String(suffix).slice(-8)}`,
          email: smEmail.toUpperCase(),
          waOptIn: false,
        }),
      /sudah terdaftar/i
    );

    // 3d. Duplikat (brandId, email) pada updateMemberBySM (milik member lain) ditolak
    await assert.rejects(
      () =>
        updateMemberBySM(smUser, memberB.id, {
          name: memberB.name,
          phone: memberBPhone,
          email: smEmail.toLowerCase(),
          waOptIn: false,
        }),
      /sudah terdaftar|digunakan/i
    );

    // 3e. Update member milik sendiri dengan email yang sama tetap berhasil
    const smUpdated = await updateMemberBySM(smUser, smCreated.member.id, {
      name: "Member Input SM Diedit",
      phone: smPhone,
      email: smEmail.toUpperCase(),
      waOptIn: false,
    });
    assert.equal(smUpdated.success, true);
    assert.equal(smUpdated.member.email, smEmail.toLowerCase());

    console.log("Semua pengujian Ticket 04 lolos!");
  } finally {
    if (createdMemberIds.length > 0) {
      await prisma.pointLedger.deleteMany({
        where: { memberId: { in: createdMemberIds } },
      });
      await prisma.member.deleteMany({
        where: { id: { in: createdMemberIds } },
      });
    }
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("Pengujian gagal:", err);
  process.exit(1);
});
