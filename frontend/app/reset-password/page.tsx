import { ResetForm } from "@/components/auth-form";
export const metadata = { title: "Reset password", robots: { index: false } };
export default function Reset() {
  return <div className="container small-container page-section"><ResetForm /></div>;
}
