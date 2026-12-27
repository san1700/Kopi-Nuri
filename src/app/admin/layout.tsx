import { requireVerifiedStaffPageSession } from "@/lib/auth-guard";
import prisma from "@/lib/prisma";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { Providers } from "@/components/providers";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Manajemen — Bento Group Loyalty",
};

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const staff = await requireVerifiedStaffPageSession();

  if (staff.role !== "GM" && staff.role !== "SM") {
    redirect("/kasir");
  }

  // GM memilih Brand dan Outlet di atas semua halaman; SM terikat ke outletnya sendiri
  let gmScope = null;
  if (staff.role === "GM") {
    const orderBy = [{ isActive: "desc" as const }, { name: "asc" as const }];
    const [brands, outlets] = await Promise.all([
      prisma.brand.findMany({
        orderBy,
        select: { id: true, name: true, isActive: true, logoUrl: true, primaryColor: true },
      }),
      prisma.branch.findMany({
        orderBy,
        select: { id: true, name: true, isActive: true, brandId: true },
      }),
    ]);
    gmScope = { brands, outlets };
  }

  return (
    <Providers>
      <AppShell role={staff.role} gmScope={gmScope}>{children}</AppShell>
    </Providers>
  );
}
