import { getVerifiedStaffSession } from "@/lib/auth-guard";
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
  const staff = await getVerifiedStaffSession();

  if (!staff) redirect("/login");
  if (staff.role !== "GM" && staff.role !== "SM") {
    redirect("/kasir");
  }

  return (
    <Providers>
      <AppShell role={staff.role}>{children}</AppShell>
    </Providers>
  );
}
