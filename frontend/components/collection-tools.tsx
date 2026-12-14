"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, SlidersHorizontal, X } from "lucide-react";
import { useState } from "react";

export function CollectionTools({ query, total, finishes }: { query: string; total: number; finishes: string[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const params = new URLSearchParams(query);
  params.delete("page");
  params.delete("limit");
  const active = ["color", "maxPricePaise", "q"].filter(key => params.has(key));
  function url(changes: Record<string, string>) {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    return next.size ? "/shop?" + next : "/shop";
  }
  return <div className="collection-tools">
    <nav aria-label="Bottle capacity">
      {["", "350", "500", "750"].map(size =>
        <Link key={size} scroll={false} href={url({ capacityMl: size })}
          aria-current={(params.get("capacityMl") || "") === size ? "page" : undefined}>
          {size ? size + " mL" : "All bottles"}
        </Link>)}
    </nav>
    <span className="result-total" role="status">{total} {total === 1 ? "bottle" : "bottles"}</span>
    {active.length > 0 && <Link href={url({ color: "", maxPricePaise: "", q: "" })} className="clear-filters" scroll={false}>Clear <X size={14} /></Link>}
    <button type="button" className="filter-toggle" aria-controls="collection-filters" aria-expanded={open} onClick={() => setOpen(!open)}>
      <SlidersHorizontal size={16} /> Filters{active.length > 0 && " (" + active.length + ")"}
    </button>
    <label className="collection-sort">
      <select aria-label="Sort bottles" value={params.get("sort") || ""} onChange={e => router.push(url({ sort: e.target.value }), { scroll: false })}>
        <option value="">Featured</option><option value="price-asc">Price ↑</option><option value="price-desc">Price ↓</option><option value="newest">Newest</option>
      </select>
      <ChevronDown size={16} aria-hidden />
    </label>
    <form id="collection-filters" hidden={!open} action="/shop" aria-label="Filter bottles" onSubmit={event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      router.push(url({ color: String(data.get("color")), maxPricePaise: String(data.get("maxPricePaise")) }), { scroll: false });
      setOpen(false);
    }}>
      <label>Color<select name="color" defaultValue={params.get("color") || ""}><option value="">Any color</option>
        {finishes.map(color => <option key={color}>{color}</option>)}
      </select></label>
      <label>Price<select name="maxPricePaise" defaultValue={params.get("maxPricePaise") || ""}><option value="">Any price</option><option value="250000">Up to ₹2,500</option><option value="300000">Up to ₹3,000</option><option value="400000">Up to ₹4,000</option></select></label>
      <button className="button small">Apply filters</button>
    </form>
  </div>;
}
