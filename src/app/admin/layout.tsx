import { auth } from "@/lib/auth";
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
  const session = await auth();

  if (!session) redirect("/login");
  if (session.user.role !== "GM" && session.user.role !== "SM") {
    redirect("/kasir");
  }

  return (
    <Providers>
      <AppShell role={session.user.role}>{children}</AppShell>
    </Providers>
  );
}
