"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, Menu, ShoppingBag, UserRound, X } from "lucide-react";
import { useRef, useState } from "react";
import type { ReactNode } from "react";
import { StoreProvider, useStore } from "./store-state";
import { InstallAppButton, PwaProvider } from "./pwa-install";
import { Subscribe } from "./subscribe";
import { Traffic } from "./traffic";

export function Wordmark() {
  return <Link className="wordmark" href="/" aria-label="PureCap home">
    <svg aria-hidden="true" viewBox="0 0 32 36" fill="currentColor" width="30" height="34">
      <path d="M16 1C12 7 2 16 2 22a14 14 0 0 0 26 7c-7 3-14 1-19-5 7 3 16 3 21-3C29 15 20 7 16 1Z" />
    </svg>PureCap
  </Link>;
}

const navigation = [{ href: "/shop", label: "Shop" }, { href: "/how-it-works", label: "How it works" }, { href: "/care", label: "Care & support" }];

export function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isFullViewport = ["/cart", "/checkout"].includes(pathname) || pathname.startsWith("/admin");
  return (
    <StoreProvider>
      <PwaProvider>
        <a className="skip-link" href="#main">Skip to content</a>
        <Traffic />
        {isFullViewport ? children : <div className="storefront"><Header key={pathname} /><main id="main">{children}</main><Footer /></div>}
      </PwaProvider>
    </StoreProvider>
  );
}

function Header() {
  const { cart, customer } = useStore();
  const [menu, setMenu] = useState(false);
  const menuToggle = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  const count = cart.reduce((total, item) => total + item.quantity, 0);
  return <header className="header" onKeyDown={(event) => {
    if (event.key === "Escape" && menu) {
      setMenu(false);
      menuToggle.current?.focus();
    }
  }}>
    <div className="nav container">
      <button ref={menuToggle} type="button" className="icon-btn nav-toggle" aria-expanded={menu} aria-controls="site-navigation" aria-label={menu ? "Close menu" : "Open menu"} onClick={() => setMenu(!menu)}>{menu ? <X /> : <Menu />}</button>
      <Wordmark />
      <nav className={menu ? "nav-links open" : "nav-links"} id="site-navigation" aria-label="Main navigation">
        {navigation.map(({ href, label }) => <Link href={href} key={href} aria-current={pathname === href || (href === "/shop" && pathname.startsWith("/products/")) ? "page" : undefined} onClick={() => setMenu(false)}>{label}</Link>)}
        {menu && <Link href="/track" onClick={() => setMenu(false)}>Track order</Link>}
      </nav>
      <div className="nav-icons">
        <Link className="nav-track desktop-only" href="/track">Track order</Link>
        <Link className="icon-btn" href={customer ? "/account" : "/login"} aria-label={customer ? "Account" : "Sign in"}><UserRound size={20} /></Link>
        <Link className="bag-link" href="/cart" aria-label={`Cart, ${count} items`}><ShoppingBag size={18} /><span>Cart</span> {count}</Link>
      </div>
    </div>
  </header>;
}

function Footer() {
  return <footer className="footer"><div className="container">
    <div className="footer-grid">
      <div><Wordmark /><p>Insulated UV-C bottles for everyday drinking water.</p></div>
      <div><h2>Explore</h2><Link href="/shop">Shop</Link><Link href="/how-it-works">How it works</Link><Link href="/care">Care</Link><Link href="/about">About PureCap</Link><Link href="/signup">Create account</Link></div>
      <div><h2>Support</h2><Link href="/track">Track order</Link><Link href="/shipping-returns">Shipping & returns</Link><Link href="/help">Help & FAQ</Link><Link href="/contact">Contact us</Link><a href="mailto:support@purecap.cv">support@purecap.cv</a><InstallAppButton className="text-link bare footer-install-btn" label="Install App" /></div>
      <div className="footer-signup"><h2>Product updates</h2><p>Get launch and availability news by email.</p><Subscribe /></div>
    </div>
    <div className="footer-bottom"><span>© {new Date().getFullYear()} PureCap</span><Link href="/privacy">Privacy</Link><Link href="/vendor">Vendor portal <ArrowUpRight size={13} /></Link><Link href="/admin/login">Staff sign-in <ArrowUpRight size={13} /></Link></div>
  </div></footer>;
}
