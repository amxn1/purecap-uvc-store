import { CheckoutCart } from "@/components/checkout-cart";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Checkout", robots: { index: false } };
export default function Checkout() { return <CheckoutCart checkout />; }
