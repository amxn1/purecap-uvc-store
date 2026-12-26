import { notFound } from "next/navigation";
import { AdminConsole, type AdminSection } from "@/components/admin-console";

const sections = ["dashboard", "products", "inventory", "orders", "customers", "support", "coupons", "reviews", "content", "shipping", "analytics", "feedback", "staff"];

export const metadata = { title: "Staff console", robots: { index: false, follow: false } };

export default async function AdminSectionPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (!sections.includes(section)) notFound();
  return <AdminConsole key={section} section={section as AdminSection} />;
}
