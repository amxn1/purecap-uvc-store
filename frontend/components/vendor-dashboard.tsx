"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Package } from "lucide-react";
import { api, errorMessage, post } from "@/lib/api";
import { useResource } from "@/lib/resource";
import { AuthForm } from "./auth-form";
import { useStore } from "./store-state";

type StockReport = { quantity: number; at: string };
type Lot = {
  id: string;
  sku: string;
  lotCode: string;
  kind: "spare" | "sellable";
  status: "available" | "held";
  onHand: number;
  report: StockReport | null;
};

export function VendorDashboard() {
  const { staff, restoring, setSession } = useStore();
  const [cursors, setCursors] = useState<string[]>([]);
  const [signingOut, setSigningOut] = useState(false);
  const [message, setMessage] = useState("");
  const isVendor = staff?.user.role === "vendor";
  const after = cursors.at(-1);
  const path = "/admin/vendor/inventory" + (after ? "?after=" + encodeURIComponent(after) : "");
  const inventory = useResource<{ lots: Lot[]; next: string | null }>(isVendor ? path : null, staff?.accessToken);

  async function signOut() {
    setSigningOut(true);
    setMessage("");
    try {
      await post("/admin/auth/logout", {});
      setCursors([]);
      setSession("staff", null);
    } catch (error) { setMessage(errorMessage(error)); }
    finally { setSigningOut(false); }
  }

  if (restoring) return <div className="container page-section"><p role="status">Checking your session…</p></div>;
  if (!staff) return <div className="container small-container page-section"><AuthForm mode="vendor" /></div>;
  if (!isVendor) return <div className="container page-section">
    <h1>Vendor dashboard</h1>
    <p>Vendor inventory is available to vendor accounts. Manage vendor assignments from the staff console.</p>
    <Link className="button" href="/admin/inventory">Open staff inventory</Link>
  </div>;

  return <div className="container page-section">
    <header className="page-intro">
      <p className="eyebrow"><Package size={16} aria-hidden="true" /> PureCap supply partners</p>
      <h1>Vendor dashboard</h1>
      <p>Hi {staff.user.name}. View your assigned lots and report how many units you can supply. PureCap staff confirm receipts and update store inventory.</p>
      <div className="button-row">
        <button className="button secondary" disabled={signingOut} onClick={signOut}>Sign out</button>
        {message && <p role="status">{message}</p>}
      </div>
    </header>
    <section aria-labelledby="vendor-lots">
      <h2 id="vendor-lots">Assigned inventory</h2>
      {inventory.loading && <p role="status">Loading your inventory…</p>}
      {inventory.error && <p role="alert">{inventory.error}</p>}
      {inventory.data?.lots.length === 0 && <p className="panel">No lots assigned on this page. Contact PureCap if you expect an assignment.</p>}
      <div className="support-cards">
        {inventory.data?.lots.map(lot => <StockCard key={lot.id} lot={lot} token={staff.accessToken} />)}
      </div>
      {(cursors.length > 0 || inventory.data?.next) && <nav className="button-row" aria-label="Inventory pages">
        <button className="button secondary" disabled={!cursors.length || inventory.loading} onClick={() => setCursors(current => current.slice(0, -1))}>Previous</button>
        <button className="button secondary" disabled={!inventory.data?.next || inventory.loading} onClick={() => {
          const next = inventory.data?.next;
          if (next) setCursors(current => [...current, next]);
        }}>Next</button>
      </nav>}
    </section>
  </div>;
}

function StockCard({ lot, token }: { lot: Lot; token: string }) {
  const [report, setReport] = useState(lot.report);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const quantity = Number(new FormData(event.currentTarget).get("quantity"));
    setBusy(true);
    setMessage("");
    try {
      const { data } = await api<StockReport>("/admin/vendor/inventory/" + encodeURIComponent(lot.id), {
        method: "PUT", token, body: JSON.stringify({ quantity }),
      });
      setReport(data);
      setMessage("Stock report saved.");
    } catch (error) { setMessage(errorMessage(error)); }
    finally { setBusy(false); }
  }

  return <article className="panel">
    <h3>{lot.sku}</h3>
    <p>Lot {lot.lotCode} · {lot.kind === "spare" ? "Service spare" : "Sellable"} · {lot.status === "held" ? "On hold" : "Active"}</p>
    <p>PureCap on hand: {lot.onHand}</p>
    <p>{report ? `Last report: ${report.quantity} units on ${new Date(report.at).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}` : "Awaiting your first stock report."}</p>
    <form method="post" className="stack-form" onSubmit={submit}>
      <label>Units you can supply<input type="number" name="quantity" min={0} max={100000} step={1} defaultValue={report?.quantity} disabled={busy} required /></label>
      <button className="button small" disabled={busy}>{busy ? "Saving…" : "Save stock report"}</button>
      {message && <p role="status">{message}</p>}
    </form>
  </article>;
}
