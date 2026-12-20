"use client";

import { useState } from "react";
import { Activity, Users, ShoppingBag } from "lucide-react";
import { useResource } from "@/lib/resource";

type Day = {
  date: string; visits: number; views: number; registrations: number; buyers: number;
  browserErrors: number; apiErrors: number;
};
export type ActivityData = { daily: Day[]; pageViews: Record<string, number> };
export type FeedbackItem = { _id: string; rating: number; createdAt: string; comment: string };

function rate(buyers: number, registrations: number) {
  return registrations ? (buyers * 100 / registrations).toFixed(1) + "%" : "—";
}

export function ActivityReport({ activity }: { activity: ActivityData }) {
  const [all, setAll] = useState(false);
  const [revision, refresh] = useState(0);
  const health = useResource<{ status: string; catalogMode: string }>("/health/ready", undefined, revision);
  const { daily, pageViews } = activity;
  const sum = (key: Exclude<keyof Day, "date">) => daily.reduce((n, day) => n + day[key], 0);
  const maximum = Math.max(1, ...Object.values(pageViews));
  return <section className="activity-report">
    <h2>Daily acquisition</h2>
    <p>{daily.at(-1)?.date} to {daily[0]?.date} · UTC</p>
    <div className="admin-kpis">
      <div className="kpi"><div><span>Visit starts</span><strong>{sum("visits")}</strong><small>{sum("views")} page views</small></div><Activity /></div>
      <div className="kpi"><div><span>Verified customers</span><strong>{sum("registrations")}</strong><small>New registrations</small></div><Users /></div>
      <div className="kpi"><div><span>Buyer conversion</span><strong>{rate(sum("buyers"), sum("registrations"))}</strong><small>{sum("buyers")} new buyers</small></div><ShoppingBag /></div>
    </div>
    <div className="panel">
      <p>Conversion counts customers who registered in this period and paid by its end. Each buyer counts once, on their registration date. Guest purchases appear in sales only.</p>
      <div className="admin-table-wrap">
        <table className="admin-table"><thead><tr>
          {["Date", "Visits", "Views", "Sign-ups", "Buyers", "Conversion", "Browser errors", "API 5xx"].map(c => <th key={c}>{c}</th>)}
        </tr></thead><tbody>
          {(all ? daily : daily.slice(0, 7)).map(day => <tr key={day.date}>
            <td>{day.date}</td><td>{day.visits}</td><td>{day.views}</td><td>{day.registrations}</td><td>{day.buyers}</td>
            <td>{rate(day.buyers, day.registrations)}</td><td>{day.browserErrors}</td><td>{day.apiErrors}</td>
          </tr>)}
        </tbody></table>
      </div>
      {daily.length > 7 && <button type="button" className="button small secondary" aria-expanded={all} onClick={() => setAll(!all)}>
        {all ? "Show latest week" : "Show all " + daily.length + " days"}</button>}
    </div>
    <div className="two-columns">
      <div className="panel">
        <h3>Page views</h3>
        {Object.entries(pageViews).map(([page, views]) => <div className="traffic-row" key={page}>
          <span>{page}</span><meter aria-label={page + " views"} min={0} max={maximum} value={views} /><strong>{views}</strong>
        </div>)}
        <p>Opted-in visits only. A new visit starts in a new tab or after 30 minutes of inactivity.</p>
      </div>
      <div className="panel">
        <h3>Service health</h3>
        <p role="status">{health.loading ? "Checking…" : health.data?.status === "ok" && health.data.catalogMode === "mongodb"
          ? "API and database reachable" : "Could not confirm database readiness"}</p>
        <button className="button small secondary" type="button" disabled={health.loading} onClick={() => refresh(v => v + 1)}>Check again</button>
        <dl className="spec-list"><div><dt>API 5xx responses</dt><dd>{sum("apiErrors")}</dd></div>
          <div><dt>Page views with errors</dt><dd>{sum("browserErrors")}</dd></div></dl>
        <p>Counts cover the selected dates. Browser errors require consent. Database outages can prevent API counts from being saved.</p>
      </div>
    </div>
  </section>;
}

export function FeedbackInbox({ items }: { items: FeedbackItem[] }) {
  return <section className="panel">
    <h2>Recent feedback</h2>
    {!items.length && <p>No feedback yet.</p>}
    <ul className="stack-list">{items.map(item => <li key={item._id}>
      <div><strong>{item.rating} / 5</strong> · {new Date(item.createdAt).toLocaleDateString("en-IN")}
        <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{item.comment}</p>
      </div>
    </li>)}</ul>
  </section>;
}
