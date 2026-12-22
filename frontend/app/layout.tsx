import { headers } from "next/headers";
import type { Metadata, Viewport } from "next";
import { Shell } from "@/components/shell";
import "@fontsource/poppins/latin-400.css";
import "@fontsource/poppins/latin-500.css";
import "@fontsource/poppins/latin-600.css";
import "@fontsource/poppins/latin-700.css";
import "./globals.css";
import "./storefront-polish.css";
import "./account-polish.css";
import "./product-showcase.css";
import "./bottle-hero.css";
import "./purchase.css";
import "./insights.css";

const site = process.env.NEXT_PUBLIC_SITE_URL ?? "https://purecap.cv";

export const viewport: Viewport = {
  themeColor: "#1f3c2f",
  width: "device-width",
  initialScale: 1,
};

export const metadata: Metadata = {
  title: { default: "PureCap · Insulated UV-C Stainless Steel Water Bottle India", template: "%s · PureCap" },
  description: "Discover PureCap insulated stainless-steel bottles with a one-touch closed-cap UV-C cycle, removable washable gasket, and affordable spare caps in India.",
  keywords: [
    "PureCap UV-C water bottle",
    "UV-C insulated stainless steel bottle India",
    "closed-cap UV-C water bottle",
    "insulated bottle with removable gasket",
  ],
  metadataBase: new URL(site),
  verification: { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION?.trim() || undefined },
  manifest: "/manifest.webmanifest",
  openGraph: {
    type: "website",
    locale: "en_IN",
    siteName: "PureCap",
    title: "PureCap · Insulated UV-C Stainless Steel Water Bottle India",
    description: "Vacuum-insulated steel bottles with a manual closed-cap UV-C cycle, removable gasket, and modular spare caps.",
    images: [{ url: "/images/purecap-hero.webp", width: 1200, height: 630, alt: "PureCap insulated UV-C stainless-steel bottle" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "PureCap · Insulated UV-C Stainless Steel Water Bottle India",
    description: "Vacuum-insulated steel bottles with a manual closed-cap UV-C cycle and modular spare caps.",
    images: ["/images/purecap-hero.webp"],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "PureCap",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const organizationJsonLd = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "PureCap",
    url: site,
    logo: new URL("/icons/icon-512.png", site).href,
    email: "support@purecap.store",
    description: "India-first D2C hydration brand building vacuum-insulated stainless-steel bottles with a closed-cap UV-C cycle and replaceable spares.",
    knowsAbout: [
      "UV-C insulated water bottle",
      "Closed-cap UV-C bottle design",
      "Vacuum-insulated stainless steel bottle India",
    ],
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "customer support",
      email: "support@purecap.store",
      areaServed: "IN",
      availableLanguage: ["en", "hi"],
    },
    address: {
      "@type": "PostalAddress",
      addressLocality: "Bengaluru",
      addressRegion: "Karnataka",
      postalCode: "560001",
      addressCountry: "IN",
    },
  };

  const websiteJsonLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "PureCap",
    url: site,
    potentialAction: {
      "@type": "SearchAction",
      target: `${site}/shop?q={search_term_string}`,
      "query-input": "required name=search_term_string",
    },
  };

  return (
    <html lang="en-IN">
      <body>
        <script nonce={nonce} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationJsonLd).replace(/</g, "\\u003c") }} />
        <script nonce={nonce} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd).replace(/</g, "\\u003c") }} />
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
