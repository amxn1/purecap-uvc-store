import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AuthForm } from "@/components/auth-form";
import { ProductVisual } from "@/components/product-visual";
import { Wordmark } from "@/components/shell";

export const metadata = { title: "Staff sign-in", robots: { index: false } };

export default function AdminLogin() {
  return <main id="main" className="admin-login staff-entry">
    <div className="staff-entry-grid">
      <div className="staff-entry-media" aria-hidden="true">
        <ProductVisual src="/images/purecap-hero.webp" className="staff-entry-photo" />
      </div>
      <div className="staff-entry-panel">
        <Wordmark />
        <AuthForm mode="staff" />
        <Link className="text-link admin-back" href="/"><ArrowLeft size={16} aria-hidden="true" /> Back to the storefront</Link>
      </div>
    </div>
  </main>;
}
