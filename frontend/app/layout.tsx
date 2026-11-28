import type { Metadata } from "next";
import { Shell } from "@/components/shell";
import "./globals.css";
import "./storefront-polish.css";
import "./account-polish.css";
import "./product-showcase.css";
import "./bottle-hero.css";

const site = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

export const metadata: Metadata = {
  title: { default: "PureCap · Everyday UV-C water bottle", template: "%s · PureCap" },
  description: "Discover PureCap One, a vacuum-insulated steel bottle with a one-touch UV-C cycle for already potable water.",
  metadataBase: new URL(site),
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en-IN"><body><Shell>{children}</Shell></body></html>;
}
