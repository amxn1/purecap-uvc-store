import { AdminConsole } from "@/components/admin-console";

export const metadata = { title: "Staff overview", robots: { index: false, follow: false } };

export default function AdminPage() {
  return <AdminConsole />;
}
