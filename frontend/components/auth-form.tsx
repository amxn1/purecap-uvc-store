"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Eye, EyeOff, KeyRound, MailCheck, ShieldCheck, UserRound } from "lucide-react";
import { errorMessage, post } from "@/lib/api";
import { useStore, type Session } from "./store-state";
import { trackRegistration } from "@/lib/measurement";

type AuthMode = "login" | "signup" | "forgot-password" | "reset-password" | "staff" | "vendor";
const labels: Record<AuthMode, [string, string]> = {
  login: ["Sign in", "Access orders, addresses and your wishlist."],
  signup: ["Create an account", "Set up your PureCap account and manage bottle updates."],
  "forgot-password": ["Find your account", "Enter your email to request a password reset."],
  "reset-password": ["Reset password", "Enter a new password for your PureCap account."],
  staff: ["Staff sign-in", "Use your authorized PureCap staff account."],
  vendor: ["Vendor sign-in", "Sign in with the account provided by PureCap."],
};

export function ResetForm() {
  const [link, setLink] = useState<{ challengeId: string; token: string }>();
  useEffect(() => {
    // Keep old links usable until they expire. Never persist either value.
    const read = () => {
      const { hash, search, pathname } = window.location;
      const params = new URLSearchParams(hash ? hash.slice(1) : search);
      if (hash || search) window.history.replaceState(null, "", pathname);
      setLink(previous => !hash && !search && previous ? previous : {
        challengeId: params.get("challengeId") ?? "", token: params.get("token") ?? "",
      });
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  if (!link) return <p role="status">Checking reset link…</p>;
  return <AuthForm mode="reset-password" resetChallenge={link.challengeId} resetToken={link.token} />;
}

export function AuthForm({ mode, resetChallenge = "", resetToken = "" }: { mode: AuthMode; resetChallenge?: string; resetToken?: string }) {
  const [title, description] = labels[mode];
  const [challengeId, setChallengeId] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const { setSession } = useStore();
  const router = useRouter();
  const redirect = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(redirect.current), []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const email = data.get("email");
    const password = data.get("password");
    setMessage("");
    setBusy(true);
    try {
      if (challengeId) {
        const { data: session } = await post<Session & { registered?: boolean }>("/auth/verify-otp", { challengeId, otp: data.get("otp") });
        if (session.registered) trackRegistration();
        setSession("customer", session);
        router.push("/account");
      } else if (mode === "staff" || mode === "vendor") {
        const { data: session } = await post<Session>("/admin/auth/login", { email, password });
        setSession("staff", session);
        router.push(session.user.role === "vendor" ? "/vendor" : "/admin");
      } else if (mode === "forgot-password") {
        await post("/auth/forgot-password", { email });
        setMessage("If an account matches that email, we sent a password reset link to your inbox.");
      } else if (mode === "reset-password") {
        await post("/auth/reset-password", { challengeId: resetChallenge, token: resetToken, password });
        setMessage("Password updated. Redirecting to sign in…");
        window.clearTimeout(redirect.current);
        redirect.current = window.setTimeout(() => router.push("/login"), 1200);
      } else {
        const { data: challenge } = await post<{ challengeId: string }>(`/auth/${mode}`, {
          email,
          password,
          ...(mode === "signup" ? { name: data.get("name"), marketingOptIn } : {}),
        });
        setChallengeId(challenge.challengeId);
      }
    } catch (error) { setMessage(errorMessage(error)); }
    finally { setBusy(false); }
  }

  async function resend() {
    setBusy(true);
    try {
      const { data } = await post<{ challengeId: string }>("/auth/resend-otp", { challengeId });
      setChallengeId(data.challengeId);
      setMessage("A new code has been requested.");
    }
    catch (error) { setMessage(errorMessage(error)); }
    finally { setBusy(false); }
  }

  const Icon = challengeId ? MailCheck : mode === "staff" ? ShieldCheck : mode.includes("password") ? KeyRound : UserRound;
  if (mode === "reset-password" && (!/^[a-f0-9]{24}$/.test(resetChallenge) || !/^[a-f0-9]{64}$/.test(resetToken))) {
    return <section className="panel form-panel security-form">
      <div className="security-form-intro">
        <h1>Request a new reset link</h1>
        <p>This link is incomplete. Open the full link in your email or request a new one.</p>
      </div>
      <Link className="button" href="/forgot-password">Request reset link</Link>
    </section>;
  }

  return <section className="panel form-panel security-form">
    <div className="security-form-intro">
      <span className="workspace-icon" aria-hidden="true"><Icon size={22} strokeWidth={1.65} /></span>
      <h1>{challengeId ? "Check your email" : title}</h1>
      <p>{challengeId ? "Enter the six-digit verification code sent to your email." : description}</p>
    </div>
    <form method="post" className="stack-form" onSubmit={submit}>
      {challengeId ? <label>Verification code<input name="otp" autoComplete="one-time-code" inputMode="numeric" required pattern="[0-9]{6}" maxLength={6} /></label> : <>
        {mode === "signup" && <label>Name<input name="name" autoComplete="name" maxLength={100} required /></label>}
        {mode !== "reset-password" && <label>Email<input type="email" name="email" autoComplete="email" required /></label>}
        {mode !== "forgot-password" && (
          <div>
            <label htmlFor="auth-password">{mode === "reset-password" ? "New password" : "Password"}</label>
            <div className="password-field">
              <input
                id="auth-password" name="password"
                type={showPassword ? "text" : "password"}
                minLength={mode === "signup" || mode === "reset-password" ? 8 : undefined}
                maxLength={72}
                autoComplete={mode === "signup" || mode === "reset-password" ? "new-password" : "current-password"}
                required
              />
              <button
                type="button"
                className="password-toggle"
                aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword((value) => !value)}
              >
                {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
              </button>
            </div>
          </div>
        )}
        {mode === "signup" && (
          <label className="consent-checkbox">
            <input
              type="checkbox"
              name="marketingOptIn"
              checked={marketingOptIn}
              onChange={(event) => setMarketingOptIn(event.target.checked)}
            />
            <span>
              Send me email updates on new PureCap bottles, restocks, and product launches (optional — unsubscribe anytime).
            </span>
          </label>
        )}
      </>}
      <button className="button" type="submit" disabled={busy}>
        {busy ? "Please wait…" : challengeId ? "Verify code" : mode === "forgot-password" ? "Send reset link" : title}
        <ArrowRight size={17} aria-hidden="true" />
      </button>
      {challengeId && <button className="text-link bare" type="button" disabled={busy} onClick={resend}>Resend code</button>}
      <p className="form-status" role="status">{message}</p>
      {mode === "reset-password" && <Link className="text-link" href="/forgot-password">Request another reset link</Link>}
    </form>
    {mode === "login" && <div className="button-row security-form-links"><Link className="text-link" href="/signup">Create account</Link><Link className="text-link" href="/forgot-password">Forgot password?</Link></div>}
    {mode === "signup" && <div className="button-row security-form-links"><span className="muted" style={{ fontSize: "14px" }}>Already have an account?</span><Link className="text-link" href="/login">Sign in</Link></div>}
    {["forgot-password", "reset-password"].includes(mode) && <Link className="text-link security-form-back" href="/login"><ArrowLeft size={15} aria-hidden="true" />Back to sign in</Link>}
  </section>;
}
