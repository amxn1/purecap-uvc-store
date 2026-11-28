"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Heart, LogOut, MapPin, Package, Plus, UserRound } from "lucide-react";
import { api, errorMessage, post } from "@/lib/api";
import { useResource } from "@/lib/resource";
import { OrderSummary, OrderTable, type Order } from "./order-details";
import { useStore } from "./store-state";

export const accountSections = ["orders", "addresses", "wishlist"] as const;
type Section = typeof accountSections[number];
type Address = { id: string; name: string; phone: string; line1: string; city: string; state: string; pincode: string };
type Wish = { variantId: string; slug: string; title: string; color: string };

const headings: Record<Section, string> = { orders: "Orders", addresses: "Saved addresses", wishlist: "Wishlist" };
const sectionIcons = { orders: Package, addresses: MapPin, wishlist: Heart };

export function AccountPanel({ section = "orders", orderId }: { section?: Section; orderId?: string }) {
  const { customer, restoring, setSession } = useStore();
  const [revision, setRevision] = useState(0);
  const [message, setMessage] = useState("");
  const [working, setWorking] = useState(false);
  const router = useRouter();
  const path = section === "orders" ? (orderId ? `/orders/${encodeURIComponent(orderId)}` : "/orders") : `/account/${section}`;
  const result = useResource<Order[] | Order | Address[] | Wish[]>(customer ? path : null, customer?.accessToken, revision);

  async function logout() {
    setMessage("");
    try {
      await post("/auth/logout", {});
      setSession("customer", null);
      router.push("/login");
    } catch (error) { setMessage(errorMessage(error)); }
  }

  async function change(method: "POST" | "DELETE", path: string, body?: unknown) {
    setWorking(true);
    setMessage("");
    try {
      await api(path, { method, token: customer?.accessToken, body: body === undefined ? undefined : JSON.stringify(body) });
      setRevision((value) => value + 1);
      return true;
    } catch (error) {
      setMessage(errorMessage(error));
      return false;
    } finally { setWorking(false); }
  }

  async function addAddress(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (await change("POST", "/account/addresses", Object.fromEntries(new FormData(form)))) form.reset();
  }

  if (restoring) return <section className="container page-section customer-account" role="status">Checking your session…</section>;
  if (!customer) return <section className="container page-section customer-account"><div className="empty account-sign-in">
    <span className="workspace-icon" aria-hidden="true"><UserRound size={23} strokeWidth={1.6} /></span><h1>Your account</h1>
    <p>Sign in to view orders, saved addresses and your wishlist.</p>
    <Link className="button" href="/login">Sign in <ArrowRight size={16} aria-hidden="true" /></Link>
  </div></section>;

  const SectionIcon = sectionIcons[section];

  return <section className="container page-section customer-account">
    <header className="page-intro account-intro">
      <span className="workspace-icon" aria-hidden="true"><UserRound size={27} strokeWidth={1.55} /></span>
      <div><h1>Your account</h1><p>{customer.user.name} <span>{customer.user.email}</span></p></div>
    </header>
    <div className="account-grid">
      <nav className="panel list-nav account-nav" aria-label="Account">
        {accountSections.map((item) => {
          const Icon = sectionIcons[item];
          return <Link key={item} href={`/account/${item}`} aria-current={item === section ? "page" : undefined}><Icon size={17} aria-hidden="true" />{headings[item]}</Link>;
        })}
        <button type="button" onClick={logout}><LogOut size={17} aria-hidden="true" />Sign out</button>
      </nav>
      <section className="panel account-content">
        <div className="account-content-heading"><span className="workspace-icon" aria-hidden="true"><SectionIcon size={20} strokeWidth={1.65} /></span><h2>{orderId ? "Order details" : headings[section]}</h2></div>
        {orderId && <Link className="text-link account-order-back" href="/account/orders"><ArrowLeft size={15} aria-hidden="true" /> All orders</Link>}
        {result.loading && <p role="status">Loading…</p>}
        {result.error && <p className="notice" role="status">{result.error}</p>}
        {message && <p className="notice" role="status">{message}</p>}
        {section === "orders" && Array.isArray(result.data) && <OrderTable orders={result.data as Order[]} basePath="/account/orders" />}
        {section === "orders" && orderId && result.data && !Array.isArray(result.data) && <OrderSummary order={result.data} />}
        {section === "addresses" && <>
          {Array.isArray(result.data) && (result.data.length ? <ul className="stack-list account-records">{(result.data as Address[]).map((address) => <li key={address.id}>
            <div><strong>{address.name}</strong><p>{address.line1}, {address.city}, {address.state} {address.pincode}</p></div>
            <button type="button" className="text-link bare" disabled={working} onClick={() => change("DELETE", `/account/addresses/${address.id}`)}>Remove</button>
          </li>)}</ul> : <p className="muted">No saved addresses.</p>)}
          <details className="account-address-form"><summary><Plus size={18} aria-hidden="true" /> Add an address</summary>
            <form className="stack-form" onSubmit={addAddress}>
              <label>Name<input name="name" autoComplete="name" required /></label>
              <label>Phone<input name="phone" type="tel" autoComplete="tel" required /></label>
              <label>Address<input name="line1" autoComplete="address-line1" required /></label>
              <label>City<input name="city" autoComplete="address-level2" required /></label>
              <label>State<input name="state" autoComplete="address-level1" required /></label>
              <label>PIN code<input name="pincode" autoComplete="postal-code" pattern="[1-9][0-9]{5}" maxLength={6} required /></label>
              <button className="button" disabled={working}>Save address</button>
            </form>
          </details>
        </>}
        {section === "wishlist" && Array.isArray(result.data) && (result.data.length ? <ul className="stack-list account-records">{(result.data as Wish[]).map((item) => <li key={item.variantId}>
          <Link className="text-link" href={`/products/${item.slug}`}>{item.title} · {item.color}</Link>
          <button type="button" className="text-link bare" disabled={working} onClick={() => change("DELETE", `/account/wishlist/${item.variantId}`)}>Remove</button>
        </li>)}</ul> : <p className="muted">Your wishlist is empty. <Link className="text-link" href="/shop">Browse bottles</Link></p>)}
      </section>
    </div>
  </section>;
}
