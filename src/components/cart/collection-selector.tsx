"use client";

import { useMemo, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";

import { useCart } from "@/components/cart/cart-provider";
import { Button } from "@/components/ui/button";
import { cn, formatPriceOrRequest } from "@/lib/utils";

/** One selectable item in a collection — points at a real product + variant. */
export interface SelectorItem {
  variantId: string;
  sku: string;
  productSlug: string;
  productName: string;
  variantName: string; // original variant name (used for the cart line)
  variety: string; // grouping label (product name, or parsed base)
  size: string | null; // size/packaging within a variety
  retailPriceCents: number | null;
  compareAtPriceCents: number | null;
  unitsPerCase: number | null;
  inStock: boolean;
}
export interface SelectorCategory {
  id: string;
  name: string;
  items: SelectorItem[];
}

export function CollectionSelector({ categories }: { categories: SelectorCategory[] }) {
  const { addLine } = useCart();
  const allItems = useMemo(() => categories.flatMap((c) => c.items), [categories]);
  const [variantId, setVariantId] = useState(categories[0]?.items[0]?.variantId ?? "");
  const [quantity, setQuantity] = useState(1);
  const [justAdded, setJustAdded] = useState(false);
  const [varietyOpen, setVarietyOpen] = useState(false);
  const [search, setSearch] = useState("");

  const selected = allItems.find((i) => i.variantId === variantId) ?? allItems[0];
  const currentCat = categories.find((c) => c.items.some((i) => i.variantId === selected?.variantId)) ?? categories[0];

  const varieties = useMemo(() => {
    const m = new Map<string, SelectorItem[]>();
    for (const it of currentCat?.items ?? []) (m.get(it.variety) ?? m.set(it.variety, []).get(it.variety)!).push(it);
    return m;
  }, [currentCat]);
  const varietyList = [...varieties.keys()];
  const currentVariety = selected?.variety ?? "";
  const sizes = varieties.get(currentVariety) ?? [];

  if (!selected) return null;

  const pickCategory = (c: SelectorCategory) => { setVariantId(c.items[0]?.variantId ?? ""); setSearch(""); };
  const pickVariety = (v: string) => { setVariantId((varieties.get(v) ?? [])[0]?.variantId ?? ""); setVarietyOpen(false); setSearch(""); };
  const filtered = search ? varietyList.filter((v) => v.toLowerCase().includes(search.toLowerCase())) : varietyList;

  function handleAdd() {
    if (!selected) return;
    addLine(
      { variantId: selected.variantId, sku: selected.sku, productSlug: selected.productSlug, productName: selected.productName, variantName: selected.variantName, unitPriceCents: selected.retailPriceCents },
      quantity,
    );
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 2000);
  }

  const title = selected.size ? `${selected.variety} · ${selected.size}` : selected.variety;

  return (
    <div className="space-y-5">
      {categories.length > 1 ? (
        <div>
          <span className="eyebrow mb-2 block">1 · Category</span>
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => (
              <button key={c.id} type="button" onClick={() => pickCategory(c)}
                className={cn("rounded-full border px-3 py-1.5 text-sm transition-colors", c.id === currentCat?.id ? "border-olive-800 bg-olive-800 text-white" : "border-olive-200 text-olive-700 hover:border-olive-400")}>
                {c.name} <span className="opacity-60">({c.items.length})</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {varietyList.length > 1 ? (
        <div>
          <span className="eyebrow mb-2 block">2 · Variety ({varietyList.length})</span>
          <div className="relative">
            <button type="button" onClick={() => setVarietyOpen((o) => !o)} className="flex w-full items-center justify-between rounded-lg border border-olive-200 bg-white px-3.5 py-2.5 text-left text-sm text-olive-900 hover:border-olive-300">
              <span className="truncate">{currentVariety}</span>
              <ChevronDown className="h-4 w-4 shrink-0 text-olive-500" />
            </button>
            {varietyOpen ? (
              <div className="absolute z-20 mt-1 w-full rounded-lg border border-olive-200 bg-white shadow-lg">
                <div className="flex items-center gap-2 border-b border-olive-100 px-3 py-2">
                  <Search className="h-4 w-4 text-olive-400" />
                  <input autoFocus value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search varieties…" className="w-full text-sm text-olive-900 focus:outline-none" />
                </div>
                <ul className="max-h-60 overflow-auto py-1">
                  {filtered.length === 0 ? <li className="px-3 py-2 text-sm text-olive-500">No match</li> : filtered.map((v) => (
                    <li key={v}><button type="button" onClick={() => pickVariety(v)} className={cn("block w-full px-3 py-2 text-left text-sm hover:bg-olive-50", v === currentVariety ? "font-medium text-olive-900" : "text-olive-700")}>{v}</button></li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {sizes.length > 1 ? (
        <div>
          <span className="eyebrow mb-2 block">3 · Size / packaging</span>
          <div className="flex flex-wrap gap-2">
            {sizes.map((it) => (
              <button key={it.variantId} type="button" onClick={() => setVariantId(it.variantId)} disabled={!it.inStock}
                className={cn("rounded-lg border px-3 py-1.5 text-sm transition-colors disabled:opacity-40", it.variantId === selected.variantId ? "border-olive-800 bg-olive-800 text-white" : "border-olive-200 text-olive-700 hover:border-olive-400")}>
                {it.size ?? it.variantName}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="rounded-card border border-olive-100 bg-olive-50/50 p-4">
        <p className="text-sm font-medium text-olive-900">{title}</p>
        <div className="mt-1 flex items-baseline gap-3">
          <span className={cn("font-display text-olive-900", selected.retailPriceCents === null ? "text-xl" : "text-2xl")}>{formatPriceOrRequest(selected.retailPriceCents)}</span>
          {selected.compareAtPriceCents && selected.retailPriceCents != null && selected.compareAtPriceCents > selected.retailPriceCents ? (
            <span className="text-sm text-olive-500 line-through">{formatPriceOrRequest(selected.compareAtPriceCents)}</span>
          ) : null}
        </div>
        <dl className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-xs text-olive-600">
          <div><dt className="inline">SKU </dt><dd className="inline font-medium text-olive-800">{selected.sku}</dd></div>
          {selected.unitsPerCase ? <div><dt className="inline">Case </dt><dd className="inline font-medium text-olive-800">{selected.unitsPerCase} / case</dd></div> : null}
          <div><dt className="inline">Availability </dt><dd className="inline font-medium text-olive-800">{selected.inStock ? "In stock" : "Out of stock"}</dd></div>
        </dl>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex items-center rounded-full border border-olive-200">
          <button type="button" onClick={() => setQuantity((q) => Math.max(1, q - 1))} className="h-11 w-11 rounded-l-full text-lg text-olive-700 hover:bg-olive-50">−<span className="sr-only">Decrease</span></button>
          <input type="number" min={1} value={quantity} onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))} className="h-11 w-14 border-x border-olive-200 text-center text-sm text-olive-900 focus:outline-none" aria-label="Quantity" />
          <button type="button" onClick={() => setQuantity((q) => q + 1)} className="h-11 w-11 rounded-r-full text-lg text-olive-700 hover:bg-olive-50">+<span className="sr-only">Increase</span></button>
        </div>
        <Button type="button" size="lg" onClick={handleAdd} disabled={!selected.inStock} className="flex-1 sm:flex-none">
          {justAdded ? (<><Check className="h-4 w-4" /> Added to cart</>) : "Add to cart"}
        </Button>
      </div>

      <p className="text-xs text-olive-600" aria-live="polite">
        {selected.inStock ? "No payment is taken online. We reply with a firm quote, freight, and lead time — usually the same business day." : "Currently out of stock. Add it to your cart and we'll tell you the next arrival date."}
      </p>
    </div>
  );
}
