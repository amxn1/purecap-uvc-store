import Link from "next/link";
import { money } from "@/lib/catalog";

export type Shipment = {
  id: string; carrier: string; trackingId: string; trackingUrl?: string; status: string;
};

export type Order = {
  id: string; reference: string; createdAt: string; totalPaise: number; refundedPaise?: number; currency: string;
  fulfillmentStatus: string; paymentStatus: string; isDevelopmentFixture?: boolean;
  items?: { variantId: string; title: string; quantity: number; totalPaise: number }[];
  shipments?: Shipment[]; timeline?: { status: string; at: string }[];
  paymentAttempts?: { id: string; provider: string; providerOrderId?: string; providerPaymentId?: string; amountPaise: number; status: string; capturedAt?: string }[];
  refunds?: { id: string; providerRefundId?: string; retryKey?: string; amountPaise: number; status: string; reason?: string; createdAt: string }[];
};

export const labelStatus = (value: string) => value.replaceAll("_", " ");
export const orderDate = (date: string) => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(new Date(date));

export function OrderTable({ orders, basePath }: { orders: Order[]; basePath: string }) {
  if (!orders.length) return <p className="muted">No orders match this view.</p>;
  return <div className="admin-table-wrap">
    <table className="admin-table">
      <thead><tr><th>Order</th><th>Date</th><th>Fulfillment</th><th>Payment</th><th>Total</th></tr></thead>
      <tbody>{orders.map((order) => <tr key={order.id}>
        <td><Link className="text-link" href={`${basePath}/${order.id}`}>{order.reference}</Link>{order.isDevelopmentFixture && " · Demo"}</td>
        <td>{orderDate(order.createdAt)}</td>
        <td>{labelStatus(order.fulfillmentStatus)}</td>
        <td>{labelStatus(order.paymentStatus)}</td>
        <td>{money(order.totalPaise, order.currency)}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}

export function OrderSummary({ order }: { order: Order }) {
  return <>
    <p>{orderDate(order.createdAt)} · {labelStatus(order.fulfillmentStatus)} · Payment {labelStatus(order.paymentStatus)} · {money(order.totalPaise, order.currency)}</p>
    {order.isDevelopmentFixture && <p className="notice">Unpaid development order</p>}
    {Boolean(order.items?.length) && <><h2>Items</h2><ul className="stack-list">{order.items?.map((item) => <li key={item.variantId}>
      {item.title} × {item.quantity} · {money(item.totalPaise, order.currency)}
    </li>)}</ul></>}
    <h2>Tracking</h2>
    {order.shipments?.length ? <ul className="stack-list">{order.shipments.map((shipment) => <li key={shipment.id}>
      {shipment.carrier} · {shipment.trackingId} · {labelStatus(shipment.status)}
      {shipment.trackingUrl?.startsWith("https://") && <> · <a className="text-link" href={shipment.trackingUrl} rel="noreferrer">Carrier tracking</a></>}
    </li>)}</ul> : <p className="muted">Tracking appears after dispatch.</p>}
    {Boolean(order.timeline?.length) && <><h2>Order timeline</h2><ol className="simple-list">{order.timeline?.map((event, index) => <li key={`${event.at}-${index}`}>{orderDate(event.at)} · {labelStatus(event.status)}</li>)}</ol></>}
  </>;
}
