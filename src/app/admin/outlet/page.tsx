import { redirect } from "next/navigation";
import { BrandOutletClient } from "@/components/admin/brand-outlet-client";
import { getVerifiedStaffSession } from "@/lib/auth-guard";
import { BRAND_USAGE, OUTLET_USAGE, isUnused } from "@/lib/brand-outlet";
import prisma from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function AdminOutletPage() {
  const staff = await getVerifiedStaffSession();
  if (!staff || staff.role !== "GM") {
    redirect("/admin");
  }

  const [brands, outlets] = await Promise.all([
    prisma.brand.findMany({
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        logoUrl: true,
        primaryColor: true,
        isActive: true,
        branches: { select: { isActive: true } },
        _count: { select: BRAND_USAGE },
      },
    }),
    prisma.branch.findMany({
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        address: true,
        brandId: true,
        isActive: true,
        smPhone: true,
        brand: { select: { name: true, isActive: true } },
        _count: { select: OUTLET_USAGE },
      },
    }),
  ]);

  return (
    <BrandOutletClient
      brands={brands.map(({ _count, branches, ...brand }) => ({
        ...brand,
        outletCount: branches.length,
        activeOutletCount: branches.filter((o) => o.isActive).length,
        memberCount: _count.members,
        staffCount: _count.users,
        rewardCount: _count.rewards,
        canDelete: isUnused(_count),
      }))}
      outlets={outlets.map(({ _count, ...outlet }) => ({
        ...outlet,
        memberCount: _count.members,
        staffCount: _count.users,
        canDelete: isUnused(_count),
      }))}
    />
  );
}
