import { CheckoutCart } from "@/components/checkout-cart";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Your cart", robots: { index: false } };
export default function Cart() { return <CheckoutCart />; }
