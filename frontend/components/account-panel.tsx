"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Heart, LogOut, MapPin, MessageSquare, Package, Pencil, Plus, UserRound } from "lucide-react";
import { api, errorMessage, post } from "@/lib/api";
import { useResource } from "@/lib/resource";
import { OrderSummary, OrderTable, type Order } from "./order-details";
import { useStore, type Session } from "./store-state";

export const accountSections = ["orders", "addresses", "wishlist", "profile", "feedback"] as const;
type Section = typeof accountSections[number];
type Address = { id: string; name: string; phone: string; line1: string; line2?: string; city: string; state: string; pincode: string };
type Wish = { variantId: string; slug: string; title: string; color: string };
type Profile = Session["user"];

const headings: Record<Section, string> = { orders: "Orders", addresses: "Saved addresses", wishlist: "Wishlist", profile: "Profile", feedback: "Feedback" };
const sectionIcons = { orders: Package, addresses: MapPin, wishlist: Heart, profile: UserRound, feedback: MessageSquare };

function addressPayload(form: HTMLFormElement, includeEmptyLine2 = false) {
  const fields = new FormData(form);
  const line2 = String(fields.get("line2") || "").trim();
  return {
    name: String(fields.get("name") || "").trim(),
    phone: String(fields.get("phone") || "").trim(),
    line1: String(fields.get("line1") || "").trim(),
    ...(line2 || includeEmptyLine2 ? { line2 } : {}),
    city: String(fields.get("city") || "").trim(),
    state: String(fields.get("state") || "").trim(),
    pincode: String(fields.get("pincode") || "").trim(),
  };
}

export function AccountPanel({ section = "orders", orderId }: { section?: Section; orderId?: string }) {
  const { customer, restoring, setSession } = useStore();
  const [revision, setRevision] = useState(0);
  const [message, setMessage] = useState("");
  const [working, setWorking] = useState(false);
  const [editingAddressId, setEditingAddressId] = useState<string | null>(null);
  const router = useRouter();
  const path = section === "orders"
    ? (orderId ? `/orders/${encodeURIComponent(orderId)}` : "/orders")
    : section === "profile"
      ? "/account"
      : `/account/${section}`;
  const result = useResource<Order[] | Order | Address[] | Wish[] | Profile>(customer && section !== "feedback" ? path : null, customer?.accessToken, revision);

  async function logout() {
    setMessage("");
    try {
      await post("/auth/logout", {});
      setSession("customer", null);
      router.push("/login");
    } catch (error) { setMessage(errorMessage(error)); }
  }

  async function change(method: "POST" | "PATCH" | "DELETE", targetPath: string, body?: unknown, successMessage = "") {
    setWorking(true);
    setMessage("");
    try {
      await api(targetPath, { method, token: customer?.accessToken, body: body === undefined ? undefined : JSON.stringify(body) });
      setRevision((value) => value + 1);
      if (successMessage) setMessage(successMessage);
      return true;
    } catch (error) {
      setMessage(errorMessage(error));
      return false;
    } finally { setWorking(false); }
  }

  async function addAddress(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (await change("POST", "/account/addresses", addressPayload(form), "Address saved.")) form.reset();
  }

  async function saveAddress(id: string, event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const ok = await change("PATCH", `/account/addresses/${encodeURIComponent(id)}`, addressPayload(event.currentTarget, true), "Address updated.");
    if (ok) setEditingAddressId(null);
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!customer) return;
    const fields = new FormData(event.currentTarget);
    const name = String(fields.get("name") || "").trim();
    const marketingOptIn = fields.get("marketingOptIn") === "on";
    setWorking(true);
    setMessage("");
    try {
      const { data: updatedUser } = await api<Profile>("/account", {
        method: "PATCH",
        token: customer.accessToken,
        body: JSON.stringify({ name, marketingOptIn }),
      });
      setSession("customer", { ...customer, user: updatedUser });
      setRevision((value) => value + 1);
      setMessage("Profile and notification preferences updated.");
    } catch (error) {
      setMessage(errorMessage(error));
    } finally {
      setWorking(false);
    }
  }

  if (restoring) return <section className="container page-section customer-account" role="status">Checking your session…</section>;
  if (!customer) return <section className="container page-section customer-account"><div className="empty account-sign-in">
    <span className="workspace-icon" aria-hidden="true"><UserRound size={23} strokeWidth={1.6} /></span><h1>Your account</h1>
    <p>Sign in to view orders, saved addresses and your wishlist.</p>
    <Link className="button" href="/login">Sign in <ArrowRight size={16} aria-hidden="true" /></Link>
  </div></section>;

  const SectionIcon = sectionIcons[section];
  const profileData = section === "profile" && result.data && !Array.isArray(result.data) && "email" in result.data
    ? result.data as Profile
    : customer.user;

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
        {section === "feedback" && <form method="post" className="stack-form" onSubmit={async event => {
          event.preventDefault();
          const form = event.currentTarget;
          const fields = new FormData(form);
          if (await change("POST", "/account/feedback", {
            rating: Number(fields.get("rating")), comment: fields.get("comment"),
          }, "Thanks for sharing your feedback.")) form.reset();
        }}>
          <p>How was your experience with PureCap? Only authorised staff can read your comments.</p>
          <label>Rating<select required name="rating" defaultValue="">
            <option value="" disabled>Choose a rating</option>
            {["Poor", "Fair", "Okay", "Good", "Excellent"].map((label, i) =>
              <option key={label} value={i + 1}>{i + 1} · {label}</option>)}
          </select></label>
          <label>What worked well or could be better?
            <textarea required name="comment" rows={4} maxLength={1000} placeholder="Please leave out payment and contact details." />
          </label>
          <button className="button" disabled={working}>{working ? "Sending…" : "Send feedback"}</button>
        </form>}
        {section === "orders" && Array.isArray(result.data) && <OrderTable orders={result.data as Order[]} basePath="/account/orders" />}
        {section === "orders" && orderId && result.data && !Array.isArray(result.data) && <OrderSummary order={result.data as Order} />}
        {section === "addresses" && <>
          {Array.isArray(result.data) && (result.data.length ? <ul className="stack-list account-records">{(result.data as Address[]).map((address) => <li key={address.id} style={{ flexDirection: "column", alignItems: "stretch" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
              <div>
                <strong>{address.name}</strong>
                <p>{address.line1}{address.line2 ? `, ${address.line2}` : ""}, {address.city}, {address.state} {address.pincode} · {address.phone}</p>
              </div>
              <div className="button-row">
                <button
                  type="button"
                  className="text-link bare"
                  disabled={working}
                  onClick={() => setEditingAddressId((cur) => cur === address.id ? null : address.id)}
                >
                  <Pencil size={14} aria-hidden="true" /> {editingAddressId === address.id ? "Cancel" : "Edit"}
                </button>
                <button type="button" className="text-link bare" disabled={working} onClick={() => change("DELETE", `/account/addresses/${encodeURIComponent(address.id)}`, undefined, "Address removed.")}>Remove</button>
              </div>
            </div>
            {editingAddressId === address.id && (
              <form method="post" className="stack-form" style={{ marginTop: "12px", maxWidth: "460px" }} onSubmit={(e) => saveAddress(address.id, e)}>
                <label>Name<input name="name" defaultValue={address.name} autoComplete="name" maxLength={100} required /></label>
                <label>Phone<input name="phone" type="tel" defaultValue={address.phone} autoComplete="tel" minLength={6} maxLength={20} required /></label>
                <label>Address line 1<input name="line1" defaultValue={address.line1} autoComplete="address-line1" maxLength={200} required /></label>
                <label>Address line 2 (optional)<input name="line2" defaultValue={address.line2 ?? ""} autoComplete="address-line2" maxLength={200} /></label>
                <label>City<input name="city" defaultValue={address.city} autoComplete="address-level2" maxLength={100} required /></label>
                <label>State<input name="state" defaultValue={address.state} autoComplete="address-level1" maxLength={100} required /></label>
                <label>PIN code<input name="pincode" defaultValue={address.pincode} autoComplete="postal-code" pattern="[1-9][0-9]{5}" maxLength={6} required /></label>
                <div className="button-row">
                  <button className="button small" disabled={working}>Save changes</button>
                  <button type="button" className="button secondary small" onClick={() => setEditingAddressId(null)}>Cancel</button>
                </div>
              </form>
            )}
          </li>)}</ul> : <p className="muted">No saved addresses.</p>)}
          <details className="account-address-form"><summary><Plus size={18} aria-hidden="true" /> Add an address</summary>
            <form method="post" className="stack-form" onSubmit={addAddress}>
              <label>Name<input name="name" autoComplete="name" maxLength={100} required /></label>
              <label>Phone<input name="phone" type="tel" autoComplete="tel" minLength={6} maxLength={20} required /></label>
              <label>Address line 1<input name="line1" autoComplete="address-line1" maxLength={200} required /></label>
              <label>Address line 2 (optional)<input name="line2" autoComplete="address-line2" maxLength={200} /></label>
              <label>City<input name="city" autoComplete="address-level2" maxLength={100} required /></label>
              <label>State<input name="state" autoComplete="address-level1" maxLength={100} required /></label>
              <label>PIN code<input name="pincode" autoComplete="postal-code" pattern="[1-9][0-9]{5}" maxLength={6} required /></label>
              <button className="button" disabled={working}>Save address</button>
            </form>
          </details>
        </>}
        {section === "wishlist" && Array.isArray(result.data) && (result.data.length ? <ul className="stack-list account-records">{(result.data as Wish[]).map((item) => <li key={item.variantId}>
          <Link className="text-link" href={`/products/${item.slug}`}>{item.title} · {item.color}</Link>
          <button type="button" className="text-link bare" disabled={working} onClick={() => change("DELETE", `/account/wishlist/${encodeURIComponent(item.variantId)}`, undefined, "Removed from wishlist.")}>Remove</button>
        </li>)}</ul> : <p className="muted">Your wishlist is empty. <Link className="text-link" href="/shop">Browse bottles</Link></p>)}
        {section === "profile" && (
          <form method="post" key={`${profileData.name}-${Boolean(profileData.marketingOptIn)}`} className="stack-form" style={{ maxWidth: "460px" }} onSubmit={saveProfile}>
            <label>Email<input type="email" value={profileData.email} disabled /></label>
            <label>Full name<input name="name" defaultValue={profileData.name} autoComplete="name" minLength={1} maxLength={100} required /></label>
            <label className="consent-checkbox">
              <input type="checkbox" name="marketingOptIn" defaultChecked={Boolean(profileData.marketingOptIn)} />
              <span>Send me email updates on new PureCap bottles, restocks, and launches.</span>
            </label>
            <button className="button" disabled={working}>{working ? "Saving…" : "Save preferences"}</button>
          </form>
        )}
      </section>
    </div>
  </section>;
}
