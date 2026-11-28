import { AccountPanel } from "@/components/account-panel";

export const metadata = { title: "Your account", robots: { index: false, follow: false } };

export default function AccountPage() {
  return <AccountPanel />;
}
