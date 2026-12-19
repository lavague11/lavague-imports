import type { Metadata } from "next";
import Link from "next/link";

import { CollectionCard } from "@/components/catalog/collection-card";
import { CountrySelect } from "@/components/catalog/country-select";
import { ParamSelect } from "@/components/catalog/param-select";
import { ProductCard } from "@/components/catalog/product-card";
import { SearchBox } from "@/components/catalog/search-box";
import { ShowMore } from "@/components/catalog/show-more";
import { SortSelect } from "@/components/catalog/sort-select";
import { Container } from "@/components/ui/container";
import { Flag } from "@/components/ui/flag";
import {
  collectionNameForSlug,
  countryNameForSlug,
  getCategories,
  getCollectionFilters,
  getCountryFilters,
  getProductCount,
  getProducts,
  getStorefrontCollections,
  type ProductSort,
} from "@/lib/catalog";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Shop",
  description:
    "Moroccan olive oil, olives, spices, teas, and North African specialties — imported direct for retail and wholesale.",
};

const PAGE_SIZE = 24;

function firstValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function ShopPage({ searchParams }: PageProps<"/shop">) {
  const params = await searchParams;
  const activeCategory = firstValue(params.category);
  const activeCollectionSlug = firstValue(params.collection);
  const activeCountrySlug = firstValue(params.country);
  const search = firstValue(params.q)?.trim() ?? "";
  const sortParam = firstValue(params.sort);
  const sort = (["name", "price-asc", "price-desc"].includes(sortParam ?? "")
    ? sortParam
    : "featured") as ProductSort;
  // Progressive "Show more": `show` is how many products to render so far.
  const show = Math.max(
    PAGE_SIZE,
    Math.ceil((Number(firstValue(params.show)) || PAGE_SIZE) / PAGE_SIZE) * PAGE_SIZE,
  );

  const collectionName = activeCollectionSlug
    ? collectionNameForSlug(activeCollectionSlug)
    : undefined;
  const countryName = activeCountrySlug
    ? await countryNameForSlug(activeCountrySlug)
    : undefined;

  // Consolidation: outside of a search or the source-collection filter, hide the
  // members of multi-product collections and show one collection card for each
  // (filtered to the active department/country). A card only stands in for its
  // members when that card is actually shown, so no product is ever orphaned.
  const consolidate = !search && !activeCollectionSlug;
  const allCollections = consolidate ? await getStorefrontCollections() : [];
  const shownCollections = allCollections.filter(
    (c) =>
      (!activeCategory || c.categorySlug === activeCategory) &&
      (!countryName || c.country === countryName),
  );
  const excludeProductIds = shownCollections.flatMap((c) => c.productIds);

  const query = {
    categorySlug: activeCategory,
    collectionName,
    country: countryName,
    search: search || undefined,
    sort,
    excludeProductIds,
  };

  const [categories, collectionFilters, countryFilters, total, products] =
    await Promise.all([
      getCategories(),
      Promise.resolve(getCollectionFilters()),
      Promise.resolve(getCountryFilters()),
      getProductCount(query),
      getProducts({ ...query, limit: show, offset: 0 }),
    ]);

  const activeCategoryName = categories.find(
    (category) => category.slug === activeCategory,
  )?.name;
  const shownCount = products.length;
  const remaining = total - shownCount;

  // Header title: lead with the country (and its flag) when one is filtered.
  const headerTitle = countryName
    ? activeCategoryName
      ? `${activeCategoryName} from ${countryName}`
      : countryName
    : (activeCategoryName ?? "Shop all");

  // Build hrefs that preserve the other active filters.
  const hrefWith = (overrides: Record<string, string | undefined>) => {
    const next = new URLSearchParams();
    const merged = {
      category: activeCategory,
      collection: activeCollectionSlug,
      country: activeCountrySlug,
      q: search || undefined,
      sort: sort !== "featured" ? sort : undefined,
      ...overrides,
    };
    for (const [key, value] of Object.entries(merged)) {
      if (value) next.set(key, value);
    }
    const qs = next.toString();
    return qs ? `/shop?${qs}` : "/shop";
  };

  // Country · collection · sort — one row on every screen. Width classes let
  // them sit three-across on phones and size to content on desktop.
  const filterControls = () => (
    <>
      <CountrySelect
        selected={countryName ?? null}
        countries={countryFilters}
        className="w-full min-w-0 sm:w-auto"
      />
      <ParamSelect
        param="collection"
        value={activeCollectionSlug ?? ""}
        placeholder="Category"
        options={collectionFilters.map((c) => ({ value: c.slug, label: `${c.name} (${c.count})` }))}
        className="w-full min-w-0 px-2.5 text-xs sm:w-auto sm:px-4 sm:text-sm"
      />
      <SortSelect value={sort} className="w-full min-w-0 px-2.5 text-xs sm:w-auto sm:px-4 sm:text-sm" />
    </>
  );

  return (
    <Container className="py-6 sm:py-12 lg:py-16">
      <header className="max-w-2xl">
        <p className="eyebrow">{countryName ? "Foods of the world" : "The range"}</p>
        <h1 className="mt-2 flex items-center gap-3 text-3xl text-olive-900 sm:mt-3 sm:text-5xl">
          {countryName ? <Flag country={countryName} className="w-9 sm:w-12" /> : null}
          <span>{headerTitle}</span>
        </h1>
        {/* Long intro is desktop-only — kept minimal on phones. */}
        <p className="mt-4 hidden leading-relaxed text-olive-700 sm:block">
          Most of our range is sold wholesale and quoted to order. Add what you
          need to your cart and we&apos;ll come back with pricing, case
          packs, and freight — usually the same business day.
        </p>
      </header>

      <div className="mt-6 lg:mt-10 lg:grid lg:grid-cols-[210px_1fr] lg:gap-10">
        {/* Departments — sidebar on desktop */}
        <aside className="hidden lg:block">
          <nav
            aria-label="Departments"
            className="scrollbar-none sticky top-24 max-h-[calc(100vh-7rem)] overflow-y-auto pb-4"
          >
            <p className="eyebrow mb-3">Departments</p>
            <ul className="space-y-0.5">
              <li>
                <DeptLink
                  href={hrefWith({ category: undefined, show: undefined })}
                  isActive={!activeCategory}
                >
                  All products
                </DeptLink>
              </li>
              {categories.map((category) => (
                <li key={category.id}>
                  <DeptLink
                    href={hrefWith({ category: category.slug, show: undefined })}
                    isActive={activeCategory === category.slug}
                  >
                    {category.name}
                  </DeptLink>
                </li>
              ))}
            </ul>
          </nav>
        </aside>

        <div className="min-w-0">
          {/* Departments — horizontal strip on mobile/tablet */}
          <nav
            aria-label="Departments"
            className="scrollbar-none -mx-5 flex gap-2 overflow-x-auto px-5 pb-1 sm:-mx-8 sm:px-8 lg:hidden"
          >
            <CategoryPill
              href={hrefWith({ category: undefined, show: undefined })}
              isActive={!activeCategory}
            >
              All
            </CategoryPill>
            {categories.map((category) => (
              <CategoryPill
                key={category.id}
                href={hrefWith({ category: category.slug, show: undefined })}
                isActive={activeCategory === category.slug}
              >
                {category.name}
              </CategoryPill>
            ))}
          </nav>

          {/* Search with live product/country suggestions */}
          <SearchBox initialQuery={search} />

          {/* Country · collection · sort — one row on all sizes, instant on change. */}
          <div className="mt-3 grid grid-cols-3 items-center gap-2 sm:flex sm:flex-wrap">
            {filterControls()}
          </div>

          {/* Active filter chips */}
          {countryName || collectionName ? (
            <div className="mt-4 flex flex-wrap items-center gap-2 text-sm text-olive-700">
              {countryName ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-olive-100 px-3 py-1 font-medium text-olive-800">
                  <Flag country={countryName} className="w-4" />
                  {countryName}
                  <Link
                    href={hrefWith({ country: undefined, show: undefined })}
                    aria-label="Clear country filter"
                    className="text-olive-500 hover:text-olive-900"
                  >
                    ✕
                  </Link>
                </span>
              ) : null}
              {collectionName ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-olive-100 px-3 py-1 font-medium text-olive-800">
                  {collectionName}
                  <Link
                    href={hrefWith({ collection: undefined, show: undefined })}
                    aria-label="Clear collection filter"
                    className="text-olive-500 hover:text-olive-900"
                  >
                    ✕
                  </Link>
                </span>
              ) : null}
            </div>
          ) : null}

          {products.length === 0 && shownCollections.length === 0 ? (
            <div className="py-20 text-center">
              <h2 className="text-2xl text-olive-900">Nothing matched that</h2>
              <p className="mt-3 text-olive-600">
                Try a different search, or{" "}
                <Link href="/shop" className="underline hover:text-olive-900">
                  browse everything we carry
                </Link>
                . If you&apos;re after something we don&apos;t list, ask us — we
                source to order for trade accounts.
              </p>
            </div>
          ) : (
            <>
              <p className="mt-6 text-sm text-olive-600" aria-live="polite">
                Showing {shownCount} of {total}
                {total === 1 ? " product" : " products"}
                {shownCollections.length
                  ? ` and ${shownCollections.length} ${shownCollections.length === 1 ? "collection" : "collections"}`
                  : ""}
                {search ? ` matching “${search}”` : ""}
              </p>
              <div className="mt-6 grid grid-cols-2 gap-4 sm:gap-6 xl:grid-cols-3">
                {shownCollections.map((collection) => (
                  <CollectionCard key={collection.slug} collection={collection} />
                ))}
                {products.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>

              {remaining > 0 ? (
                <ShowMore
                  nextCount={shownCount + PAGE_SIZE}
                  remaining={remaining}
                  pageSize={PAGE_SIZE}
                />
              ) : null}
            </>
          )}
        </div>
      </div>
    </Container>
  );
}

function DeptLink({
  href,
  isActive,
  children,
}: {
  href: string;
  isActive: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={isActive ? "page" : undefined}
      className={cn(
        "block rounded-lg px-3 py-2 text-sm transition-colors",
        isActive
          ? "bg-olive-900 font-medium text-white"
          : "text-olive-700 hover:bg-olive-50 hover:text-olive-900",
      )}
    >
      {children}
    </Link>
  );
}

function CategoryPill({
  href,
  isActive,
  children,
}: {
  href: string;
  isActive: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={isActive ? "page" : undefined}
      className={cn(
        "shrink-0 rounded-full border px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors",
        isActive
          ? "border-olive-900 bg-olive-900 text-white"
          : "border-olive-200 text-olive-700 hover:border-olive-400 hover:bg-olive-50",
      )}
    >
      {children}
    </Link>
  );
}
