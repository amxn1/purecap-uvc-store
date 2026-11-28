import { AdminConsole } from "@/components/admin-console";

export const metadata = { title: "Staff order view", robots: { index: false, follow: false } };

export default async function AdminOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AdminConsole section="orders" orderId={id} />;
}
