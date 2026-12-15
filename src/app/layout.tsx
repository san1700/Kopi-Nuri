import type { Metadata } from "next";
import { Figtree } from "next/font/google";
import { buildShareMetadata, getMetadataBase } from "@/lib/metadata";
import "./globals.css";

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
      { url: "/favicon.ico" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [{ url: "/icon-192.png", sizes: "192x192", type: "image/png" }],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" className={figtree.variable}>
      <body className="font-sans antialiased min-h-screen bg-[var(--bg)] text-[var(--ink)]">
        {children}
      </body>
    </html>
  );
}
