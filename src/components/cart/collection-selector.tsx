"use client";

import { useMemo, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";

import { useCart } from "@/components/cart/cart-provider";
import { Button } from "@/components/ui/button";
import type { Variant } from "@/lib/catalog/types";
import { cn, formatPriceOrRequest } from "@/lib/utils";

export interface SelectorCategory {
  id: string;
  name: string;
  variants: Variant[];
}

/** Split "Pitted Green Olives · Case of 12 × 1 lb" → base + size. */
function parse(v: Variant): { base: string; size: string | null } {
  const i = v.name.indexOf("·");
  if (i >= 0) return { base: v.name.slice(0, i).trim(), size: v.name.slice(i + 1).trim() };
  return { base: v.name.trim(), size: null };
}

export function CollectionSelector({
  product,
  categories,
}: {
  product: { slug: string; name: string };
  categories: SelectorCategory[];
}) {
  const { addLine } = useCart();
  const allVariants = useMemo(() => categories.flatMap((c) => c.variants), [categories]);
  const [variantId, setVariantId] = useState(categories[0]?.variants[0]?.id ?? "");
  const [quantity, setQuantity] = useState(1);
  const [justAdded, setJustAdded] = useState(false);
  const [varietyOpen, setVarietyOpen] = useState(false);
  const [search, setSearch] = useState("");

  const selected = allVariants.find((v) => v.id === variantId) ?? allVariants[0];
  const currentCat = categories.find((c) => c.variants.some((v) => v.id === selected?.id)) ?? categories[0];

  // Varieties (base names) within the current category, de-duplicated in order.
  const varieties = useMemo(() => {
    const seen = new Map<string, Variant[]>();
    for (const v of currentCat?.variants ?? []) {
      const b = parse(v).base;
      (seen.get(b) ?? seen.set(b, []).get(b)!).push(v);
    }
    return seen;
  }, [currentCat]);
  const currentBase = selected ? parse(selected).base : "";
  const sizesForBase = varieties.get(currentBase) ?? [];

  if (!selected) return null;

  const pickCategory = (c: SelectorCategory) => { setVariantId(c.variants[0]?.id ?? ""); setSearch(""); };
  const pickVariety = (base: string) => { setVariantId((varieties.get(base) ?? [])[0]?.id ?? ""); setVarietyOpen(false); setSearch(""); };
  const varietyList = [...varieties.keys()];
  const filtered = search ? varietyList.filter((b) => b.toLowerCase().includes(search.toLowerCase())) : varietyList;

  function handleAdd() {
    if (!selected) return;
    addLine(
      { variantId: selected.id, sku: selected.sku, productSlug: product.slug, productName: product.name, variantName: selected.name, unitPriceCents: selected.retailPriceCents },
      quantity,
    );
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 2000);
  }

  return (
    <div className="space-y-5">
      {/* 1 · Category — hidden when only one */}
      {categories.length > 1 ? (
        <div>
          <span className="eyebrow mb-2 block">1 · Category</span>
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => pickCategory(c)}
                className={cn(
                  "rounded-full border px-3 py-1.5 text-sm transition-colors",
                  c.id === currentCat?.id ? "border-olive-800 bg-olive-800 text-white" : "border-olive-200 text-olive-700 hover:border-olive-400",
                )}
              >
                {c.name} <span className="opacity-60">({c.variants.length})</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {/* 2 · Variety — searchable; hidden when only one */}
      {varietyList.length > 1 ? (
        <div>
          <span className="eyebrow mb-2 block">2 · Variety ({varietyList.length})</span>
          <div className="relative">
            <button
              type="button"
              onClick={() => setVarietyOpen((o) => !o)}
              className="flex w-full items-center justify-between rounded-lg border border-olive-200 bg-white px-3.5 py-2.5 text-left text-sm text-olive-900 hover:border-olive-300"
            >
              <span className="truncate">{currentBase}</span>
              <ChevronDown className="h-4 w-4 shrink-0 text-olive-500" />
            </button>
            {varietyOpen ? (
              <div className="absolute z-20 mt-1 w-full rounded-lg border border-olive-200 bg-white shadow-lg">
                <div className="flex items-center gap-2 border-b border-olive-100 px-3 py-2">
                  <Search className="h-4 w-4 text-olive-400" />
                  <input
                    autoFocus
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search varieties…"
                    className="w-full text-sm text-olive-900 focus:outline-none"
                  />
                </div>
                <ul className="max-h-60 overflow-auto py-1">
                  {filtered.length === 0 ? (
                    <li className="px-3 py-2 text-sm text-olive-500">No match</li>
                  ) : (
                    filtered.map((b) => (
                      <li key={b}>
                        <button
                          type="button"
                          onClick={() => pickVariety(b)}
                          className={cn("block w-full px-3 py-2 text-left text-sm hover:bg-olive-50", b === currentBase ? "font-medium text-olive-900" : "text-olive-700")}
                        >
                          {b}
                        </button>
                      </li>
                    ))
                  )}
                </ul>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* 3 · Size / packaging — hidden when only one */}
      {sizesForBase.length > 1 ? (
        <div>
          <span className="eyebrow mb-2 block">3 · Size / packaging</span>
          <div className="flex flex-wrap gap-2">
            {sizesForBase.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => setVariantId(v.id)}
                disabled={!v.inStock}
                className={cn(
                  "rounded-lg border px-3 py-1.5 text-sm transition-colors disabled:opacity-40",
                  v.id === selected.id ? "border-olive-800 bg-olive-800 text-white" : "border-olive-200 text-olive-700 hover:border-olive-400",
                )}
              >
                {parse(v).size ?? v.name}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {/* Live detail */}
      <div className="rounded-card border border-olive-100 bg-olive-50/50 p-4">
        <p className="text-sm font-medium text-olive-900">{selected.name}</p>
        <div className="mt-1 flex items-baseline gap-3">
          <span className={cn("font-display text-olive-900", selected.retailPriceCents === null ? "text-xl" : "text-2xl")}>
            {formatPriceOrRequest(selected.retailPriceCents)}
          </span>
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

      {/* Quantity + add */}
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
        {selected.inStock
          ? "No payment is taken online. We reply with a firm quote, freight, and lead time — usually the same business day."
          : "Currently out of stock. Add it to your cart and we'll tell you the next arrival date."}
      </p>
    </div>
  );
}
