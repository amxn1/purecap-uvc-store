"use client";

import { canFulfill } from "@/lib/order-status";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowLeft, ArrowUpRight, BarChart3, CircleDollarSign, ClipboardList, LayoutDashboard, MessageSquare,
  LayoutTemplate, LifeBuoy, LogOut, Package, Printer, ShieldCheck, ShoppingBag, Star, Tag, Truck, Upload, UsersRound, Warehouse,
} from "lucide-react";
import { api, downloadCsv, errorMessage, post } from "@/lib/api";
import { money, type HomeContent, type Product } from "@/lib/catalog";
import { useResource } from "@/lib/resource";
import { labelStatus, OrderSummary, OrderTable, type Order } from "./order-details";
import { useStore } from "./store-state";
import { ActivityReport, FeedbackInbox, type ActivityData, type FeedbackItem } from "./activity-report";

const adminSections = {
  dashboard: { title: "Overview", description: "Review performance, fulfillment and stock alerts.", path: "/dashboard", permission: "dashboard:read", tasks: ["Revenue by date", "Order status breakdown", "Low-stock inventory"] },
  products: { title: "Products", description: "Manage bottle listings, variants and approved claims.", path: "/products", permission: "catalog:read", tasks: ["Create, edit and archive products and variants", "Bulk image upload", "Publish approved claims"] },
  inventory: { title: "Inventory", description: "Track service spares and sellable inventory by batch.", path: "/inventory", permission: "inventory:read", tasks: ["Adjust stock by SKU", "Review low-stock alerts", "Quarantine and release batches"] },
  orders: { title: "Orders", description: "Find orders, review payment status and record fulfillment.", path: "/orders", permission: "orders:read", tasks: ["Process, ship and deliver orders", "Invoice preview", "Refund workflow"] },
  customers: { title: "Customers", description: "Look up customers and review order history.", path: "/customers", permission: "customers:read", tasks: ["View customer order history", "Block or unblock an account"] },
  support: { title: "Support", description: "Manage return, warranty and replacement cases.", path: "/support", permission: "support:read", tasks: ["Create return and warranty cases", "Update status and resolution"] },
  coupons: { title: "Coupons", description: "Manage discounts for the storefront.", path: "/coupons", permission: "coupons:read", tasks: ["Create and edit codes", "Configure limits", "Expire discounts"] },
  reviews: { title: "Reviews", description: "Review verified-purchase submissions.", path: "/reviews", permission: "reviews:moderate", tasks: ["Approve, reject or remove reviews", "Inspect rating and order eligibility"] },
  content: { title: "Homepage content", description: "Prepare and publish homepage updates.", path: "/content/home", permission: "content:read", tasks: ["Edit hero and banners", "Curate featured collections", "Preview approved testimonials"] },
  shipping: { title: "Shipping", description: "Record carrier and tracking IDs from an order.", path: "/orders", permission: "orders:read", tasks: ["Manual carrier and tracking", "Dispatch and delivery status"] },
  analytics: { title: "Analytics", description: "Track visits, registrations, purchases and service health.", path: "/analytics", permission: "analytics:read", tasks: ["Daily acquisition", "CSV export"] },
  feedback: { title: "Feedback", description: "The latest 50 private customer ratings and comments.", path: "/feedback", permission: "feedback:read", tasks: ["Read feedback"] },
  staff: { title: "Staff access", description: "Configure scoped access and review audit events.", path: "/staff", permission: null, tasks: ["Provision staff", "Assign restricted permissions", "Review sensitive activity"] },
} as const;
export type AdminSection = keyof typeof adminSections;

const adminIcons = {
  feedback: MessageSquare,
  dashboard: LayoutDashboard, products: Package, inventory: Warehouse, orders: ClipboardList, customers: UsersRound,
  support: LifeBuoy, coupons: Tag, reviews: Star, content: LayoutTemplate, shipping: Truck, analytics: BarChart3, staff: ShieldCheck,
};

const statuses = ["pending", "processing", "shipped", "delivered", "cancelled", "on_hold"];
const ticketStatuses = ["open", "in_progress", "resolved", "closed"];
const allStaffPermissions = [
  "dashboard:read",
  "analytics:read",
  "analytics:export",
  "feedback:read",
  "orders:read",
  "orders:write",
  "shipments:write",
  "refunds:write",
  "catalog:read",
  "catalog:write",
  "media:write",
  "inventory:read",
  "inventory:write",
  "inventory:quality",
  "coupons:read",
  "coupons:write",
  "reviews:moderate",
  "customers:read",
  "content:read",
  "content:write",
  "content:publish",
  "support:read",
  "support:write",
] as const;

type Invoice = {
  invoiceNumber: string;
  orderReference: string;
  issuedAt: string;
  currency: string;
  items: { variantId?: string; sku?: string; title: string; capacityMl?: number; color?: string; quantity: number; unitPricePaise: number; totalPaise: number }[];
  subtotalPaise: number;
  discountPaise: number;
  shippingPaise: number;
  totalPaise: number;
  shippingAddress?: { name: string; phone?: string; line1: string; line2?: string; city: string; state: string; pincode: string };
};

type SupportTicket = {
  id: string;
  orderId?: string;
  email: string;
  subject: string;
  reason?: string;
  status: string;
  resolution?: string;
  createdAt: string;
};

const actionItems = [
  { key: "refunds", label: "Pending refunds", href: "/admin/orders" },
  { key: "reviews", label: "Reviews awaiting moderation", href: "/admin/reviews" },
  { key: "support", label: "Open support cases", href: "/admin/support" },
  { key: "lowStock", label: "Low-stock variants", href: "/admin/inventory" },
] as const;

type Dashboard = {
  actionNeeded?: Partial<Record<(typeof actionItems)[number]["key"], number>>;
  services?: {
    checkout: boolean; gateway: string; webhook: boolean; authentication: boolean;
    email: string; delivery: boolean; https: boolean;
  };
  activity?: ActivityData;
  orders: number;
  paidOrders?: number;
  revenuePaise: number;
  refundedPaise?: number;
  netRevenuePaise?: number;
  lowStock: number;
  statusCounts: Record<string, number>;
  paymentStatusCounts?: Record<string, number>;
  dailyRevenue: { date: string; revenuePaise: number; refundedPaise?: number; netRevenuePaise?: number; orders?: number }[];
  topProducts: { variantId: string; title: string; quantity: number; revenuePaise?: number }[];
};

type InventoryLot = {
  id: string;
  variantId: string;
  kind?: "sellable" | "spare";
  sku: string;
  color?: string;
  capacityMl?: number;
  lotCode: string;
  onHand: number;
  reserved: number;
  held: number;
  lowStockThreshold?: number;
  status: string;
  holdReason?: string;
  vendorId?: string | null;
  vendorReport?: { quantity: number; at: string } | null;
};

type HoldImpact = {
  id: string;
  lotCode: string;
  affectedOrders: { id: string; reference: string; fulfillmentStatus: string }[];
  affectedShipments: { id: string; orderId: string; carrier: string; trackingId: string; status: string }[];
};

type AuditRecord = {
  id: string;
  action: string;
  targetType: string;
  targetId: string;
  metadata?: Record<string, unknown>;
  actor?: { id: string; name?: string; email?: string };
  createdAt: string;
};

type SubscribersResponse = {
  totalSubscribed: number;
  totalUnsubscribed: number;
  subscribers: { id: string; email: string; name?: string; source: string; status: string; subscribedAt?: string }[];
};

type MediaSignResult = {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  folder: string;
  files: { filename: string; ok: boolean; error?: string; signature: string; publicId: string }[];
};

function DashboardView({ data }: { data?: Dashboard }) {
  const services = data?.services;
  const actions = actionItems.filter(({ key }) => data?.actionNeeded?.[key] !== undefined);
  const max = Math.max(1, ...(data?.dailyRevenue.map((item) => item.revenuePaise) ?? []));
  return <>
    <div className="admin-kpis">
      <div className="kpi"><div><span>Orders</span><strong>{data ? `${data.orders}${data.paidOrders !== undefined ? ` (${data.paidOrders} paid)` : ""}` : "—"}</strong></div><span className="workspace-icon" aria-hidden="true"><ShoppingBag size={19} /></span></div>
      <div className="kpi"><div><span>Collected revenue</span><strong>{data ? money(data.revenuePaise) : "—"}</strong>{data && (data.refundedPaise ?? 0) > 0 && <small className="muted">Net {money(data.netRevenuePaise ?? data.revenuePaise)} · Refunded {money(data.refundedPaise ?? 0)}</small>}</div><span className="workspace-icon" aria-hidden="true"><CircleDollarSign size={19} /></span></div>
      <div className="kpi"><div><span>Low-stock variants</span><strong>{data?.lowStock ?? "—"}</strong></div><span className="workspace-icon" aria-hidden="true"><Warehouse size={19} /></span></div>
    </div>
    {actions.length > 0 && <section className="panel" aria-labelledby="action-needed-heading">
      <h2 id="action-needed-heading">Action needed</h2>
      <dl className="spec-list">
        {actions.map(({ key, label, href }) => <div key={key}>
          <dt><Link href={href}>{label}</Link></dt>
          <dd>{data?.actionNeeded?.[key]}</dd>
        </div>)}
      </dl>
    </section>}
    {services && <section className="panel">
      <h2>Store configuration</h2>
      <p className="muted">These checks show server settings. Confirm payment and email delivery with a test order.</p>
      <dl className="spec-list">
        <div><dt>New orders</dt><dd>{services.checkout ? "Enabled" : "Disabled"}</dd></div>
        <div><dt>Razorpay mode</dt><dd>{services.gateway}</dd></div>
        <div><dt>Webhook secret</dt><dd>{services.webhook ? "Configured" : "Missing or reused"}</dd></div>
        <div><dt>Sign-in settings</dt><dd>{services.authentication ? "Configured" : "Check secrets"}</dd></div>
        <div><dt>Account email</dt><dd>{services.email}</dd></div>
        <div><dt>Delivery PIN codes</dt><dd>{services.delivery ? "Configured" : "Missing"}</dd></div>
        <div><dt>Storefront HTTPS</dt><dd>{services.https ? "Configured" : "Check URLs"}</dd></div>
      </dl>
    </section>}
    <div className="two-columns">
      <section className="panel"><h2>Revenue by day</h2>
        {data?.dailyRevenue.length ? <ul className="revenue-chart" aria-label="Daily revenue">{data.dailyRevenue.map(({ date, revenuePaise, orders }) => <li key={date}>
          <span>{date}{orders !== undefined ? ` (${orders})` : ""}</span><meter min={0} max={max} value={revenuePaise} aria-label={`Revenue on ${date}`} /><strong>{money(revenuePaise)}</strong>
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
  const [selectedCustomer, setSelectedCustomer] = useState<{ id: string; name: string; email: string } | null>(null);
  const [productImageUrl, setProductImageUrl] = useState("/images/purecap-hero.webp");
  const [uploadedMedia, setUploadedMedia] = useState<{ url: string; name: string }[]>([]);
  const [uploadErrors, setUploadErrors] = useState<{ name: string; error: string }[]>([]);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [holdImpact, setHoldImpact] = useState<HoldImpact | null>(null);
  const [testimonialsDraft, setTestimonialsDraft] = useState<{ quote: string; author: string }[]>([]);
  const [abandonedSummary, setAbandonedSummary] = useState<string>("");
  const [updateSummary, setUpdateSummary] = useState<string>("");
  const router = useRouter();
  const config = adminSections[section];
  const SectionIcon = adminIcons[section];
  const permissions = staff?.user.permissions ?? [];
  const isSuperAdmin = staff?.user.role === "super_admin";
  const allowed = Boolean(staff && staff.user.role !== "vendor" && (isSuperAdmin || (config.permission && permissions.includes(config.permission))));
  const path = allowed ? (orderId ? `/admin/orders/${encodeURIComponent(orderId)}` : `/admin${config.path}${query ? `?${query}` : ""}`) : null;
  const result = useResource<Order[] | Order | Dashboard | unknown[]>(path, staff?.accessToken, revision);
  const invoiceResult = useResource<Invoice>(
    allowed && orderId ? `/admin/orders/${encodeURIComponent(orderId)}/invoice` : null,
    staff?.accessToken,
    revision,
  );
  const customerOrdersResult = useResource<Order[]>(
    allowed && section === "customers" && selectedCustomer ? `/admin/customers/${encodeURIComponent(selectedCustomer.id)}/orders` : null,
    staff?.accessToken,
    revision,
  );
  const productsForInventory = useResource<Product[]>(
    allowed && section === "inventory" ? "/admin/products" : null,
    staff?.accessToken,
    revision,
  );
  const vendors = useResource<{ id: string; name: string; email: string; role: string; blocked: boolean }[]>(
    isSuperAdmin && section === "inventory" ? "/admin/staff" : null,
    staff?.accessToken,
    revision,
  );
  const auditResult = useResource<AuditRecord[]>(
    allowed && section === "staff" && isSuperAdmin ? "/admin/audit" : null,
    staff?.accessToken,
    revision,
  );
  const subscribersResult = useResource<SubscribersResponse>(
    allowed && section === "staff" && isSuperAdmin ? "/admin/notifications/subscribers" : null,
    staff?.accessToken,
    revision,
  );

  useEffect(() => {
    if (section !== "content" || !result.data || Array.isArray(result.data) || !("draft" in result.data || "published" in result.data)) {
      return;
    }
    const homeDoc = result.data as { draft?: HomeContent; published?: HomeContent };
    const initial = homeDoc.draft?.testimonials ?? homeDoc.published?.testimonials ?? [];
    setTestimonialsDraft(initial);
  }, [section, result.data]);

  async function logout() {
    try {
      await post("/admin/auth/logout", {});
      setSession("staff", null);
      router.push("/admin/login");
    } catch (error) { setMessage(errorMessage(error)); }
  }

  const [couponType, setCouponType] = useState("percent");
  const refundKeys = useRef(new Map<string, string>());

  async function change<T = unknown>(method: "POST" | "PUT" | "PATCH" | "DELETE", targetPath: string, body: unknown, success: string): Promise<T | null> {
    const confirmation = method === "DELETE" ? "Remove or archive this item?"
      : targetPath.endsWith("/reconcile") ? "Check Razorpay and apply the confirmed refund status to this order?"
      : targetPath.endsWith("/refunds") ? "Submit this refund to Razorpay?"
      : targetPath.includes("/notifications/") ? "Send this email campaign to eligible recipients?"
      : targetPath.endsWith("/publish") ? "Publish these homepage changes?"
      : targetPath.endsWith("/shipments") ? "Confirm this shipment and deduct stock?"
      : targetPath.endsWith("/hold") ? "Place this inventory lot on hold?"
      : targetPath.includes("/staff/") || targetPath.includes("/customers/") ? "Change this account’s access?"
      : null;
    if (confirmation && !window.confirm(confirmation)) return null;
    setWorking(true);
    setMessage("");
    try {
      const response = await api<T>(targetPath, { method, token: staff?.accessToken, body: body === undefined ? undefined : JSON.stringify(body) });
      setRevision((value) => value + 1);
      setMessage(success);
      return response?.data ?? null;
    } catch (error) {
      if (targetPath.endsWith("/refunds")) setRevision((value) => value + 1);
      setMessage(errorMessage(error));
      return null;
    } finally { setWorking(false); }
  }

  async function createProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const priceInr = Number(fields.get("priceInr") || 2999);
    const rawClaims = String(fields.get("approvedClaims") || "").split("\n").map((c) => c.trim()).filter(Boolean);
    const saved = await change("POST", "/admin/products", {
      title: String(fields.get("title") || "").trim(),
      slug: String(fields.get("slug") || "").trim() || undefined,
      shortDescription: String(fields.get("shortDescription") || "").trim(),
      status: String(fields.get("status") || "published"),
      color: String(fields.get("color") || "Forest").trim(),
      colorCode: String(fields.get("colorCode") || "#2d4c37").trim(),
      backdropColor: String(fields.get("backdropColor") || "#9BB89F").trim(),
      capacityMl: Number(fields.get("capacityMl") || 500),
      pricePaise: Math.round(priceInr * 100),
      availableQuantity: Number(fields.get("availableQuantity") || 12),
      featured: fields.get("featured") === "on",
      imageUrl: String(fields.get("imageUrl") || "").trim() || "/images/purecap-hero.webp",
      ...(rawClaims.length ? { approvedClaims: rawClaims } : {}),
    }, "Product saved to MongoDB.");
    if (!saved) return;
    form.reset();
    setProductImageUrl("/images/purecap-hero.webp");
  }

  async function uploadMedia(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!staff) return;
    const form = event.currentTarget;
    const fileInput = form.elements.namedItem("file") as HTMLInputElement | null;
    const files = Array.from(fileInput?.files ?? []);
    if (!files.length) {
      setMessage("Choose one or more image files to upload.");
      return;
    }
    setUploadingMedia(true);
    setMessage("");
    setUploadErrors([]);
    try {
      const { data: sig } = await post<MediaSignResult>(
        "/admin/media/sign",
        {
          folder: "purecap",
          files: files.map((file) => ({
            filename: file.name,
            contentType: file.type || "application/octet-stream",
            sizeBytes: file.size,
          })),
        },
        staff.accessToken,
      );

      const newUploads: { url: string; name: string }[] = [];
      const newErrors: { name: string; error: string }[] = [];

      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        const fileCheck = sig.files?.[i];
        if (fileCheck && !fileCheck.ok) {
          newErrors.push({ name: file.name, error: fileCheck.error || "Rejected by upload policy." });
          continue;
        }
        try {
          const body = new FormData();
          body.append("file", file);
          body.append("api_key", sig.apiKey);
          body.append("timestamp", String(sig.timestamp));
          body.append("folder", sig.folder);
          body.append("public_id", fileCheck.publicId);
          body.append("overwrite", "false");
          body.append("signature", fileCheck.signature);
          const uploadResponse = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(sig.cloudName)}/image/upload`, {
            method: "POST",
            body,
          });
          const payload = await uploadResponse.json().catch(() => null);
          if (!uploadResponse.ok || !payload?.secure_url) {
            throw new Error(payload?.error?.message || "Cloudinary upload failed.");
          }
          newUploads.push({ url: String(payload.secure_url), name: file.name });
        } catch (err) {
          newErrors.push({ name: file.name, error: errorMessage(err) });
        }
      }

      if (newUploads.length) {
        setProductImageUrl(newUploads[0].url);
        setUploadedMedia((prev) => [...newUploads, ...prev]);
      }
      setUploadErrors(newErrors);
      setMessage(`Uploaded ${newUploads.length} of ${files.length} file(s).${newErrors.length ? ` ${newErrors.length} failed.` : ""}`);
      form.reset();
    } catch (error) {
      setMessage(errorMessage(error));
    } finally {
      setUploadingMedia(false);
    }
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

  async function exportAnalytics(acquisition = false) {
    if (!staff) return;
    setWorking(true);
    setMessage("");
    try { await downloadCsv(`/admin/analytics/${acquisition ? "acquisition" : "export"}${query ? `?${query}` : ""}`, staff.accessToken, acquisition ? "purecap-acquisition.csv" : "purecap-revenue.csv"); }
    catch (error) { setMessage(errorMessage(error)); }
    finally { setWorking(false); }
  }

  async function holdLot(lot: InventoryLot, reason: string) {
    const data = await change<{
      id: string;
      status: string;
      affectedOrders?: HoldImpact["affectedOrders"];
      affectedShipments?: HoldImpact["affectedShipments"];
    }>("POST", `/admin/inventory/${lot.id}/hold`, reason ? { reason } : {}, `Lot ${lot.lotCode} placed on hold.`);
    if (data) {
      setHoldImpact({
        id: lot.id,
        lotCode: lot.lotCode,
        affectedOrders: data.affectedOrders ?? [],
        affectedShipments: data.affectedShipments ?? [],
      });
    }
  }

  async function runAbandonedCarts() {
    const summary = await change<{ processed: number; sent: number; skipped: number }>(
      "POST",
      "/admin/notifications/abandoned-carts",
      { olderThanHours: 24 },
      "Processed abandoned-cart reminders.",
    );
    if (summary) {
      setAbandonedSummary(`Processed ${summary.processed} stale cart(s): ${summary.sent} sent, ${summary.skipped} skipped.`);
    }
  }

  async function sendProductAnnouncement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const productSlug = String(fields.get("productSlug") || "").trim();
    const summary = await change<{ campaignId: string; processed: number; sent: number; skipped: number }>(
      "POST",
      "/admin/notifications/product-updates",
      {
        subject: String(fields.get("subject") || "").trim(),
        headline: String(fields.get("headline") || "").trim(),
        message: String(fields.get("message") || "").trim(),
        ...(productSlug ? { productSlug } : {}),
      },
      "Product update campaign processed.",
    );
    if (summary) {
      setUpdateSummary(`Campaign ${summary.campaignId}: ${summary.sent} sent, ${summary.skipped} skipped out of ${summary.processed} opted-in subscriber(s).`);
      form.reset();
    }
  }

  if (restoring || !staff) return <main id="main" className="admin-login staff-gate"><section className="panel form-panel security-form">
    <span className="workspace-icon" aria-hidden="true"><ShieldCheck size={24} strokeWidth={1.65} /></span>
    <h1>PureCap staff console</h1>
    {restoring ? <p role="status">Checking staff session…</p> : <><p>Sign in with an authorized staff account.</p><Link className="button" href="/admin/login">Staff sign-in</Link></>}
  </section></main>;

  if (staff.user.role === "vendor") return <main id="main" className="admin-login staff-gate">
    <section className="panel form-panel security-form">
      <h1>Vendor account</h1>
      <Link className="button" href="/vendor">Open vendor dashboard</Link>
    </section>
  </main>;

  const list = section === "orders" || section === "shipping";
  const order = orderId && result.data && "reference" in result.data ? result.data : null;
  const dashboardData = result.data && "dailyRevenue" in result.data ? result.data : undefined;
  const canShip = isSuperAdmin || permissions.includes("shipments:write");
  const canProcess = isSuperAdmin || permissions.includes("orders:write");
  const canRefund = isSuperAdmin || permissions.includes("refunds:write");
  const canExport = isSuperAdmin || permissions.includes("analytics:export");
  const canUploadMedia = isSuperAdmin || permissions.includes("media:write");
  const canWriteCatalog = isSuperAdmin || permissions.includes("catalog:write");
  const canWriteInventory = isSuperAdmin || permissions.includes("inventory:write");
  const canQualityInventory = isSuperAdmin || permissions.includes("inventory:quality");
  const canWriteCoupons = isSuperAdmin || permissions.includes("coupons:write");
  const canWriteSupport = isSuperAdmin || permissions.includes("support:write");
  const canWriteContent = isSuperAdmin || permissions.includes("content:write");
  const canPublishContent = isSuperAdmin || permissions.includes("content:publish");

  return <div className="admin-layout staff-workspace">
    <aside className="admin-sidebar">
      <Link href="/admin" className="wordmark" aria-label="PureCap staff overview">purecap<span className="wordmark-dot">.</span></Link>
      <div className="staff-identity"><span className="workspace-icon" aria-hidden="true"><ShieldCheck size={19} strokeWidth={1.7} /></span>
        <div><strong>{staff.user.name}</strong><p>{labelStatus(staff.user.role)}</p></div></div>
      <nav className="list-nav" aria-label="Staff tools">
        {(Object.keys(adminSections) as AdminSection[]).filter((item) => isSuperAdmin ||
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
        {section === "feedback" && Array.isArray(result.data) && <FeedbackInbox items={result.data as FeedbackItem[]} />}
        {section === "analytics" && <>
          <form className="panel admin-filter" onSubmit={filter}>
            <label>From (UTC)<input type="date" name="from" /></label>
            <label>Through (UTC)<input type="date" name="to" /></label>
            <button className="button">Apply dates</button>
            {canExport && <button className="button secondary" type="button" disabled={working} onClick={() => exportAnalytics()}>Export revenue CSV</button>}
            {canExport && <button className="button secondary" type="button" disabled={working} onClick={() => exportAnalytics(true)}>Export acquisition CSV</button>}
          </form>
          {dashboardData?.activity && <ActivityReport activity={dashboardData.activity} />}
          <div className="admin-tools"><DashboardView data={dashboardData} /></div>
          <section className="panel admin-tools"><h2>Top-selling variants</h2>
            {dashboardData?.topProducts.length ? <ul className="stack-list">{dashboardData.topProducts.map((item) => <li key={item.variantId}>{item.title} · {item.quantity} units{item.revenuePaise !== undefined ? ` · ${money(item.revenuePaise)}` : ""}</li>)}</ul> : <p className="muted">No sales have been recorded in this date range.</p>}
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
          {canFulfill(order) && order.fulfillmentStatus === "pending" && canProcess && <button type="button" className="button" disabled={working}
            onClick={() => change("PATCH", `/admin/orders/${orderId}/status`, { status: "processing" }, "Order moved to processing.")}>Move to processing</button>}
          {canFulfill(order) && order.fulfillmentStatus === "processing" && canShip && <details className="admin-tools"><summary>Record shipment</summary>
            <form method="post" className="stack-form" onSubmit={ship}>
              <label>Carrier<input name="carrier" maxLength={100} required /></label>
              <label>Tracking ID<input name="trackingId" maxLength={160} required /></label>
              <label>Tracking URL<input name="trackingUrl" type="url" placeholder="https://" /></label>
              <button className="button" disabled={working}>Mark shipped</button>
            </form>
          </details>}
          {canShip && order.shipments?.filter(({ status }) => status === "shipped").map((shipment) => <button
            key={shipment.id} type="button" className="button" disabled={working} onClick={() => change("PATCH", `/admin/shipments/${shipment.id}`, { status: "delivered" }, "Delivery recorded.")}>Mark delivered</button>)}
          <div className="admin-tools">
            <h2>Invoice</h2>
            {invoiceResult.loading && <p role="status">Loading invoice…</p>}
            {invoiceResult.error && <p className="notice" role="status">{invoiceResult.error}</p>}
            {invoiceResult.data && (
              <details className="admin-tools" open>
                <summary>Invoice {invoiceResult.data.invoiceNumber}</summary>
                <div className="stack-form" style={{ marginTop: "12px" }}>
                  <p className="muted">
                    Order {invoiceResult.data.orderReference} · Issued {new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(new Date(invoiceResult.data.issuedAt))}
                  </p>
                  {invoiceResult.data.shippingAddress && (
                    <p style={{ fontSize: "14px" }}>
                      <strong>Ship to:</strong> {invoiceResult.data.shippingAddress.name}, {invoiceResult.data.shippingAddress.line1}
                      {invoiceResult.data.shippingAddress.line2 ? `, ${invoiceResult.data.shippingAddress.line2}` : ""}, {invoiceResult.data.shippingAddress.city}, {invoiceResult.data.shippingAddress.state} {invoiceResult.data.shippingAddress.pincode}
                      {invoiceResult.data.shippingAddress.phone ? ` · ${invoiceResult.data.shippingAddress.phone}` : ""}
                    </p>
                  )}
                  <div className="admin-table-wrap">
                    <table className="admin-table">
                      <thead><tr><th>Item</th><th>SKU</th><th>Qty</th><th>Unit</th><th>Total</th></tr></thead>
                      <tbody>
                        {invoiceResult.data.items.map((line, index) => (
                          <tr key={`${line.sku ?? line.title}-${index}`}>
                            <td>{line.title}{line.color ? ` · ${line.color}` : ""}{line.capacityMl ? ` · ${line.capacityMl} mL` : ""}</td>
                            <td>{line.sku ?? "—"}</td>
                            <td>{line.quantity}</td>
                            <td>{money(line.unitPricePaise, invoiceResult.data!.currency)}</td>
                            <td>{money(line.totalPaise, invoiceResult.data!.currency)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <dl className="spec-list">
                    <div><dt>Subtotal</dt><dd>{money(invoiceResult.data.subtotalPaise, invoiceResult.data.currency)}</dd></div>
                    {invoiceResult.data.discountPaise > 0 && <div><dt>Discount</dt><dd>−{money(invoiceResult.data.discountPaise, invoiceResult.data.currency)}</dd></div>}
                    <div><dt>Shipping</dt><dd>{money(invoiceResult.data.shippingPaise, invoiceResult.data.currency)}</dd></div>
                    <div><dt>Invoice total</dt><dd><strong>{money(invoiceResult.data.totalPaise, invoiceResult.data.currency)}</strong></dd></div>
                  </dl>
                  <div className="button-row">
                    <button type="button" className="button secondary small" onClick={() => window.print()}>
                      <Printer size={15} aria-hidden="true" /> Print invoice
                    </button>
                  </div>
                </div>
              </details>
            )}
          </div>
          <div className="admin-tools">
            <h2>Payments &amp; Refunds</h2>
            {order.paymentAttempts?.length ? (
              <ul className="stack-list">
                {order.paymentAttempts.map((attempt) => (
                  <li key={attempt.id}>
                    <strong>{attempt.provider.toUpperCase()}</strong> · {labelStatus(attempt.status)} · {money(attempt.amountPaise, order.currency)}
                    {attempt.providerOrderId ? ` · Order ${attempt.providerOrderId}` : ""}
                    {attempt.providerPaymentId ? ` · Payment ${attempt.providerPaymentId}` : ""}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">No provider payment attempts recorded for this order.</p>
            )}
            {Boolean(order.refunds?.length) && (
              <div className="admin-tools">
                <strong>Refund history ({money(order.refundedPaise ?? 0, order.currency)} refunded)</strong>
                <ul className="stack-list">
                  {order.refunds?.map((r) => (
                    <li key={r.id}>
                      {money(r.amountPaise, order.currency)} · {labelStatus(r.status)}
                      {r.providerRefundId ? ` · ${r.providerRefundId}` : ""}
                      {r.reason ? ` · ${r.reason}` : ""}
                      {canRefund && r.status === "pending" && (
                        <form className="inline-input" onSubmit={event => {
                          event.preventDefault();
                          const providerRefundId = new FormData(event.currentTarget).get("providerRefundId");
                          void change("POST", "/admin/refunds/" + r.id + "/reconcile",
                            providerRefundId ? { providerRefundId } : {}, "Refund status checked with Razorpay.");
                        }}>
                          {!r.providerRefundId && <input name="providerRefundId" aria-label="Razorpay refund ID"
                            placeholder="rfnd_…" pattern="rfnd_[A-Za-z0-9_\-]+" maxLength={155} required />}
                          <button type="submit" disabled={working} className="button secondary small">Check refund status</button>
                        </form>
                      )}
                      {canRefund && r.retryKey && (
                        <button type="button" disabled={working} className="button secondary small"
                          onClick={() => change("POST", `/admin/orders/${orderId}/refunds`,
                            { idempotencyKey: r.retryKey }, "Refund request retried. Check its status below.")}>
                          Retry unconfirmed refund
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {canRefund && !order.refunds?.some((r) => r.status === "pending") && ["paid", "partially_refunded"].includes(order.paymentStatus) && (order.totalPaise - (order.refundedPaise ?? 0)) > 0 && (
              <details className="admin-tools">
                <summary>Issue Razorpay refund (remaining {money(order.totalPaise - (order.refundedPaise ?? 0), order.currency)})</summary>
                <form
                  className="stack-form"
                  style={{ marginTop: "10px", maxWidth: "420px" }}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    const amountInr = Number(f.get("amountInr") || 0);
                    const reason = String(f.get("reason") || "").trim();
                    const intent = JSON.stringify([orderId, amountInr, reason]);
                    const idempotencyKey = refundKeys.current.get(intent) ?? crypto.randomUUID();
                    refundKeys.current.set(intent, idempotencyKey);
                    void change("POST", `/admin/orders/${orderId}/refunds`, {
                      amountPaise: Math.round(amountInr * 100),
                      ...(reason ? { reason } : {}),
                      idempotencyKey,
                    }, "Refund request recorded. Check refund history for its status.").then(saved => { if (saved) refundKeys.current.delete(intent); });
                  }}
                >
                  <label>Refund amount (INR ₹)
                    <input
                      name="amountInr"
                      type="number"
                      min="0.01"
                      max={((order.totalPaise - (order.refundedPaise ?? 0)) / 100).toFixed(2)}
                      step="0.01"
                      defaultValue={((order.totalPaise - (order.refundedPaise ?? 0)) / 100).toFixed(2)}
                      required
                    />
                  </label>
                  <label>Reason<input name="reason" placeholder="Customer return / quality issue" maxLength={500} /></label>
                  <button className="button secondary small" disabled={working}>Process refund</button>
                </form>
              </details>
            )}
          </div>
        </section>}
        {section === "products" && <>
          {canWriteCatalog && (
            <section className="panel">
              <h2>Add bottle product</h2>
              <p className="muted">Changes save directly to MongoDB and update the storefront.</p>
              <form method="post" className="stack-form" onSubmit={createProduct}>
                <div className="two-columns">
                  <label>Product name<input name="title" placeholder="PureCap Terra" required maxLength={120} /></label>
                  <label>URL slug (optional)<input name="slug" placeholder="purecap-terra" maxLength={100} /></label>
                </div>
                <label>Short description<input name="shortDescription" placeholder="Vacuum-insulated 500 mL bottle with closed-cap UV-C cycle." required maxLength={300} /></label>
                <label>Product image URL<input name="imageUrl" value={productImageUrl} onChange={(e) => setProductImageUrl(e.target.value)} maxLength={500} required /></label>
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
                <div className="two-columns">
                  <label>Publish status<select name="status" defaultValue="published"><option value="published">Published</option><option value="draft">Draft</option></select></label>
                  <label>Approved claims (one per line)<textarea name="approvedClaims" rows={2} placeholder="Closed-cap manual UV-C cycle" /></label>
                </div>
                <label className="checkbox"><input name="featured" type="checkbox" defaultChecked /> Show on homepage 3D slider</label>
                <button className="button" disabled={working}>{working ? "Saving…" : "Add product"}</button>
              </form>
            </section>
          )}
          {canUploadMedia && (
            <section className="panel admin-tools">
              <h2>Bulk media upload (Cloudinary)</h2>
              <p className="muted">Validate JPEG/PNG/WebP/AVIF files up to 10 MB via signed uploads and review per-file results.</p>
              <form method="post" className="stack-form" onSubmit={uploadMedia}>
                <label>Image files<input name="file" type="file" accept="image/jpeg,image/png,image/webp,image/avif" multiple required /></label>
                <button className="button secondary" disabled={uploadingMedia}>
                  <Upload size={16} aria-hidden="true" /> {uploadingMedia ? "Uploading…" : "Upload selected images"}
                </button>
              </form>
              {uploadErrors.length > 0 && (
                <ul className="stack-list" style={{ marginTop: "12px" }}>
                  {uploadErrors.map((err, idx) => (
                    <li key={`${err.name}-${idx}`} style={{ color: "#8e3629", fontSize: "13px" }}>
                      <strong>{err.name}</strong> · {err.error}
                    </li>
                  ))}
                </ul>
              )}
              {uploadedMedia.length > 0 && (
                <ul className="stack-list" style={{ marginTop: "12px" }}>
                  {uploadedMedia.map((media) => (
                    <li key={media.url} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
                      <span style={{ fontSize: "13px", overflowWrap: "anywhere" }}><strong>{media.name}</strong> · {media.url}</span>
                      <button type="button" className="button secondary small" onClick={() => setProductImageUrl(media.url)}>Use for new product</button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
          <section className="panel admin-tools">
            <h2>Live catalog ({Array.isArray(result.data) ? result.data.length : 0})</h2>
            {Array.isArray(result.data) && result.data.length > 0 ? (
              <div className="stack-list">
                {(result.data as Product[]).map((item) => {
                  const v = item.variants[0];
                  return (
                    <div key={item.id} style={{ paddingBlock: "14px", borderBottom: "1px solid var(--line)" }}>
                      <div className="cart-row" style={{ justifyContent: "space-between", paddingBottom: 0, borderBottom: 0 }}>
                        <div>
                          <strong>{item.title}</strong> <span className="muted">/{item.slug} · {item.status ?? "published"}</span>
                          <p className="muted" style={{ fontSize: "13px", marginTop: "2px" }}>
                            {item.variants.length} variant(s)
                            {v ? ` · Starting ${v.capacityMl} mL ${v.color} · ${money(v.pricePaise, v.currency)}` : ""}
                            {item.featured ? " · Featured" : ""}
                          </p>
                        </div>
                        {canWriteCatalog && (
                          <div className="button-row">
                            {uploadedMedia.length > 0 && (
                              <button
                                type="button"
                                className="button secondary small"
                                disabled={working}
                                onClick={() => change("PATCH", `/admin/products/${encodeURIComponent(item.id)}`, { imageUrl: uploadedMedia[0].url }, `Updated ${item.title} image.`)}
                              >
                                Apply latest upload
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
                              onClick={() => change("DELETE", `/admin/products/${encodeURIComponent(item.id)}`, undefined, `Archived or removed ${item.title}.`)}
                            >
                              Archive / Remove
                            </button>
                          </div>
                        )}
                      </div>
                      {canWriteCatalog && (
                        <details className="admin-tools">
                          <summary>Edit product & variants ({item.variants.length})</summary>
                          <div className="stack-form" style={{ marginTop: "12px" }}>
                            <form
                              key={`${item.id}-${item.title}-${item.status ?? "published"}`}
                              className="stack-form"
                              onSubmit={(e) => {
                                e.preventDefault();
                                const f = new FormData(e.currentTarget);
                                const claims = String(f.get("approvedClaims") || "").split("\n").map((c) => c.trim()).filter(Boolean);
                                void change("PATCH", `/admin/products/${encodeURIComponent(item.id)}`, {
                                  title: String(f.get("title") || "").trim(),
                                  shortDescription: String(f.get("shortDescription") || "").trim(),
                                  status: String(f.get("status") || "published"),
                                  backdropColor: String(f.get("backdropColor") || "#9BB89F").trim(),
                                  imageUrl: String(f.get("imageUrl") || "").trim(),
                                  approvedClaims: claims,
                                }, `Updated ${item.title}.`);
                              }}
                            >
                              <div className="two-columns">
                                <label>Title<input name="title" defaultValue={item.title} required maxLength={160} /></label>
                                <label>Status
                                  <select name="status" defaultValue={item.status ?? "published"}>
                                    <option value="published">Published</option>
                                    <option value="draft">Draft</option>
                                    <option value="archived">Archived</option>
                                  </select>
                                </label>
                              </div>
                              <label>Short description<input name="shortDescription" defaultValue={item.shortDescription} maxLength={320} /></label>
                              <div className="two-columns">
                                <label>Image URL<input name="imageUrl" defaultValue={item.gallery[0]?.url || "/images/purecap-hero.webp"} maxLength={500} /></label>
                                <label>Hero backdrop colour<input name="backdropColor" type="color" defaultValue={item.backdropColor || "#9BB89F"} /></label>
                              </div>
                              <label>Approved claims (one per line)<textarea name="approvedClaims" rows={2} defaultValue={(item.approvedClaims ?? []).join("\n")} /></label>
                              <button className="button secondary small" disabled={working}>Save product details</button>
                            </form>

                            <div className="admin-tools">
                              <strong>Variants</strong>
                              {item.variants.map((variant) => (
                                <form
                                  key={`${variant.id}-${variant.pricePaise}-${variant.availableQuantity}-${variant.status ?? "active"}`}
                                  className="admin-filter"
                                  style={{ marginTop: "8px", paddingBottom: "8px", borderBottom: "1px solid var(--line)" }}
                                  onSubmit={(e) => {
                                    e.preventDefault();
                                    const f = new FormData(e.currentTarget);
                                    void change("PATCH", `/admin/variants/${encodeURIComponent(variant.id)}`, {
                                      pricePaise: Math.round(Number(f.get("priceInr") || 2999) * 100),
                                      availableQuantity: Number(f.get("availableQuantity") || 0),
                                      status: String(f.get("status") || "active"),
                                    }, `Updated ${variant.sku}.`);
                                  }}
                                >
                                  <span style={{ fontSize: "13px", minWidth: "160px" }}><strong>{variant.sku}</strong> · {variant.capacityMl} mL · {variant.color}</span>
                                  <label>Price (₹)<input name="priceInr" type="number" min="1" step="1" defaultValue={Math.round(variant.pricePaise / 100)} style={{ width: "100px" }} /></label>
                                  <label>Stock<input name="availableQuantity" type="number" min="0" defaultValue={variant.availableQuantity} style={{ width: "84px" }} /></label>
                                  <label>Status
                                    <select name="status" defaultValue={variant.status ?? "active"}>
                                      <option value="active">Active</option>
                                      <option value="draft">Draft</option>
                                      <option value="archived">Archived</option>
                                    </select>
                                  </label>
                                  <button className="button secondary small" disabled={working}>Save</button>
                                  <button
                                    type="button"
                                    className="button small"
                                    style={{ background: "#8e3629", borderColor: "#8e3629" }}
                                    disabled={working}
                                    onClick={() => change("DELETE", `/admin/variants/${encodeURIComponent(variant.id)}`, undefined, `Removed or archived ${variant.sku}.`)}
                                  >
                                    Archive / Remove
                                  </button>
                                </form>
                              ))}
                            </div>

                            <form
                              className="admin-filter"
                              style={{ marginTop: "10px" }}
                              onSubmit={async (e) => {
                                e.preventDefault();
                                const f = new FormData(e.currentTarget);
                                const sku = String(f.get("sku") || "").trim();
                                const form = e.currentTarget;
                                const saved = await change("POST", `/admin/products/${encodeURIComponent(item.id)}/variants`, {
                                  ...(sku ? { sku } : {}),
                                  capacityMl: Number(f.get("capacityMl") || 500),
                                  color: String(f.get("color") || "Slate").trim(),
                                  colorCode: String(f.get("colorCode") || "#39566e").trim(),
                                  pricePaise: Math.round(Number(f.get("priceInr") || 2999) * 100),
                                  availableQuantity: Number(f.get("availableQuantity") || 10),
                                }, `Added variant to ${item.title}.`);
                                if (saved) form.reset();
                              }}
                            >
                              <label>New SKU (optional)<input name="sku" placeholder="PC-ONE-750-SLATE" maxLength={64} /></label>
                              <label>mL<input name="capacityMl" type="number" min="100" max="5000" defaultValue="750" style={{ width: "86px" }} required /></label>
                              <label>Colour<input name="color" defaultValue="Slate" maxLength={40} style={{ width: "100px" }} required /></label>
                              <label>Swatch<input name="colorCode" type="color" defaultValue="#39566e" /></label>
                              <label>Price (₹)<input name="priceInr" type="number" min="1" defaultValue="3499" style={{ width: "100px" }} required /></label>
                              <label>Stock<input name="availableQuantity" type="number" min="0" defaultValue="10" style={{ width: "80px" }} required /></label>
                              <button className="button secondary small" disabled={working}>Add variant</button>
                            </form>
                          </div>
                        </details>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : <p className="muted">No products in MongoDB yet.</p>}
          </section>
        </>}
        {section === "inventory" && <>
          <form className="panel admin-filter" onSubmit={filter}>
            <label>Stock type
              <select name="kind" defaultValue="">
                <option value="">All lots</option>
                <option value="sellable">Sellable stock</option>
                <option value="spare">Service spares</option>
              </select>
            </label>
            <button className="button secondary">Filter</button>
          </form>
          {canWriteInventory && Array.isArray(productsForInventory.data) && productsForInventory.data.length > 0 && (
            <section className="panel admin-tools">
              <h2>Receive inventory lot or service spares</h2>
              <form
                className="admin-filter"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  const form = e.currentTarget;
                  const saved = await change("POST", "/admin/inventory", {
                    variantId: String(f.get("variantId") || ""),
                    kind: String(f.get("kind") || "sellable"),
                    lotCode: String(f.get("lotCode") || "").trim(),
                    onHand: Number(f.get("onHand") || 0),
                    lowStockThreshold: Number(f.get("lowStockThreshold") || 5),
                    reason: String(f.get("reason") || "").trim() || undefined,
                  }, "Inventory lot created.");
                  if (saved) form.reset();
                }}
              >
                <label>Variant
                  <select name="variantId" required>
                    {productsForInventory.data.flatMap((p) => p.variants.map((v) => (
                      <option key={v.id} value={v.id}>{p.title} · {v.sku} ({v.capacityMl} mL {v.color})</option>
                    )))}
                  </select>
                </label>
                <label>Type
                  <select name="kind" defaultValue="sellable">
                    <option value="sellable">Sellable</option>
                    <option value="spare">Service spare</option>
                  </select>
                </label>
                <label>Lot code<input name="lotCode" placeholder="LOT-2026-01" required maxLength={100} /></label>
                <label>On hand<input name="onHand" type="number" min="0" defaultValue="10" style={{ width: "86px" }} required /></label>
                <label>Low threshold<input name="lowStockThreshold" type="number" min="0" defaultValue="5" style={{ width: "92px" }} /></label>
                <button className="button" disabled={working}>Receive lot</button>
              </form>
            </section>
          )}
          {holdImpact && (
            <section className="panel admin-tools">
              <h2>Quality hold impact · Lot {holdImpact.lotCode}</h2>
              <p className="muted" style={{ fontSize: "13px" }}>
                Affected allocated orders: {holdImpact.affectedOrders.length} · Affected shipped/delivered shipments: {holdImpact.affectedShipments.length}
              </p>
              {holdImpact.affectedOrders.length > 0 && (
                <ul className="stack-list">
                  {holdImpact.affectedOrders.map((o) => (
                    <li key={o.id}><Link className="text-link" href={`/admin/orders/${o.id}`}>{o.reference}</Link> · {labelStatus(o.fulfillmentStatus)}</li>
                  ))}
                </ul>
              )}
            </section>
          )}
          <section className="panel admin-tools">
            <h2>Inventory lots</h2>
            {Array.isArray(result.data) && result.data.length > 0 ? <div className="stack-list">
              {(result.data as InventoryLot[]).map((lot) => (
                <div key={lot.id} style={{ paddingBlock: "10px", borderBottom: "1px solid var(--line)" }}>
                  <div className="cart-row" style={{ justifyContent: "space-between", paddingBottom: 0, borderBottom: 0 }}>
                    <div>
                      <strong>{lot.sku}</strong> · Lot {lot.lotCode} · <span className="muted">{lot.kind === "spare" ? "Service spare" : "Sellable"}</span>
                      <p className="muted" style={{ fontSize: "13px" }}>
                        On hand: {lot.onHand} · Reserved: {lot.reserved} · Held: {lot.held} · Threshold: {lot.lowStockThreshold ?? 5} · Status: {lot.status}
                        {lot.holdReason ? ` (${lot.holdReason})` : ""}
                      </p>
                    </div>
                    <div className="button-row">
                      {canWriteInventory && (
                        <button type="button" className="button secondary small" disabled={working} onClick={() => change("PATCH", `/admin/inventory/${lot.id}`, { onHand: lot.onHand + 5 }, `Added 5 units to ${lot.sku}.`)}>+5 Stock</button>
                      )}
                      {canQualityInventory && (
                        lot.status === "held" ? (
                          <button type="button" className="button secondary small" disabled={working} onClick={() => change("POST", `/admin/inventory/${lot.id}/release`, {}, `Released ${lot.lotCode}.`)}>Release</button>
                        ) : (
                          <button type="button" className="button secondary small" disabled={working} onClick={() => void holdLot(lot, "Quality inspection hold")}>Hold batch</button>
                        )
                      )}
                    </div>
                  </div>
                  {lot.vendorReport && <p>Vendor report: {lot.vendorReport.quantity} units available to supply · {new Date(lot.vendorReport.at).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}</p>}
                  {isSuperAdmin && vendors.error && <p role="alert">{vendors.error}</p>}
                  {isSuperAdmin && vendors.data && (
                    <form method="post" className="admin-filter" key={lot.vendorId ?? "unassigned"} onSubmit={event => {
                      event.preventDefault();
                      const vendorId = String(new FormData(event.currentTarget).get("vendorId") || "") || null;
                      void change("PUT", `/admin/inventory/${lot.id}/vendor`, { vendorId }, "Vendor assignment saved.");
                    }}>
                      <label>Vendor for lot {lot.lotCode}
                        <select name="vendorId" defaultValue={lot.vendorId ?? ""}>
                          <option value="">Unassigned</option>
                          {vendors.data.filter(vendor => vendor.role === "vendor" && (!vendor.blocked || vendor.id === lot.vendorId)).map(vendor => (
                            <option key={vendor.id} value={vendor.id} disabled={vendor.blocked}>{vendor.name} ({vendor.email})</option>
                          ))}
                        </select>
                      </label>
                      <button className="button secondary small" disabled={working}>Save assignment</button>
                    </form>
                  )}
                  {canWriteInventory && (
                    <details className="admin-tools">
                      <summary>Adjust stock / threshold / hold reason</summary>
                      <form
                        key={`${lot.id}-${lot.onHand}-${lot.lowStockThreshold ?? 5}`}
                        className="admin-filter"
                        style={{ marginTop: "8px" }}
                        onSubmit={(e) => {
                          e.preventDefault();
                          const f = new FormData(e.currentTarget);
                          void change("PATCH", `/admin/inventory/${lot.id}`, {
                            onHand: Number(f.get("onHand") || 0),
                            lowStockThreshold: Number(f.get("lowStockThreshold") || 5),
                            reason: String(f.get("reason") || "").trim() || undefined,
                          }, `Adjusted ${lot.lotCode}.`);
                        }}
                      >
                        <label>On hand<input name="onHand" type="number" min="0" defaultValue={lot.onHand} style={{ width: "90px" }} /></label>
                        <label>Low threshold<input name="lowStockThreshold" type="number" min="0" defaultValue={lot.lowStockThreshold ?? 5} style={{ width: "96px" }} /></label>
                        <label>Reason<input name="reason" placeholder="Cycle count adjustment" maxLength={500} /></label>
                        <button className="button secondary small" disabled={working}>Save</button>
                      </form>
                    </details>
                  )}
                </div>
              ))}
            </div> : <p className="muted">No inventory lots found in MongoDB.</p>}
          </section>
        </>}
        {section === "coupons" && <>
          {canWriteCoupons && (
            <section className="panel">
              <h2>Create coupon</h2>
              <form method="post" className="stack-form" onSubmit={async (e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                const usageLimitRaw = String(f.get("usageLimit") || "").trim();
                const endsAtRaw = String(f.get("endsAt") || "").trim();
                const form = e.currentTarget;
                const saved = await change("POST", "/admin/coupons", {
                  code: String(f.get("code") || "").trim(),
                  type: couponType,
                  value: Math.round(Number(f.get("value")) * (couponType === "fixed" ? 100 : 1)),
                  minSubtotalPaise: Math.round(Number(f.get("minOrderInr") || 0) * 100),
                  ...(usageLimitRaw ? { usageLimit: Number(usageLimitRaw) } : {}),
                  ...(endsAtRaw ? { endsAt: new Date(`${endsAtRaw}T23:59:59.999Z`).toISOString() } : {}),
                  active: true,
                }, "Coupon created.");
                if (saved) form.reset();
              }}>
                <div className="two-columns">
                  <label>Code<input name="code" placeholder="PURECAP10" required maxLength={40} /></label>
                  <label>Type<select name="type" value={couponType} onChange={event => setCouponType(event.target.value)}><option value="percent">Percent (%)</option><option value="fixed">Fixed (INR)</option></select></label>
                </div>
                <div className="two-columns">
                  <label>Discount ({couponType === "percent" ? "%" : "INR"})<input name="value" type="number" min={couponType === "percent" ? 1 : 0.01} max={couponType === "percent" ? 100 : undefined} step={couponType === "percent" ? 1 : 0.01} defaultValue="10" required /></label>
                  <label>Min order (INR ₹)<input name="minOrderInr" type="number" min="0" defaultValue="0" /></label>
                </div>
                <div className="two-columns">
                  <label>Usage cap (optional)<input name="usageLimit" type="number" min="1" placeholder="Unlimited" /></label>
                  <label>Expires on (UTC, optional)<input name="endsAt" type="date" /></label>
                </div>
                <button className="button" disabled={working}>Create coupon</button>
              </form>
            </section>
          )}
          <section className="panel admin-tools">
            <h2>Active & past coupons</h2>
            {Array.isArray(result.data) && result.data.length > 0 ? <div className="stack-list">
              {(result.data as { id: string; code: string; type: string; value: number; minSubtotalPaise?: number; usageLimit?: number | null; redeemedCount?: number; endsAt?: string | null; active: boolean }[]).map((c) => (
                <div key={c.id} className="cart-row" style={{ justifyContent: "space-between", paddingBlock: "10px" }}>
                  <div>
                    <strong>{c.code}</strong> · {c.type === "percent" ? `${c.value}% off` : money(c.value)}
                    {(c.minSubtotalPaise ?? 0) > 0 ? ` · Min ${money(c.minSubtotalPaise ?? 0)}` : ""}
                    {c.usageLimit ? ` · Used ${c.redeemedCount ?? 0}/${c.usageLimit}` : ""}
                    {c.endsAt ? ` · Ends ${c.endsAt.slice(0, 10)}` : ""}
                    {" · "}{c.active ? "Active" : "Inactive"}
                  </div>
                  {canWriteCoupons && (
                    <button type="button" className="button secondary small" disabled={working} onClick={() => change("PATCH", `/admin/coupons/${c.id}`, { active: !c.active }, `${c.code} updated.`)}>{c.active ? "Disable" : "Enable"}</button>
                  )}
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
        {section === "customers" && <>
          <section className="panel">
            <h2>Registered customers</h2>
            {Array.isArray(result.data) && result.data.length > 0 ? <div className="stack-list">
              {(result.data as { id: string; name: string; email: string; blocked: boolean }[]).map((u) => (
                <div key={u.id} className="cart-row" style={{ justifyContent: "space-between", paddingBlock: "10px" }}>
                  <div><strong>{u.name}</strong> · {u.email} {u.blocked ? "· Blocked" : ""}</div>
                  <div className="button-row">
                    <button type="button" className="button secondary small" onClick={() => setSelectedCustomer({ id: u.id, name: u.name, email: u.email })}>Orders</button>
                    {isSuperAdmin && <button type="button" className="button secondary small" disabled={working} onClick={() => change("PATCH", `/admin/customers/${u.id}/status`, { blocked: !u.blocked }, `${u.name} ${u.blocked ? "unblocked" : "blocked"}.`)}>{u.blocked ? "Unblock" : "Block"}</button>}
                  </div>
                </div>
              ))}
            </div> : <p className="muted">No customers registered yet.</p>}
          </section>
          {selectedCustomer && (
            <section className="panel admin-tools">
              <div className="cart-row" style={{ justifyContent: "space-between", paddingBottom: "8px", borderBottom: 0 }}>
                <div>
                  <h2>Orders for {selectedCustomer.name}</h2>
                  <p className="muted" style={{ fontSize: "13px" }}>{selectedCustomer.email}</p>
                </div>
                <button type="button" className="button secondary small" onClick={() => setSelectedCustomer(null)}>Close</button>
              </div>
              {customerOrdersResult.loading && <p role="status">Loading customer orders…</p>}
              {customerOrdersResult.error && <p className="notice" role="status">{customerOrdersResult.error}</p>}
              {Array.isArray(customerOrdersResult.data) && <OrderTable orders={customerOrdersResult.data} basePath="/admin/orders" />}
            </section>
          )}
        </>}
        {section === "support" && <>
          {canWriteSupport && (
            <section className="panel">
              <h2>Create support / return case</h2>
              <form method="post" className="stack-form" onSubmit={async (e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                const orderRefId = String(f.get("orderId") || "").trim();
                const reason = String(f.get("reason") || "").trim();
                const form = e.currentTarget;
                const saved = await change("POST", "/admin/support", {
                  email: String(f.get("email") || "").trim(),
                  subject: String(f.get("subject") || "").trim(),
                  ...(orderRefId ? { orderId: orderRefId } : {}),
                  ...(reason ? { reason } : {}),
                }, "Support case created.");
                if (saved) form.reset();
              }}>
                <div className="two-columns">
                  <label>Customer email<input name="email" type="email" required maxLength={254} /></label>
                  <label>Order ID (optional 24-char ID)<input name="orderId" pattern="[a-fA-F0-9]{24}" maxLength={24} placeholder="64..." /></label>
                </div>
                <label>Subject<input name="subject" placeholder="Cap gasket replacement request" required maxLength={200} /></label>
                <label>Reason / details (optional)<textarea name="reason" rows={3} maxLength={500} /></label>
                <button className="button" disabled={working}>Open case</button>
              </form>
            </section>
          )}
          <section className="panel admin-tools">
            <h2>Support & warranty cases</h2>
            {Array.isArray(result.data) && result.data.length > 0 ? <div className="stack-list">
              {(result.data as SupportTicket[]).map((ticket) => (
                <div key={ticket.id} className="stack-form" style={{ paddingBlock: "12px", borderBottom: "1px solid var(--line)" }}>
                  <div className="cart-row" style={{ justifyContent: "space-between", paddingBottom: 0, borderBottom: 0 }}>
                    <div>
                      <strong>{ticket.subject}</strong> · <span className="muted">{ticket.email}</span>
                      <p className="muted" style={{ fontSize: "13px" }}>
                        Status: {labelStatus(ticket.status)}
                        {ticket.orderId ? ` · Order ${ticket.orderId}` : ""}
                        {ticket.reason ? ` · ${ticket.reason}` : ""}
                      </p>
                    </div>
                  </div>
                  {canWriteSupport ? (
                    <form
                      key={`${ticket.id}-${ticket.status}-${ticket.resolution ?? ""}`}
                      className="admin-filter"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const f = new FormData(e.currentTarget);
                        const resolution = String(f.get("resolution") || "").trim();
                        void change("PATCH", `/admin/support/${ticket.id}`, {
                          status: String(f.get("status") || ticket.status),
                          ...(resolution ? { resolution } : {}),
                        }, "Support case updated.");
                      }}>
                      <label>Status
                        <select name="status" defaultValue={ticket.status}>
                          {ticketStatuses.map((s) => <option key={s} value={s}>{labelStatus(s)}</option>)}
                        </select>
                      </label>
                      <label style={{ flex: "1 1 220px" }}>Resolution note<input name="resolution" defaultValue={ticket.resolution ?? ""} maxLength={1000} placeholder="Replacement cap shipped / resolved" /></label>
                      <button className="button secondary small" disabled={working}>Update</button>
                    </form>
                  ) : (
                    ticket.resolution && <p className="muted" style={{ fontSize: "13px" }}>Resolution: {ticket.resolution}</p>
                  )}
                </div>
              ))}
            </div> : <p className="muted">No support cases recorded yet.</p>}
          </section>
        </>}
        {section === "content" && (() => {
          const homeDoc = result.data && !Array.isArray(result.data) && ("draft" in result.data || "published" in result.data)
            ? result.data as { draft?: HomeContent; published?: HomeContent; version?: number }
            : undefined;
          const draftHero = homeDoc?.draft?.hero ?? homeDoc?.published?.hero;
          const publishedHero = homeDoc?.published?.hero;
          return <section className="panel">
            <h2>Homepage CMS {homeDoc?.version ? `· v${homeDoc.version}` : ""}</h2>
            {publishedHero && (publishedHero.title || publishedHero.description || publishedHero.productSlug) && (
              <p className="muted" style={{ marginBottom: "14px" }}>
                Live on storefront: <strong>{publishedHero.title || "Default headline"}</strong>
                {publishedHero.description ? ` — ${publishedHero.description}` : ""}
                {publishedHero.productSlug ? ` (Starts on ${publishedHero.productSlug})` : ""}
              </p>
            )}
            <form
              key={JSON.stringify(draftHero ?? {})}
              className="stack-form"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                const cleanTestimonials = testimonialsDraft
                  .map((t) => ({ quote: t.quote.trim(), author: t.author.trim() }))
                  .filter((t) => t.quote && t.author);
                void change("PUT", "/admin/content/home", {
                  hero: {
                    title: String(f.get("title") || "").trim(),
                    description: String(f.get("description") || "").trim(),
                    productSlug: String(f.get("productSlug") || "").trim(),
                  },
                  testimonials: cleanTestimonials,
                }, "Draft saved.");
              }}
            >
              <label>Hero headline<input name="title" defaultValue={draftHero?.title ?? ""} placeholder="Everyday UV-C bottle" maxLength={160} disabled={!canWriteContent} /></label>
              <label>Hero description<input name="description" defaultValue={draftHero?.description ?? ""} placeholder="Insulated stainless steel with a rechargeable cap." maxLength={400} disabled={!canWriteContent} /></label>
              <label>Starting edition slug (optional)<input name="productSlug" defaultValue={draftHero?.productSlug ?? ""} placeholder="purecap-one" maxLength={100} disabled={!canWriteContent} /></label>

              <div className="admin-tools">
                <div className="cart-row" style={{ justifyContent: "space-between", paddingBottom: "8px", borderBottom: 0 }}>
                  <strong>Approved testimonials ({testimonialsDraft.length})</strong>
                  {canWriteContent && (
                    <button
                      type="button"
                      className="button secondary small"
                      onClick={() => setTestimonialsDraft((prev) => [...prev, { quote: "", author: "" }])}
                    >
                      Add testimonial
                    </button>
                  )}
                </div>
                {testimonialsDraft.map((item, idx) => (
                  <div key={idx} className="admin-filter" style={{ marginTop: "8px" }}>
                    <label style={{ flex: "2 1 240px" }}>Quote
                      <input
                        value={item.quote}
                        maxLength={400}
                        disabled={!canWriteContent}
                        onChange={(e) => setTestimonialsDraft((prev) => prev.map((entry, i) => i === idx ? { ...entry, quote: e.target.value } : entry))}
                      />
                    </label>
                    <label style={{ flex: "1 1 160px" }}>Author
                      <input
                        value={item.author}
                        maxLength={80}
                        disabled={!canWriteContent}
                        onChange={(e) => setTestimonialsDraft((prev) => prev.map((entry, i) => i === idx ? { ...entry, author: e.target.value } : entry))}
                      />
                    </label>
                    {canWriteContent && (
                      <button
                        type="button"
                        className="button secondary small"
                        onClick={() => setTestimonialsDraft((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="button-row">
                {canWriteContent && <button className="button" disabled={working}>Save draft</button>}
                {canPublishContent && <button type="button" className="button secondary" disabled={working} onClick={() => change("POST", "/admin/content/home/publish", {}, "Homepage content published.")}>Publish live</button>}
              </div>
            </form>
          </section>;
        })()}
        {section === "staff" && <>
          <section className="panel">
            <h2>Provision staff account</h2>
            <form method="post" className="stack-form" onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const selectedPermissions = f.getAll("permissions").map(String);
              const form = e.currentTarget;
              const saved = await change("POST", "/admin/staff", {
                name: String(f.get("name") || "").trim(),
                email: String(f.get("email") || "").trim(),
                password: String(f.get("password") || ""),
                role: String(f.get("role") || "staff"),
                permissions: selectedPermissions.length ? selectedPermissions : ["orders:read", "catalog:read", "inventory:read"],
              }, "Staff account created.");
              if (saved) form.reset();
            }}>
              <div className="two-columns">
                <label>Name<input name="name" required maxLength={100} /></label>
                <label>Email<input name="email" type="email" required maxLength={254} /></label>
              </div>
              <div className="two-columns">
                <label>Password (min 8 chars)<input name="password" type="password" minLength={8} required /></label>
                <label>Role<select name="role"><option value="staff">Staff</option><option value="vendor">Vendor</option><option value="super_admin">Super Admin</option></select></label>
              </div>
              <fieldset>
                <legend>Staff permissions (for Staff role)</legend>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "10px 18px" }}>
                  {allStaffPermissions.map((perm) => (
                    <label key={perm} className="checkbox" style={{ flexDirection: "row" }}>
                      <input type="checkbox" name="permissions" value={perm} defaultChecked={["orders:read", "catalog:read", "inventory:read"].includes(perm)} />
                      {perm}
                    </label>
                  ))}
                </div>
              </fieldset>
              <button className="button" disabled={working}>Add staff member</button>
            </form>
          </section>
          <section className="panel admin-tools">
            <h2>Team members</h2>
            {Array.isArray(result.data) && result.data.length > 0 ? <div className="stack-list">
              {(result.data as { id: string; name: string; email: string; role: string; permissions?: string[]; blocked: boolean }[]).map((s) => (
                <div key={s.id} style={{ paddingBlock: "12px", borderBottom: "1px solid var(--line)" }}>
                  <div className="cart-row" style={{ justifyContent: "space-between", paddingBottom: 0, borderBottom: 0 }}>
                    <div>
                      <strong>{s.name}</strong> · {s.email} · {labelStatus(s.role)} {s.blocked ? "· Blocked" : ""}
                      <p className="muted" style={{ fontSize: "12px" }}>
                        {s.role === "super_admin" ? "All permissions (Super Admin)" : s.role === "vendor" ? "Vendor dashboard and assigned inventory" : `Permissions: ${(s.permissions ?? []).join(", ") || "None"}`}
                      </p>
                    </div>
                    <button type="button" className="button secondary small" disabled={working || s.id === staff.user.id} onClick={() => change("PATCH", `/admin/staff/${s.id}`, { blocked: !s.blocked }, `${s.name} updated.`)}>{s.blocked ? "Restore" : "Revoke"}</button>
                  </div>
                  {s.role !== "vendor" && s.id !== staff.user.id && <details className="admin-tools">
                    <summary>Edit role & permissions</summary>
                    <form
                      key={`${s.id}-${s.role}-${(s.permissions ?? []).join(",")}`}
                      className="stack-form"
                      style={{ marginTop: "8px" }}
                      onSubmit={(e) => {
                        e.preventDefault();
                        const f = new FormData(e.currentTarget);
                        void change("PATCH", `/admin/staff/${s.id}`, {
                          role: String(f.get("role") || s.role),
                          permissions: f.getAll("permissions").map(String),
                        }, `Updated permissions for ${s.name}.`);
                      }}
                    >
                      <label>Role
                        <select name="role" defaultValue={s.role}>
                          <option value="staff">Staff</option>
                          <option value="super_admin">Super Admin</option>
                        </select>
                      </label>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px 16px" }}>
                        {allStaffPermissions.map((perm) => (
                          <label key={perm} className="checkbox" style={{ flexDirection: "row" }}>
                            <input type="checkbox" name="permissions" value={perm} defaultChecked={Boolean(s.permissions?.includes(perm))} />
                            {perm}
                          </label>
                        ))}
                      </div>
                      <button className="button secondary small" disabled={working}>Save role & permissions</button>
                    </form>
                  </details>}
                </div>
              ))}
            </div> : <p className="muted">No staff accounts found.</p>}
          </section>
          <section className="panel admin-tools">
            <h2>Product update subscribers &amp; launches</h2>
            <p className="muted">
              Send announcements (new bottles, restocks, spare caps) strictly to users who opted in during signup, account settings, or footer subscribe. Every email includes a 1-click unsubscribe link.
            </p>
            {subscribersResult.data && (
              <p style={{ marginTop: "8px", fontSize: "14px" }}>
                <strong>{subscribersResult.data.totalSubscribed}</strong> opted-in subscriber(s) · {subscribersResult.data.totalUnsubscribed} unsubscribed
              </p>
            )}
            <form method="post" className="stack-form" style={{ marginTop: "12px", maxWidth: "560px" }} onSubmit={sendProductAnnouncement}>
              <label>Email subject<input name="subject" maxLength={140} placeholder="New PureCap Titanium 750 mL is here" required /></label>
              <label>Headline<input name="headline" maxLength={160} placeholder="Meet the newest PureCap bottle" required /></label>
              <label>Featured product slug (optional)<input name="productSlug" maxLength={80} placeholder="purecap-one" /></label>
              <label>Announcement message<textarea name="message" rows={4} maxLength={2000} placeholder="Share details on new bottle sizes, colors, or spare cap drops..." required /></label>
              <div className="button-row">
                <button className="button small" disabled={working}>Send update to opted-in subscribers</button>
                {updateSummary && <span className="muted" style={{ fontSize: "13px" }}>{updateSummary}</span>}
              </div>
            </form>
            {subscribersResult.data?.subscribers?.length ? (
              <div className="admin-table-wrap" style={{ marginTop: "14px" }}>
                <table className="admin-table">
                  <thead><tr><th>Email</th><th>Name</th><th>Source</th><th>Status</th></tr></thead>
                  <tbody>
                    {subscribersResult.data.subscribers.map((sub) => (
                      <tr key={sub.id}>
                        <td>{sub.email}</td>
                        <td>{sub.name || "—"}</td>
                        <td>{sub.source}</td>
                        <td>{labelStatus(sub.status)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </section>
          <section className="panel admin-tools">
            <h2>Customer notifications</h2>
            <p className="muted">Run consent-checked abandoned-cart email reminders (skips unsubscribed or recently ordered contacts).</p>
            <div className="button-row" style={{ marginTop: "10px" }}>
              <button type="button" className="button secondary small" disabled={working} onClick={runAbandonedCarts}>
                Process abandoned-cart reminders
              </button>
              {abandonedSummary && <span className="muted" style={{ fontSize: "13px" }}>{abandonedSummary}</span>}
            </div>
          </section>
          <section className="panel admin-tools">
            <h2>Audit log</h2>
            {auditResult.loading && <p role="status">Loading audit log…</p>}
            {auditResult.error && <p className="notice" role="status">{auditResult.error}</p>}
            {Array.isArray(auditResult.data) && auditResult.data.length > 0 ? (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Target</th></tr></thead>
                  <tbody>
                    {auditResult.data.map((event) => (
                      <tr key={event.id}>
                        <td>{new Intl.DateTimeFormat("en-IN", { dateStyle: "short", timeStyle: "short" }).format(new Date(event.createdAt))}</td>
                        <td>{event.actor?.email ?? event.actor?.id ?? "—"}</td>
                        <td>{event.action}</td>
                        <td>{event.targetType} ({event.targetId})</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : !auditResult.loading && <p className="muted">No audit events recorded yet.</p>}
          </section>
        </>}
      </>}
    </main>
  </div>;
}
