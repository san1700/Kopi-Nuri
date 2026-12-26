import type { Metadata } from "next";
import { Toaster } from "sonner";
import { buildShareMetadata } from "@/lib/metadata";

export const metadata: Metadata = buildShareMetadata({
  title: "Masuk — Kopi Nuri",
  description: "Login ke sistem poin member Kopi Nuri",
});

export default function LoginLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      {children}
      <Toaster position="top-right" richColors />
    </>
  );
}

