import { GuestTracking } from "@/components/guest-tracking";

export const metadata = { title: "Shipment status", robots: { index: false, follow: false } };

export default async function ShipmentStatus({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <GuestTracking token={token} />;
}
