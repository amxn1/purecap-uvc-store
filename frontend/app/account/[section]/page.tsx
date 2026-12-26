import { notFound } from "next/navigation";
import { AccountPanel } from "@/components/account-panel";

export const metadata = { title: "Your account", robots: { index: false, follow: false } };

export default async function AccountSection({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (section !== "orders" && section !== "addresses" && section !== "wishlist" && section !== "profile" && section !== "feedback") notFound();
  return <AccountPanel key={section} section={section} />;
}
