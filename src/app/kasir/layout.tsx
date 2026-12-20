import { requireVerifiedStaffPageSession } from "@/lib/auth-guard";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { Providers } from "@/components/providers";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Kasir — Kopi Nuri",
};

export default async function KasirLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const staff = await requireVerifiedStaffPageSession();

  if (staff.role === "GM") {
    redirect("/admin");
  }
  if (staff.role !== "SM" && staff.role !== "CASHIER") {
    redirect("/login");
  }

  return (
    <Providers>
      <AppShell role={staff.role}>{children}</AppShell>
    </Providers>
  );
}
