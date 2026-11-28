import { AuthForm } from "@/components/auth-form";
export const metadata = { title: "Sign in", robots: { index: false } };
export default function Login() { return <div className="container small-container page-section"><AuthForm mode="login" /></div>; }
