import type { Metadata } from "next";

const SITE_NAME = "Kopi Nuri";

export const OG_IMAGE = {
  url: "/og-image.png",
  width: 1200,
  height: 630,
  alt: "Kopi Nuri — Coffee & Space",
  type: "image/png",
};

/**
 * Menentukan base URL aplikasi untuk metadata Open Graph agar URL gambar
 * selalu absolut saat link dibagikan di WhatsApp maupun media sosial.
 */
export function getMetadataBase(): URL {
  const explicitUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (explicitUrl) {
    return new URL(
      explicitUrl.startsWith("http") ? explicitUrl : `https://${explicitUrl}`
    );
  }

  const vercelProdUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercelProdUrl) {
    return new URL(`https://${vercelProdUrl}`);
  }

  const vercelUrl = process.env.VERCEL_URL?.trim();
  if (vercelUrl) {
    return new URL(`https://${vercelUrl}`);
  }

  const authUrl = process.env.AUTH_URL?.trim() || process.env.NEXTAUTH_URL?.trim();
  if (authUrl) {
    return new URL(
      authUrl.startsWith("http") ? authUrl : `https://${authUrl}`
    );
  }

  return new URL("http://localhost:3000");
}

/**
 * Membangun metadata Open Graph dan Twitter Card dengan logo Kopi Nuri
 * sehingga pratinjau link selalu menampilkan logo brand.
 */
export function buildShareMetadata(params: {
  title: string;
  description: string;
}): Pick<Metadata, "title" | "description" | "openGraph" | "twitter"> {
  return {
    title: params.title,
    description: params.description,
    openGraph: {
      title: params.title,
      description: params.description,
      type: "website",
      locale: "id_ID",
      siteName: SITE_NAME,
      images: [OG_IMAGE],
    },
    twitter: {
      card: "summary_large_image",
      title: params.title,
      description: params.description,
      images: [OG_IMAGE.url],
    },
  };
}
