"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { apiBaseUrl } from "@/lib/api-base";
import { choice, hasGoogleTag, pageGroup, preference, startVisit, stopMeasurement, trackPage } from "@/lib/measurement";

function count(body: object) {
  void fetch(apiBaseUrl() + "/traffic", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    credentials: "omit", referrerPolicy: "no-referrer", keepalive: true,
  }).catch(() => {});
}

export function Traffic() {
  const path = usePathname();
  const group = pageGroup(path);
  const [consent, setConsent] = useState<string | null>("loading");
  const previous = useRef("");
  useEffect(() => {
    function sync() {
      const value = choice();
      if (value !== "yes") stopMeasurement();
      setConsent(value);
    }
    sync();
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  useEffect(() => {
    if (!group || consent !== "yes") { previous.current = ""; return; }
    if (previous.current !== path) {
      previous.current = path;
      count({ event: "view", page: group, visit: startVisit() });
      try { trackPage(group); } catch { /* optional tag */ }
    }
    let sent = false;
    function onError() {
      if (sent || choice() !== "yes") return;
      sent = true;
      count({ event: "browserError", page: group });
    }
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onError);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onError);
    };
  }, [path, group, consent]);

  function decide(value: "yes" | "no") {
    try { localStorage.setItem(preference, value); } catch { value = "no"; }
    if (value === "no") stopMeasurement();
    setConsent(value);
  }

  if (!group || consent === "loading") return null;
  const settings = path === "/privacy";
  if (!settings && (consent || group === "checkout" || group === "cart")) return null;
  return <aside className={settings ? "usage-choice usage-settings" : "usage-choice"} aria-label="Analytics preferences">
    <div><strong>Optional analytics</strong>
      <p>Help us count visits and spot page errors.{hasGoogleTag && " Google Analytics also uses cookies to measure visits, sign-ups and purchases."} <Link href="/privacy">Privacy</Link></p>
      {settings && <small role="status">{consent === "yes" ? "Analytics enabled" : "Analytics off"}</small>}
    </div>
    <div className="button-row">
      <button className="button secondary small" onClick={() => decide("no")}>{settings ? "Turn off" : "Decline"}</button>
      <button className="button small" onClick={() => decide("yes")}>Allow analytics</button>
    </div>
  </aside>;
}
