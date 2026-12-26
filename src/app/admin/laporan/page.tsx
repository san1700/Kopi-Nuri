import { redirect } from "next/navigation";
import prisma from "@/lib/prisma";
import { requireVerifiedStaffPageSession } from "@/lib/auth-guard";
import { toWibDateString } from "@/lib/format";
import { SHIFTS } from "@/lib/laporan";
import { LaporanClient } from "@/components/admin/laporan-client";

export const dynamic = "force-dynamic";

const validDate = (value?: string) =>
  value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value))
    ? value
    : undefined;

export default async function AdminLaporanPage({
  searchParams,
}: {
  searchParams: Promise<{
    from?: string;
    to?: string;
    shift?: string;
    brandId?: string;
    branchId?: string;
  }>;
}) {
  const staff = await requireVerifiedStaffPageSession();
  if (staff.role !== "GM" && staff.role !== "SM") redirect("/kasir");
  const isGM = staff.role === "GM";

  const sp = await searchParams;
  const now = new Date();
  const from = validDate(sp.from) ?? toWibDateString(new Date(now.getTime() - 6 * 86_400_000));
  const to = validDate(sp.to) ?? toWibDateString(now);
  const requestedShifts = sp.shift?.split(",") ?? [];

  const [brands, outlets] = isGM
    ? await Promise.all([
        prisma.brand.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
        prisma.branch.findMany({
          orderBy: { name: "asc" },
          select: { id: true, name: true, brandId: true },
        }),
      ])
    : [[], []];

  return (
    <LaporanClient
      isGM={isGM}
      brands={brands}
      outlets={outlets}
      initial={{
        startDate: from <= to ? from : to,
        endDate: from <= to ? to : from,
        shifts: SHIFTS.filter((s) => requestedShifts.includes(s)),
        brandId: isGM && brands.some((b) => b.id === sp.brandId) ? sp.brandId! : "",
        branchId: isGM && outlets.some((o) => o.id === sp.branchId) ? sp.branchId! : "",
      }}
    />
  );
}
