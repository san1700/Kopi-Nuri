import { NextRequest, NextResponse } from "next/server";
import { setMemberSession } from "@/lib/member-auth";
import prisma from "@/lib/prisma";

/**
 * SEMENTARA: masuk ke portal member tanpa Google, untuk mengerjakan tampilannya.
 * Hanya hidup di `next dev` pada komputer sendiri; di produksi selalu 404 (lihat ADR 0001).
 *
 *   /api/member/auth/dev               member yang terakhir mendaftar; belum ada = Lengkapi Profil
 *   /api/member/auth/dev?code=MBR-...  member tertentu
 *   /api/member/auth/dev?baru=1        pelanggan baru, membuka Lengkapi Profil
 */
export async function GET(req: NextRequest) {
  const host = (req.headers.get("host") ?? "").replace(/:\d+$/, "");
  if (process.env.NODE_ENV !== "development" || !["localhost", "127.0.0.1"].includes(host)) {
    return new NextResponse(null, { status: 404 });
  }

  const params = req.nextUrl.searchParams;
  const go = (path: string) =>
    NextResponse.redirect(new URL(path, `http://${req.headers.get("host")}`));

  const brandId = params.get("brandId") || undefined;
  const code = params.get("code") || undefined;
  const member = params.has("baru")
    ? null
    : await prisma.member.findFirst({
        where: { isActive: true, brandId, code },
        orderBy: { createdAt: "desc" },
        select: { id: true, code: true, brandId: true, branchId: true, tokenVersion: true },
      });
  if (!member) {
    const brand = await prisma.brand.findFirst({
      where: { id: brandId, isActive: true },
      select: { id: true },
    });
    if (!brand) return go("/member/login?error=brand_unavailable");
    await setMemberSession({
      status: "onboarding",
      brandId: brand.id,
      email: "tanpa-google@localhost.test",
      name: "",
    });
    return go("/member/lengkapi-profil");
  }

  await setMemberSession({
    status: "active",
    memberId: member.id,
    memberCode: member.code,
    brandId: member.brandId,
    branchId: member.branchId,
    tokenVersion: member.tokenVersion,
  });
  return go("/member/beranda");
}
