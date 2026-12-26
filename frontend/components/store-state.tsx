"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { api, post, registerRefresh } from "@/lib/api";

export type Session = { accessToken: string; user: { id: string; email: string; name: string; role: string; marketingOptIn?: boolean; permissions?: string[] } };
export type CartLine = {
  variantId: string; slug: string; title: string; color: string; colorCode: string;
  capacityMl: number; pricePaise: number; currency: string; quantity: number; limit: number; isDemo?: boolean;
};

type Store = {
  cart: CartLine[]; cartReady: boolean; updateQuantity: (line: CartLine, quantity: number) => void;
  clearCart: () => void;
  cartIssue: string; customer: Session | null; staff: Session | null; restoring: boolean;
  setSession: (kind: "customer" | "staff", session: Session | null) => void;
};

const StoreContext = createContext<Store | null>(null);
const guestKey = "purecap.guest-cart.v1";
const sessionKey = (kind: string) => `purecap.session.${kind}`;
type ServerCart = { items: CartLine[]; adjustments: { variantId: string; quantity: number }[] };

function rememberSession(kind: string, enabled: boolean) {
  try {
    if (enabled) sessionStorage.setItem(sessionKey(kind), "1");
    else sessionStorage.removeItem(sessionKey(kind));
  } catch { /* Storage can be disabled. */ }
}

function saveGuest(lines: CartLine[]) {
  try { localStorage.setItem(guestKey, JSON.stringify(lines)); } catch { /* In-memory cart still works. */ }
}

function guestLines(): CartLine[] {
  try {
    const data = JSON.parse(localStorage.getItem(guestKey) ?? "[]");
    return Array.isArray(data) ? data.filter((item) => typeof item?.variantId === "string" &&
      Number.isSafeInteger(item.quantity) && item.quantity > 0) : [];
  } catch { return []; }
}

function mergeLine(lines: CartLine[], line: CartLine, quantity: number) {
  const previous = lines.find((item) => item.variantId === line.variantId);
  if (quantity <= 0) return lines.filter((item) => item.variantId !== line.variantId);
  const next = { ...line, quantity: Math.min(quantity, line.limit) };
  return previous ? lines.map((item) => item.variantId === line.variantId ? next : item) : [...lines, next];
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [cart, renderCart] = useState<CartLine[]>([]);
  const cartRef = useRef<CartLine[]>([]);
  const syncSeq = useRef(0);
  const sessions = useRef<{ customer: Session | null; staff: Session | null }>({ customer: null, staff: null });
  const pending = useRef(new Map<string, Promise<string | null>>());
  function setCart(lines: CartLine[]) {
    cartRef.current = lines;
    renderCart(lines);
  }
  const [cartReady, setCartReady] = useState(false);
  const [cartIssue, setCartIssue] = useState("");
  const [customer, setCustomer] = useState<Session | null>(null);
  const [staff, setStaff] = useState<Session | null>(null);
  const [restoring, setRestoring] = useState(true);
  const [accountSyncReady, setAccountSyncReady] = useState(true);
  const initialized = useRef(false);
  const loadedFor = useRef<string | null>(null);
  const activeCustomer = useRef<string | null>(null);
  const writes = useRef(Promise.resolve());
  const revision = useRef(0);

  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    setCart(guestLines());
    setCartReady(true);

    const restore = async (kind: "customer" | "staff") => {
      try {
        if (sessionStorage.getItem(sessionKey(kind)) !== "1") return;
        const prefix = kind === "staff" ? "/admin/auth" : "/auth";
        const { data } = await post<Session>(`${prefix}/refresh`, {});
        if (!sessions.current[kind]) setSession(kind, data);
      } catch { rememberSession(kind, false); }
    };
    Promise.all([restore("customer"), restore("staff")]).finally(() => setRestoring(false));
  }, []);

  useEffect(() => {
    if (cartReady && !customer) saveGuest(cart);
  }, [cart, cartReady, customer]);

  useEffect(() => registerRefresh(async token => {
    const kind = sessions.current.staff?.accessToken === token ? "staff" : "customer";
    const old = sessions.current[kind];
    if (!old || old.accessToken !== token) return null;
    const current = pending.current.get(token);
    if (current) return current;
    const path = kind === "staff" ? "/admin/auth/refresh" : "/auth/refresh";
    const request = post<Session>(path, {}).then(({ data }) => {
      if (sessions.current[kind] !== old || data.user.id !== old.user.id) return null;
      setSession(kind, data);
      return data.accessToken;
    }).catch(() => null).finally(() => pending.current.delete(token));
    pending.current.set(token, request);
    return request;
  }), []);

  function setSession(kind: "customer" | "staff", session: Session | null) {
    rememberSession(kind, Boolean(session));
    const previous = sessions.current[kind];
    sessions.current[kind] = session;
    if (kind === "staff") { setStaff(session); return; }
    if (previous && session && previous.user.id !== session.user.id) {
      setCart(guestLines());
      setCartIssue("");
    }
    activeCustomer.current = session?.user.id ?? null;
    if (!session || loadedFor.current !== session.user.id) {
      syncSeq.current++;
      revision.current++;
      loadedFor.current = null;
      setAccountSyncReady(!session);
    }
    setCustomer(session);
    if (!session) {
      setCart(guestLines());
      setCartIssue("");
    }
  }

  useEffect(() => {
    if (!customer || !cartReady || loadedFor.current === customer.user.id) return;
    const userId = customer.user.id;
    const token = customer.accessToken;
    loadedFor.current = userId;
    const sequence = ++syncSeq.current;
    async function sync() {
      try {
        const guests = guestLines();
        const items = guests.filter((line) => !line.isDemo).map(({ variantId, quantity }) => ({ variantId, quantity }));
        const { data } = items.length
          ? await post<ServerCart>("/cart/merge", { items }, token)
          : await api<ServerCart>("/cart", { token, cache: "no-store" });
        if (sequence !== syncSeq.current || activeCustomer.current !== userId) return;
        const demos = guests.filter((line) => line.isDemo);
        saveGuest(demos);
        setCart([...data.items, ...demos]);
        setCartIssue(data.adjustments.length ? "Some quantities changed to match available stock." : "");
      } catch {
        if (sequence === syncSeq.current && activeCustomer.current === userId) setCartIssue("Your guest items remain in this browser. Account cart sync is unavailable.");
      } finally {
        if (sequence === syncSeq.current && activeCustomer.current === userId) setAccountSyncReady(true);
      }
    }
    void sync();
  }, [customer, cartReady]);

  function updateQuantity(line: CartLine, quantity: number) {
    if (restoring || !accountSyncReady) return;
    const next = mergeLine(cartRef.current, line, quantity);
    setCart(next);
    if (!customer) return;
    const demos = next.filter((item) => item.isDemo);
    if (line.isDemo) {
      saveGuest([...guestLines().filter((item) => !item.isDemo), ...demos]);
      return;
    }
    const turn = ++revision.current;
    const sequence = syncSeq.current;
    writes.current = writes.current.then(async () => {
      if (sequence !== syncSeq.current || activeCustomer.current !== customer.user.id) return;
      try {
        const { data } = await api<ServerCart>("/cart", {
          method: "PUT", token: sessions.current.customer?.accessToken,
          body: JSON.stringify({ items: next.filter((item) => !item.isDemo).map(({ variantId, quantity }) => ({ variantId, quantity })) }),
        });
        if (turn !== revision.current || activeCustomer.current !== customer.user.id) return;
        setCart([...data.items, ...cartRef.current.filter((item) => item.isDemo)]);
        setCartIssue(data.adjustments.length ? "Some quantities changed to match available stock." : "");
      } catch {
        if (turn === revision.current && activeCustomer.current === customer.user.id) setCartIssue("Changes are visible in this tab. Account cart sync is unavailable.");
      }
    });
  }

  function clearCart() {
    setCart([]);
    setCartIssue("");
    try { localStorage.removeItem(guestKey); } catch {}
    if (!customer) return;
    const turn = ++revision.current;
    const sequence = syncSeq.current;
    writes.current = writes.current.then(async () => {
      if (sequence !== syncSeq.current || activeCustomer.current !== customer.user.id) return;
      try {
        await api<ServerCart>("/cart", {
          method: "PUT", token: sessions.current.customer?.accessToken,
          body: JSON.stringify({ items: [] }),
        });
        if (turn === revision.current && activeCustomer.current === customer.user.id) setCart([]);
      } catch {
        // Cart is cleared server-side during payment reconciliation as well.
      }
    });
  }

  return <StoreContext.Provider value={{ cart, cartReady: cartReady && accountSyncReady && !restoring, updateQuantity, clearCart, cartIssue, customer, staff, restoring, setSession }}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const store = useContext(StoreContext);
  if (!store) throw new Error("StoreProvider is required.");
  return store;
}
