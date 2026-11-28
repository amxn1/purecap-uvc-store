import { AuthForm } from "@/components/auth-form";
export const metadata = { title: "Reset password", robots: { index: false } };
export default async function Reset({ searchParams }: { searchParams: Promise<{ challengeId?: string; token?: string }> }) {
  const { challengeId, token } = await searchParams;
  return <div className="container small-container page-section"><AuthForm mode="reset-password" resetChallenge={challengeId} resetToken={token} /></div>;
}
