import { GuestTracking } from "@/components/guest-tracking";

export const metadata = { title: "Track an order", robots: { index: false, follow: false } };

export default function TrackingPage() {
  return <GuestTracking />;
}
