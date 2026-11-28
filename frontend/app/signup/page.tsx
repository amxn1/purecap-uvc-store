import { AuthForm } from "@/components/auth-form";
export const metadata = { title: "Create account", robots: { index: false } };
export default function Signup() { return <div className="container small-container page-section"><AuthForm mode="signup" /></div>; }
