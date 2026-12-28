import type { Metadata } from "next";
import { Figtree } from "next/font/google";
import { buildShareMetadata, getMetadataBase } from "@/lib/metadata";
import "./globals.css";

/** Memasang tema dan lipatan sidebar tersimpan sebelum halaman digambar (kunci: ui/appearance.tsx). */
const APPEARANCE_SCRIPT = `try{var d=document.documentElement.dataset;if(localStorage.getItem("kopi-theme")==="dark")d.theme="dark";if(localStorage.getItem("kopi-nav")==="mini")d.nav="mini"}catch(e){}`;

const figtree = Figtree({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-figtree",
});

export const metadata: Metadata = {
  metadataBase: getMetadataBase(),
  ...buildShareMetadata({
    title: "Kopi Nuri — Sistem Poin Member",
    description: "Sistem poin member berbasis QR Code untuk Kopi Nuri Coffee & Space",
  }),
  icons: {
    icon: [
      { url: "/favicon.ico?v=2", sizes: "any" },
      { url: "/icon-192.png?v=2", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png?v=2", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icon-192.png?v=2", sizes: "192x192", type: "image/png" }],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" data-theme="light" className={figtree.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: APPEARANCE_SCRIPT }} />
      </head>
      <body className="font-sans antialiased min-h-screen bg-[var(--bg)] text-[var(--ink)]">
        {children}
      </body>
    </html>
  );
}
