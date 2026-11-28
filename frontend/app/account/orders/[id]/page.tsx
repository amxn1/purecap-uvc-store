import { AccountPanel } from "@/components/account-panel";

export const metadata = { title: "Order details", robots: { index: false, follow: false } };

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AccountPanel orderId={id} />;
}
