import type { Metadata, Viewport } from "next";
import { SwRegister } from "@/app/member/sw-register";
import { MemberShellFrame } from "@/components/member/member-shell-frame";
import { AppToaster } from "@/components/ui/appearance";
import { buildShareMetadata } from "@/lib/metadata";

export const metadata: Metadata = {
  ...buildShareMetadata({
    title: "Kopi Nuri — Portal Member",
    description: "Program loyalitas Kopi Nuri Coffee & Space",
  }),
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    title: "Kopi Nuri",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F3F5F1" },
    { media: "(prefers-color-scheme: dark)", color: "#F3F5F1" },
  ],
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
};

interface Props {
  children: React.ReactNode;
}

export default async function MemberLayout({ children }: Props) {
  return (
    <div className="member-shell min-h-screen bg-[var(--bg)] sm:bg-[#E4EBE3] dark:sm:bg-[#050505] flex justify-center selection:bg-[var(--mint)] selection:text-[var(--brand)]">
      {/* 
        Container presisi untuk mobile:
        - Layar mobile (<640px): 100% edge-to-edge (w-full) tanpa batas buatan
        - Layar tablet/desktop (>=640px): sm:max-w-md terpusat dengan frame rapi
      */}
      <MemberShellFrame>{children}</MemberShellFrame>
      {/* Di luar bingkai: isi bingkai dibuat ulang tiap ganti halaman, sehingga hitungan waktu toast mulai lagi */}
      <SwRegister />
      <AppToaster position="top-center" />
    </div>
  );
}
