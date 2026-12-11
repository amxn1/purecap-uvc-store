import type { Metadata } from "next";
import { BellRing, CheckCircle2, PackageCheck, ShieldCheck } from "lucide-react";
import { AuthForm } from "@/components/auth-form";
import { ProductVisual } from "@/components/product-visual";

export const metadata: Metadata = {
  title: "Create account",
  description: "Create your PureCap account to track orders, save shipping addresses, and opt in to new bottle launches.",
  robots: { index: false },
};

export default function Signup() {
  return (
    <div className="container page-section">
      <div className="signup-split">
        <aside className="signup-showcase">
          <div className="signup-showcase-media" aria-hidden="true">
            <ProductVisual src="/images/purecap-hero.webp" alt="PureCap UV-C insulated bottle" />
          </div>
          <p className="eyebrow">PURECAP ACCOUNT</p>
          <h2>Hydration updates, built around your preferences.</h2>
          <p className="muted">
            Create an account to speed up checkout, manage delivery addresses, and optionally hear first when new PureCap editions or spare caps drop.
          </p>
          <ul className="signup-perks">
            <li><BellRing size={18} aria-hidden="true" /><span>Optional opt-in for new bottle launches, colors, and restocks.</span></li>
            <li><PackageCheck size={18} aria-hidden="true" /><span>Live shipment tracking and saved PIN-ready addresses.</span></li>
            <li><ShieldCheck size={18} aria-hidden="true" /><span>OTP-verified sign-up with one-click unsubscribe anytime.</span></li>
            <li><CheckCircle2 size={18} aria-hidden="true" /><span>Modular replacement caps and gaskets synced with your orders.</span></li>
          </ul>
        </aside>
        <AuthForm mode="signup" />
      </div>
    </div>
  );
}
