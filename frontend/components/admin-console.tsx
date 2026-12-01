"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  ArrowLeft, ArrowUpRight, BarChart3, CircleDollarSign, ClipboardList, LayoutDashboard,
  LayoutTemplate, LogOut, Package, ShieldCheck, ShoppingBag, Star, Tag, Truck, UsersRound, Warehouse,
} from "lucide-react";
import { api, downloadCsv, errorMessage, post } from "@/lib/api";
import { money, type Product } from "@/lib/catalog";
import { useResource } from "@/lib/resource";
import { labelStatus, OrderSummary, OrderTable, type Order } from "./order-details";
import { useStore } from "./store-state";

export const adminSections = {
  dashboard: { title: "Overview", description: "Review performance, fulfillment and stock alerts.", path: "/dashboard", permission: "dashboard:read", tasks: ["Revenue by date", "Order status breakdown", "Low-stock inventory"] },
  products: { title: "Products", description: "Manage bottle listings and variants.", path: "/products", permission: "catalog:read", tasks: ["Create, edit and archive products and variants", "Bulk image upload", "Publish approved claims"] },
  inventory: { title: "Inventory", description: "Track service spares and sellable inventory by batch.", path: "/inventory", permission: "inventory:read", tasks: ["Adjust stock by SKU", "Review low-stock alerts", "Quarantine and release batches"] },
  orders: { title: "Orders", description: "Find orders, review payment status and record fulfillment.", path: "/orders", permission: "orders:read", tasks: ["Process, ship and deliver development orders", "Invoice preview", "Refund workflow"] },
  customers: { title: "Customers", description: "Look up customers and handle support requests.", path: "/customers", permission: "customers:read", tasks: ["View customer order history", "Manage returns, warranty and replacements", "Block or unblock an account"] },
  coupons: { title: "Coupons", description: "Manage discounts for the storefront.", path: "/coupons", permission: "coupons:read", tasks: ["Create and edit codes", "Configure limits", "Expire discounts"] },
  reviews: { title: "Reviews", description: "Review verified-purchase submissions.", path: "/reviews", permission: "reviews:moderate", tasks: ["Approve, reject or remove reviews", "Inspect rating and order eligibility"] },
  content: { title: "Homepage content", description: "Prepare and publish homepage updates.", path: "/content/home", permission: "content:read", tasks: ["Edit hero and banners", "Curate featured collections", "Preview approved testimonials"] },
  shipping: { title: "Shipping", description: "Record carrier and tracking IDs from an order.", path: "/orders", permission: "orders:read", tasks: ["Manual carrier and tracking", "Dispatch and delivery status"] },
  analytics: { title: "Analytics", description: "Review store performance over a selected period.", path: "/analytics", permission: "analytics:read", tasks: ["Top-selling products", "Revenue by date range", "CSV export"] },
  staff: { title: "Staff access", description: "Configure scoped access for the operations team.", path: "/staff", permission: null, tasks: ["Provision staff", "Assign restricted permissions", "Review sensitive activity"] },
} as const;
export type AdminSection = keyof typeof adminSections;

const adminIcons = {
  dashboard: LayoutDashboard, products: Package, inventory: Warehouse, orders: ClipboardList, customers: UsersRound,
  coupons: Tag, reviews: Star, content: LayoutTemplate, shipping: Truck, analytics: BarChart3, staff: ShieldCheck,
};

const statuses = ["pending", "processing", "shipped", "delivered", "cancelled", "on_hold"];

type Dashboard = {
  orders: number; revenuePaise: number; lowStock: number;
  statusCounts: Record<string, number>; dailyRevenue: { date: string; revenuePaise: number }[];
  topProducts: { variantId: string; title: string; quantity: number }[];
};

function DashboardView({ data }: { data?: Dashboard }) {
  const max = Math.max(1, ...(data?.dailyRevenue.map((item) => item.revenuePaise) ?? []));
  return <>
    <div className="admin-kpis">
      <div className="kpi"><div><span>Orders</span><strong>{data?.orders ?? "—"}</strong></div><span className="workspace-icon" aria-hidden="true"><ShoppingBag size={19} /></span></div>
      <div className="kpi"><div><span>Collected revenue</span><strong>{data ? money(data.revenuePaise) : "—"}</strong></div><span className="workspace-icon" aria-hidden="true"><CircleDollarSign size={19} /></span></div>
      <div className="kpi"><div><span>Low-stock variants</span><strong>{data?.lowStock ?? "—"}</strong></div><span className="workspace-icon" aria-hidden="true"><Warehouse size={19} /></span></div>
    </div>
    <div className="two-columns">
      <section className="panel"><h2>Revenue by day</h2>
        {data?.dailyRevenue.length ? <ul className="revenue-chart" aria-label="Daily revenue">{data.dailyRevenue.map(({ date, revenuePaise }) => <li key={date}>
          <span>{date}</span><meter min={0} max={max} value={revenuePaise} aria-label={`Revenue on ${date}`} /><strong>{money(revenuePaise)}</strong>
        </li>)}</ul> : <p className="muted">Collected revenue will appear here when orders are paid.</p>}
      </section>
      <section className="panel"><h2>Order status</h2>
        <dl className="spec-list">{statuses.map((status) => <div key={status}><dt>{labelStatus(status)}</dt><dd>{data?.statusCounts[status] ?? "—"}</dd></div>)}</dl>
      </section>
    </div>
  </>;
}

export function AdminConsole({ section = "dashboard", orderId }: { section?: AdminSection; orderId?: string }) {
  const { staff, restoring, setSession } = useStore();
  const [revision, setRevision] = useState(0);
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");
  const [working, setWorking] = useState(false);
  const router = useRouter();
  const config = adminSections[section];
  const SectionIcon = adminIcons[section];
  const permissions = staff?.user.permissions ?? [];
  const allowed = Boolean(staff && (staff.user.role === "super_admin" || (config.permission && permissions.includes(config.permission))));
  const path = allowed ? (orderId ? `/admin/orders/${encodeURIComponent(orderId)}` : `/admin${config.path}${query ? `?${query}` : ""}`) : null;
  const result = useResource<Order[] | Order | Dashboard | unknown[]>(path, staff?.accessToken, revision);

  async function logout() {
    try {
      await post("/admin/auth/logout", {});
      setSession("staff", null);
      router.push("/admin/login");
    } catch (error) { setMessage(errorMessage(error)); }
  }

  async function change(method: "POST" | "PUT" | "PATCH" | "DELETE", path: string, body: unknown, success: string) {
    setWorking(true);
    setMessage("");
    try {
      await api(path, { method, token: staff?.accessToken, body: body === undefined ? undefined : JSON.stringify(body) });
      setRevision((value) => value + 1);
      setMessage(success);
    } catch (error) { setMessage(errorMessage(error)); }
    finally { setWorking(false); }
  }

  function createProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const priceInr = Number(fields.get("priceInr") || 2999);
    void change("POST", "/admin/products", {
      title: String(fields.get("title") || "").trim(),
      slug: String(fields.get("slug") || "").trim() || undefined,
      shortDescription: String(fields.get("shortDescription") || "").trim(),
      color: String(fields.get("color") || "Forest").trim(),
      colorCode: String(fields.get("colorCode") || "#2d4c37").trim(),
      backdropColor: String(fields.get("backdropColor") || "#9BB89F").trim(),
      capacityMl: Number(fields.get("capacityMl") || 500),
      pricePaise: Math.round(priceInr * 100),
      availableQuantity: Number(fields.get("availableQuantity") || 12),
      featured: fields.get("featured") === "on",
    }, "Product saved to MongoDB.");
    form.reset();
  }

  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const values = new URLSearchParams();
    for (const [key, value] of fields) if (typeof value === "string" && value.trim()) values.set(key, value.trim());
    setQuery(values.toString());
  }

  function ship(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { carrier, trackingId, trackingUrl } = Object.fromEntries(new FormData(event.currentTarget));
    void change("POST", `/admin/orders/${orderId}/shipments`, { carrier, trackingId, trackingUrl: trackingUrl || undefined }, "Shipment recorded.");
  }

  async function exportAnalytics() {
    if (!staff) return;
    setWorking(true);
    setMessage("");
    try { await downloadCsv(`/admin/analytics/export${query ? `?${query}` : ""}`, staff.accessToken, "purecap-revenue.csv"); }
    catch (error) { setMessage(errorMessage(error)); }
    finally { setWorking(false); }
  }

  if (restoring || !staff) return <main id="main" className="admin-login staff-gate"><section className="panel form-panel security-form">
    <span className="workspace-icon" aria-hidden="true"><ShieldCheck size={24} strokeWidth={1.65} /></span>
    <h1>PureCap staff console</h1>
    {restoring ? <p role="status">Checking staff session…</p> : <><p>Sign in with an authorized staff account.</p><Link className="button" href="/admin/login">Staff sign-in</Link></>}
  </section></main>;

  const list = section === "orders" || section === "shipping";
  const order = orderId && result.data && "reference" in result.data ? result.data : null;
  const dashboardData = result.data && "dailyRevenue" in result.data ? result.data : undefined;
  const canShip = staff.user.role === "super_admin" || permissions.includes("shipments:write");
  const canProcess = staff.user.role === "super_admin" || permissions.includes("orders:write");
  const canExport = staff.user.role === "super_admin" || permissions.includes("analytics:export");

  return <div className="admin-layout staff-workspace">
    <aside className="admin-sidebar">
      <Link href="/admin" className="wordmark" aria-label="PureCap staff overview">purecap<span className="wordmark-dot">.</span></Link>
      <div className="staff-identity"><span className="workspace-icon" aria-hidden="true"><ShieldCheck size={19} strokeWidth={1.7} /></span>
        <div><strong>{staff.user.name}</strong><p>{labelStatus(staff.user.role)}</p></div></div>
      <nav className="list-nav" aria-label="Staff tools">
        {(Object.keys(adminSections) as AdminSection[]).filter((item) => staff.user.role === "super_admin" ||
          (adminSections[item].permission && permissions.includes(adminSections[item].permission))).map((item) => {
          const Icon = adminIcons[item];
          return <Link key={item} href={item === "dashboard" ? "/admin" : `/admin/${item}`} aria-current={item === section ? "page" : undefined}><Icon size={17} strokeWidth={1.7} aria-hidden="true" />{adminSections[item].title}</Link>;
        })}
      </nav>
      <nav className="list-nav staff-tools" aria-label="Staff session">
        <Link href="/"><ArrowUpRight size={17} aria-hidden="true" />View storefront</Link>
        <button type="button" onClick={logout}><LogOut size={17} aria-hidden="true" />Sign out</button>
      </nav>
    </aside>
    <main id="main" className="admin-main">
      <header className="page-intro staff-intro"><span className="workspace-icon" aria-hidden="true"><SectionIcon size={24} strokeWidth={1.65} /></span>
        <div><h1>{order?.reference ?? config.title}</h1><p>{config.description}</p></div>
      </header>
      {!allowed ? <p className="notice">This area requires additional staff permissions.</p> : <>
        {message && <p className="notice" role="status">{message}</p>}
        {result.loading && <p role="status">Loading…</p>}
        {result.error && <p className="notice" role="status">{result.error}</p>}
        {section === "dashboard" && <DashboardView data={dashboardData} />}
        {section === "analytics" && <>
          <form className="panel admin-filter" onSubmit={filter}>
            <label>From (UTC)<input type="date" name="from" /></label>
            <label>Through (UTC)<input type="date" name="to" /></label>
            <button className="button">Apply dates</button>
            {canExport && <button className="button secondary" type="button" disabled={working} onClick={exportAnalytics}>Export revenue CSV</button>}
          </form>
          <div className="admin-tools"><DashboardView data={dashboardData} /></div>
          <section className="panel admin-tools"><h2>Top-selling variants</h2>
            {dashboardData?.topProducts.length ? <ul className="stack-list">{dashboardData.topProducts.map((item) => <li key={item.variantId}>{item.title} · {item.quantity} units</li>)}</ul> : <p className="muted">No sales have been recorded in this date range.</p>}
          </section>
        </>}
        {list && !orderId && <>
          <form className="panel admin-filter" onSubmit={filter}>
            <label>Order reference<input name="reference" placeholder="Example DEMO-0001" /></label>
            <label>Fulfillment<select name="fulfillmentStatus"><option value="">Any status</option>{statuses.map((status) => <option value={status} key={status}>{labelStatus(status)}</option>)}</select></label>
            <button className="button">Filter orders</button>
          </form>
          <section className="panel admin-tools">{Array.isArray(result.data) && <OrderTable orders={result.data as Order[]} basePath="/admin/orders" />}</section>
        </>}
        {order && <section className="panel">
          <Link className="text-link account-order-back" href="/admin/orders"><ArrowLeft size={15} aria-hidden="true" /> All orders</Link>
          <OrderSummary order={order} />
          {order.isDevelopmentFixture && order.fulfillmentStatus === "pending" && canProcess && <button type="button" className="button" disabled={working}
            onClick={() => change("PATCH", `/admin/orders/${orderId}/status`, { status: "processing" }, "Order moved to processing.")}>Move to processing</button>}
          {order.isDevelopmentFixture && order.fulfillmentStatus === "processing" && canShip && <details className="admin-tools"><summary>Record shipment</summary>
            <form className="stack-form" onSubmit={ship}>
              <label>Carrier<input name="carrier" maxLength={100} required /></label>
              <label>Tracking ID<input name="trackingId" maxLength={160} required /></label>
              <label>Tracking URL<input name="trackingUrl" type="url" placeholder="https://" /></label>
              <button className="button" disabled={working}>Mark shipped</button>
            </form>
          </details>}
          {order.isDevelopmentFixture && canShip && order.shipments?.filter(({ status }) => status === "shipped").map((shipment) => <button
            key={shipment.id} type="button" className="button" disabled={working} onClick={() => change("PATCH", `/admin/shipments/${shipment.id}`, { status: "delivered" }, "Delivery recorded.")}>Mark delivered</button>)}
          <div className="admin-tools"><h2>Invoice and refunds</h2><p className="muted">Available once live order and payment workflows are connected.</p></div>
        </section>}
        {section === "products" && <>
          <section className="panel">
            <h2>Add bottle product</h2>
            <p className="muted">Changes save directly to MongoDB and update the storefront immediately.</p>
            <form className="stack-form" onSubmit={createProduct}>
              <div className="two-columns">
                <label>Product name<input name="title" placeholder="PureCap Terra" required maxLength={120} /></label>
                <label>URL slug (optional)<input name="slug" placeholder="purecap-terra" maxLength={100} /></label>
              </div>
              <label>Short description<input name="shortDescription" placeholder="Vacuum-insulated 500 mL bottle with closed-cap UV-C cycle." required maxLength={300} /></label>
              <div className="two-columns">
                <label>Price (INR ₹)<input name="priceInr" type="number" min="1" step="1" defaultValue="2999" required /></label>
                <label>Capacity (mL)<input name="capacityMl" type="number" min="100" max="5000" defaultValue="500" required /></label>
              </div>
              <div className="two-columns">
                <label>Colour name<input name="color" defaultValue="Forest" required maxLength={40} /></label>
                <label>Stock quantity<input name="availableQuantity" type="number" min="0" defaultValue="12" required /></label>
              </div>
              <div className="two-columns">
                <label>Bottle 3D colour<input name="colorCode" type="color" defaultValue="#2d4c37" /></label>
                <label>Hero backdrop colour<input name="backdropColor" type="color" defaultValue="#9BB89F" /></label>
              </div>
              <label className="checkbox"><input name="featured" type="checkbox" defaultChecked /> Show on homepage 3D slider</label>
              <button className="button" disabled={working}>{working ? "Saving…" : "Add product"}</button>
            </form>
          </section>
          <section className="panel admin-tools">
            <h2>Live catalog ({Array.isArray(result.data) ? result.data.length : 0})</h2>
            {Array.isArray(result.data) && result.data.length > 0 ? (
              <div className="stack-list">
                {(result.data as Product[]).map((item) => {
                  const v = item.variants[0];
                  return (
                    <div key={item.id} className="cart-row" style={{ justifyContent: "space-between", paddingBlock: "12px" }}>
                      <div>
                        <strong>{item.title}</strong> <span className="muted">/{item.slug}</span>
                        <p className="muted" style={{ fontSize: "13px", marginTop: "2px" }}>
                          {v ? `${v.capacityMl} mL · ${v.color} · ${money(v.pricePaise, v.currency)} · Stock: ${v.availableQuantity}` : "No variant"}
                          {item.featured ? " · Featured" : ""}
                        </p>
                      </div>
                      <div className="button-row">
                        {v && (
                          <button
                            type="button"
                            className="button secondary small"
                            disabled={working}
                            onClick={() => change("PATCH", `/admin/products/${encodeURIComponent(item.id)}`, { availableQuantity: v.availableQuantity + 5 }, `Added 5 stock to ${item.title}.`)}
                          >
                            +5 Stock
                          </button>
                        )}
                        <button
                          type="button"
                          className="button secondary small"
                          disabled={working}
                          onClick={() => change("PATCH", `/admin/products/${encodeURIComponent(item.id)}`, { featured: !item.featured }, `${item.title} ${item.featured ? "removed from" : "added to"} homepage slider.`)}
                        >
                          {item.featured ? "Unfeature" : "Feature"}
                        </button>
                        <button
                          type="button"
                          className="button small"
                          style={{ background: "#8e3629", borderColor: "#8e3629" }}
                          disabled={working}
                          onClick={() => change("DELETE", `/admin/products/${encodeURIComponent(item.id)}`, undefined, `Removed ${item.title}.`)}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : <p className="muted">No products in MongoDB yet.</p>}
          </section>
        </>}
        {section === "inventory" && <section className="panel">
          <h2>Inventory lots</h2>
          {Array.isArray(result.data) && result.data.length > 0 ? <div className="stack-list">
            {(result.data as { id: string; sku: string; lotCode: string; onHand: number; reserved: number; held: number; status: string }[]).map((lot) => (
              <div key={lot.id} className="cart-row" style={{ justifyContent: "space-between", paddingBlock: "10px" }}>
                <div><strong>{lot.sku}</strong> · Lot {lot.lotCode}<p className="muted" style={{ fontSize: "13px" }}>On hand: {lot.onHand} · Reserved: {lot.reserved} · Status: {lot.status}</p></div>
                <div className="button-row">
                  <button type="button" className="button secondary small" disabled={working} onClick={() => change("PATCH", `/admin/inventory/${lot.id}`, { onHand: lot.onHand + 5 }, `Added 5 units to ${lot.sku}.`)}>+5 Stock</button>
                  <button type="button" className="button secondary small" disabled={working} onClick={() => change("POST", `/admin/inventory/${lot.id}/${lot.status === "held" ? "release" : "hold"}`, {}, `Updated ${lot.lotCode} status.`)}>{lot.status === "held" ? "Release" : "Hold batch"}</button>
                </div>
              </div>
            ))}
          </div> : <p className="muted">No inventory lots found in MongoDB.</p>}
        </section>}
        {section === "coupons" && <>
          <section className="panel">
            <h2>Create coupon</h2>
            <form className="stack-form" onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void change("POST", "/admin/coupons", { code: String(f.get("code") || "").trim(), type: String(f.get("type") || "percent"), value: Number(f.get("value") || 10), minOrderPaise: Number(f.get("minOrderInr") || 0) * 100, active: true }, "Coupon created.");
              e.currentTarget.reset();
            }}>
              <div className="two-columns">
                <label>Code<input name="code" placeholder="PURECAP10" required maxLength={40} /></label>
                <label>Type<select name="type"><option value="percent">Percent (%)</option><option value="fixed_paise">Fixed (paise)</option></select></label>
              </div>
              <div className="two-columns">
                <label>Discount value<input name="value" type="number" min="1" defaultValue="10" required /></label>
                <label>Min order (INR ₹)<input name="minOrderInr" type="number" min="0" defaultValue="0" /></label>
              </div>
              <button className="button" disabled={working}>Create coupon</button>
            </form>
          </section>
          <section className="panel admin-tools">
            <h2>Active & past coupons</h2>
            {Array.isArray(result.data) && result.data.length > 0 ? <div className="stack-list">
              {(result.data as { id: string; code: string; type: string; value: number; active: boolean }[]).map((c) => (
                <div key={c.id} className="cart-row" style={{ justifyContent: "space-between", paddingBlock: "10px" }}>
                  <div><strong>{c.code}</strong> · {c.type === "percent" ? `${c.value}% off` : money(c.value)} · {c.active ? "Active" : "Inactive"}</div>
                  <button type="button" className="button secondary small" disabled={working} onClick={() => change("PATCH", `/admin/coupons/${c.id}`, { active: !c.active }, `${c.code} updated.`)}>{c.active ? "Disable" : "Enable"}</button>
                </div>
              ))}
            </div> : <p className="muted">No coupons created yet.</p>}
          </section>
        </>}
        {section === "reviews" && <section className="panel">
          <h2>Customer reviews</h2>
          {Array.isArray(result.data) && result.data.length > 0 ? <div className="stack-list">
            {(result.data as { id: string; rating: number; title?: string; text: string; status: string }[]).map((r) => (
              <div key={r.id} className="cart-row" style={{ justifyContent: "space-between", paddingBlock: "10px" }}>
                <div><strong>{r.rating}/5 {r.title || ""}</strong> ({r.status})<p className="muted" style={{ fontSize: "13px" }}>{r.text}</p></div>
                <div className="button-row">
                  <button type="button" className="button secondary small" disabled={working} onClick={() => change("PATCH", `/admin/reviews/${r.id}`, { status: "published" }, "Review published.")}>Publish</button>
                  <button type="button" className="button secondary small" disabled={working} onClick={() => change("PATCH", `/admin/reviews/${r.id}`, { status: "rejected" }, "Review rejected.")}>Reject</button>
                  <button type="button" className="button small" style={{ background: "#8e3629", borderColor: "#8e3629" }} disabled={working} onClick={() => change("DELETE", `/admin/reviews/${r.id}`, undefined, "Review deleted.")}>Delete</button>
                </div>
              </div>
            ))}
          </div> : <p className="muted">No reviews awaiting moderation.</p>}
        </section>}
        {section === "customers" && <section className="panel">
          <h2>Registered customers</h2>
          {Array.isArray(result.data) && result.data.length > 0 ? <div className="stack-list">
            {(result.data as { id: string; name: string; email: string; blocked: boolean }[]).map((u) => (
              <div key={u.id} className="cart-row" style={{ justifyContent: "space-between", paddingBlock: "10px" }}>
                <div><strong>{u.name}</strong> · {u.email} {u.blocked ? "· Blocked" : ""}</div>
                {staff.user.role === "super_admin" && <button type="button" className="button secondary small" disabled={working} onClick={() => change("PATCH", `/admin/customers/${u.id}/status`, { blocked: !u.blocked }, `${u.name} ${u.blocked ? "unblocked" : "blocked"}.`)}>{u.blocked ? "Unblock" : "Block"}</button>}
              </div>
            ))}
          </div> : <p className="muted">No customers registered yet.</p>}
        </section>}
        {section === "content" && <section className="panel">
          <h2>Homepage CMS</h2>
          <form className="stack-form" onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void change("PUT", "/admin/content/home", { hero: { title: String(f.get("title") || "").trim(), description: String(f.get("description") || "").trim() } }, "Draft saved.");
          }}>
            <label>Hero headline<input name="title" placeholder="Everyday UV-C bottle" maxLength={160} /></label>
            <label>Hero description<input name="description" placeholder="Insulated stainless steel with a rechargeable cap." maxLength={400} /></label>
            <div className="button-row">
              <button className="button" disabled={working}>Save draft</button>
              <button type="button" className="button secondary" disabled={working} onClick={() => change("POST", "/admin/content/home/publish", {}, "Homepage content published.")}>Publish live</button>
            </div>
          </form>
        </section>}
        {section === "staff" && <>
          <section className="panel">
            <h2>Provision staff account</h2>
            <form className="stack-form" onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void change("POST", "/admin/staff", { name: String(f.get("name") || "").trim(), email: String(f.get("email") || "").trim(), password: String(f.get("password") || ""), role: String(f.get("role") || "staff") }, "Staff account created.");
              e.currentTarget.reset();
            }}>
              <div className="two-columns">
                <label>Name<input name="name" required maxLength={100} /></label>
                <label>Email<input name="email" type="email" required maxLength={254} /></label>
              </div>
              <div className="two-columns">
                <label>Password (min 12 chars)<input name="password" type="password" minLength={12} required /></label>
                <label>Role<select name="role"><option value="staff">Staff</option><option value="super_admin">Super Admin</option></select></label>
              </div>
              <button className="button" disabled={working}>Add staff member</button>
            </form>
          </section>
          <section className="panel admin-tools">
            <h2>Team members</h2>
            {Array.isArray(result.data) && result.data.length > 0 ? <div className="stack-list">
              {(result.data as { id: string; name: string; email: string; role: string; blocked: boolean }[]).map((s) => (
                <div key={s.id} className="cart-row" style={{ justifyContent: "space-between", paddingBlock: "10px" }}>
                  <div><strong>{s.name}</strong> · {s.email} · {labelStatus(s.role)} {s.blocked ? "· Blocked" : ""}</div>
                  <button type="button" className="button secondary small" disabled={working} onClick={() => change("PATCH", `/admin/staff/${s.id}`, { blocked: !s.blocked }, `${s.name} updated.`)}>{s.blocked ? "Restore" : "Revoke"}</button>
                </div>
              ))}
            </div> : <p className="muted">No staff accounts found.</p>}
          </section>
        </>}
        {!list && !["dashboard", "analytics", "products", "inventory", "coupons", "reviews", "customers", "content", "staff"].includes(section) && <section className="panel">
          <h2>Workspace controls</h2>
          <ul className="simple-list">{config.tasks.map((task) => <li key={task}>{task}</li>)}</ul>
          <p className="muted">This screen is a scaffold for the staff workflow.</p>
        </section>}
      </>}
    </main>
  </div>;
}
