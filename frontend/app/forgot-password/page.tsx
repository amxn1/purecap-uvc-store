import { AuthForm } from "@/components/auth-form";
export const metadata = { title: "Forgot password", robots: { index: false } };
export default function Forgot() { return <div className="container small-container page-section"><AuthForm mode="forgot-password" /></div>; }
