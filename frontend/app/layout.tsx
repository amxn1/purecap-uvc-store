import type { Metadata, Viewport } from "next";
import { Shell } from "@/components/shell";
import "./globals.css";
import "./storefront-polish.css";
import "./account-polish.css";
import "./product-showcase.css";
import "./bottle-hero.css";

const site = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

export const viewport: Viewport = {
  themeColor: "#1f3c2f",
  width: "device-width",
  initialScale: 1,
};

export const metadata: Metadata = {
  title: { default: "PureCap · Everyday UV-C water bottle", template: "%s · PureCap" },
  description: "Discover PureCap One, a vacuum-insulated steel bottle with a one-touch UV-C cycle for already potable water.",
  metadataBase: new URL(site),
  manifest: "/manifest.webmanifest",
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

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en-IN"><body><Shell>{children}</Shell></body></html>;
}
