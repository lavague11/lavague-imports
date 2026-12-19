import "server-only";

import { getPrisma } from "@/lib/db";
import { flagFor } from "@/lib/countries";
import {
  categories as seedCategories,
  collectionFilters as seedCollectionFilters,
  countryFilters as seedCountryFilters,
  products as seedProducts,
} from "./data";
import type {
  Category,
  CollectionFilter,
  CountryFilter,
  Product,
} from "./types";

export * from "./types";

/**
 * Catalog reads go through here. When DATABASE_URL is set the data comes from
 * Postgres; otherwise the generated catalog is served so the storefront still
 * renders during development and before the first migration.
 */

/** The shape of the `product` rows the queries below select. */
interface ProductRow {
  id: string;
  slug: string;
  name: string;
  tagline: string | null;
  description: string;
  origin: string | null;
  brand: string | null;
  imageUrl: string | null;
  images: string[];
  source: string | null;
  minPriceCents: number | null;
  ribbon: string | null;
  collections: string[];
  isFeatured: boolean;
  isFragile: boolean;
  availability: "AVAILABLE" | "LIMITED" | "UNAVAILABLE";
  category: { slug: string; name: string };
  variants: {
    id: string;
    sku: string;
    name: string;
    retailPriceCents: number | null;
    compareAtPriceCents: number | null;
    unitsPerCase: number | null;
    minOrderCases: number | null;
    inStock: boolean;
  }[];
}

function toProduct(row: ProductRow): Product {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    tagline: row.tagline,
    description: row.description,
    origin: row.origin,
    brand: row.brand,
    imageUrl: row.imageUrl,
    images: row.images ?? [],
    source: row.source,
    minPriceCents: row.minPriceCents,
    ribbon: row.ribbon,
    isFeatured: row.isFeatured,
    isFragile: row.isFragile,
    availability: row.availability,
    categorySlug: row.category.slug,
    categoryName: row.category.name,
    collections: row.collections,
    variants: row.variants.map((variant) => ({
      id: variant.id,
      sku: variant.sku,
      name: variant.name,
      retailPriceCents: variant.retailPriceCents,
      compareAtPriceCents: variant.compareAtPriceCents,
      unitsPerCase: variant.unitsPerCase,
      minOrderCases: variant.minOrderCases,
      inStock: variant.inStock,
    })),
  };
}

/**
 * Logs a database read failure and signals the caller to use the generated
 * fallback catalog. Keeps the storefront serving if the database is briefly
 * unreachable (e.g. connection limits, or a temporary DB that has expired).
 */
function onDbError(scope: string, error: unknown): null {
  console.error(`[catalog] ${scope} DB read failed; using fallback catalog`, error);
  return null;
}

export async function getCategories(): Promise<Category[]> {
  const prisma = getPrisma();
  if (prisma) {
    try {
      const rows = await prisma.category.findMany({ orderBy: { position: "asc" } });
      return rows.map((row) => ({
        id: row.id,
        slug: row.slug,
        name: row.name,
        description: row.description ?? "",
      }));
    } catch (error) {
      onDbError("getCategories", error);
    }
  }
  return seedCategories;
}

/** The raw source collections, for the shop's collection filter list. */
export function getCollectionFilters(): CollectionFilter[] {
  return seedCollectionFilters;
}

/** Distinct, non-empty brand names (for the brand type-ahead). */
export async function getBrandNames(): Promise<string[]> {
  const prisma = getPrisma();
  if (!prisma) return [];
  try {
    const rows = await prisma.product.groupBy({ by: ["brand"], _count: { _all: true } });
    return rows
      .filter((r) => r.brand && r.brand.trim())
      .sort((a, b) => b._count._all - a._count._all)
      .map((r) => r.brand as string);
  } catch (error) {
    return onDbError("getBrandNames", error) ?? [];
  }
}

export function collectionNameForSlug(slug: string): string | undefined {
  return seedCollectionFilters.find((c) => c.slug === slug)?.name;
}

const countrySlug = (name: string) =>
  name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/**
 * The countries products are stocked from, with flags and counts. Derived from
 * the live catalog when the DB is reachable so custom-product origins (e.g.
 * Italy) appear; falls back to the generated seed list otherwise.
 */
export async function getCountryFilters(): Promise<CountryFilter[]> {
  const prisma = getPrisma();
  if (prisma) {
    try {
      const rows = await prisma.product.groupBy({
        by: ["origin"],
        where: { isActive: true, origin: { not: null }, imageUrl: { not: null } },
        _count: { _all: true },
      });
      const seedBySlug = new Map(seedCountryFilters.map((c) => [c.name, c]));
      const list = rows
        .map((r) => {
          const name = r.origin as string;
          const seed = seedBySlug.get(name);
          return {
            name,
            slug: seed?.slug ?? countrySlug(name),
            flag: seed?.flag ?? flagFor(name),
            count: r._count._all,
          };
        })
        .sort((a, b) => b.count - a.count);
      if (list.length) return list;
    } catch (error) {
      onDbError("getCountryFilters", error);
    }
  }
  return seedCountryFilters;
}

export async function countryNameForSlug(slug: string): Promise<string | undefined> {
  const country = (await getCountryFilters()).find((c) => c.slug === slug);
  return country?.name;
}

export interface ProductQuery {
  categorySlug?: string;
  /** Raw source collection name, e.g. "Marrakesh Spices". */
  collectionName?: string;
  /** Country of origin, e.g. "Morocco". */
  country?: string;
  /** Free-text match across name, brand, tagline, and country. */
  search?: string;
  featuredOnly?: boolean;
  /** Product ids to hide — the storefront grid hides multi-product collection
   *  members and shows one collection card in their place. */
  excludeProductIds?: string[];
  /** "featured" (default curated order) · "name" · "price-asc" · "price-desc". */
  sort?: ProductSort;
  limit?: number;
  offset?: number;
}

export type ProductSort = "featured" | "name" | "price-asc" | "price-desc";

const priceOf = (p: Product) => p.minPriceCents ?? Number.POSITIVE_INFINITY;

function sortProducts(list: Product[], sort: ProductSort | undefined): Product[] {
  switch (sort) {
    case "name":
      return [...list].sort((a, b) => a.name.localeCompare(b.name));
    case "price-asc":
      return [...list].sort((a, b) => priceOf(a) - priceOf(b));
    case "price-desc":
      return [...list].sort((a, b) => (b.minPriceCents ?? -1) - (a.minPriceCents ?? -1));
    default:
      return list; // already in the curated featured/position order
  }
}

function prismaOrderBy(sort: ProductSort | undefined) {
  switch (sort) {
    case "name":
      return [{ name: "asc" as const }];
    case "price-asc":
      return [{ minPriceCents: { sort: "asc" as const, nulls: "last" as const } }, { name: "asc" as const }];
    case "price-desc":
      return [{ minPriceCents: { sort: "desc" as const, nulls: "last" as const } }, { name: "asc" as const }];
    default:
      return [{ position: "asc" as const }, { name: "asc" as const }];
  }
}

function prismaWhere(query: ProductQuery) {
  return {
    isActive: true,
    // Mirror the build-time hide: only list products that have a photo.
    imageUrl: { not: null },
    ...(query.categorySlug ? { category: { slug: query.categorySlug } } : {}),
    ...(query.collectionName ? { collections: { has: query.collectionName } } : {}),
    ...(query.country ? { origin: query.country } : {}),
    ...(query.featuredOnly ? { isFeatured: true } : {}),
    ...(query.excludeProductIds?.length ? { id: { notIn: query.excludeProductIds } } : {}),
    ...(query.search
      ? {
          OR: [
            { name: { contains: query.search, mode: "insensitive" as const } },
            { brand: { contains: query.search, mode: "insensitive" as const } },
            { tagline: { contains: query.search, mode: "insensitive" as const } },
            { origin: { contains: query.search, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };
}

function sliceSeed(query: ProductQuery): Product[] {
  const filtered = sortProducts(filterSeedProducts(query), query.sort);
  const start = query.offset ?? 0;
  return query.limit != null
    ? filtered.slice(start, start + query.limit)
    : filtered.slice(start);
}

export async function getProducts(query: ProductQuery = {}): Promise<Product[]> {
  const prisma = getPrisma();
  if (prisma) {
    try {
      const rows = await prisma.product.findMany({
        where: prismaWhere(query),
        include: {
          category: true,
          variants: { orderBy: { position: "asc" } },
        },
        orderBy: prismaOrderBy(query.sort),
        ...(query.limit != null ? { take: query.limit } : {}),
        ...(query.offset != null ? { skip: query.offset } : {}),
      });
      return rows.map(toProduct);
    } catch (error) {
      onDbError("getProducts", error);
    }
  }
  return sliceSeed(query);
}

export async function getProductCount(query: ProductQuery = {}): Promise<number> {
  const prisma = getPrisma();
  if (prisma) {
    try {
      return await prisma.product.count({ where: prismaWhere(query) });
    } catch (error) {
      onDbError("getProductCount", error);
    }
  }
  return filterSeedProducts(query).length;
}

export async function getProductBySlug(slug: string): Promise<Product | null> {
  const prisma = getPrisma();
  if (prisma) {
    try {
      const row = await prisma.product.findUnique({
        where: { slug },
        include: {
          category: true,
          variants: { orderBy: { position: "asc" } },
        },
      });
      return row ? toProduct(row) : null;
    } catch (error) {
      onDbError("getProductBySlug", error);
    }
  }
  return seedProducts.find((product) => product.slug === slug) ?? null;
}

/** A collection's grouping (Phase 2/3), resolved to real products + variants so
 *  the storefront can build a Category → Variety → Size selector. Every item
 *  carries its own product (slug/name), so a collection may span one product
 *  with many variants (Morocolives) or many single-variant products (Marrakech,
 *  Al Tayyib). Non-destructive: items only reference existing products/variants. */
export interface CollectionItemData {
  variantId: string;
  sku: string;
  productSlug: string;
  productName: string;
  variantName: string;
  variety: string;
  size: string | null;
  retailPriceCents: number | null;
  compareAtPriceCents: number | null;
  unitsPerCase: number | null;
  inStock: boolean;
}
export interface CollectionCategoryData {
  id: string;
  name: string;
  items: CollectionItemData[];
}
export interface CollectionData {
  slug: string;
  name: string;
  brand: string | null;
  description: string | null;
  categories: CollectionCategoryData[];
}

// Split a single-product variant name like "Kalamata Sliced · Case of 2 × 10 lb"
// into a variety (before the separator) and a size (after). Falls back to the
// whole string as the variety when there's no separator.
function splitVariantName(name: string): { variety: string; size: string | null } {
  const idx = name.indexOf("·");
  if (idx === -1) return { variety: name.trim(), size: null };
  return { variety: name.slice(0, idx).trim(), size: name.slice(idx + 1).trim() || null };
}

async function buildCollectionData(
  col: {
    slug: string;
    name: string;
    brand: string | null;
    description: string | null;
    categories: { id: string; name: string; items: { variantId: string | null; label: string | null; productId: string }[] }[];
  },
): Promise<CollectionData | null> {
  const prisma = getPrisma();
  if (!prisma) return null;
  const variantIds = col.categories.flatMap((c) => c.items.map((i) => i.variantId)).filter((v): v is string => !!v);
  if (variantIds.length === 0) return null;
  const variants = await prisma.productVariant.findMany({
    where: { id: { in: variantIds } },
    select: {
      id: true, sku: true, name: true, retailPriceCents: true, compareAtPriceCents: true,
      unitsPerCase: true, inStock: true,
      product: { select: { slug: true, name: true } },
    },
  });
  const byId = new Map(variants.map((v) => [v.id, v]));
  const distinctProducts = new Set(variants.map((v) => v.product.slug));
  const singleProduct = distinctProducts.size === 1;

  const categories = col.categories
    .map((c) => ({
      id: c.id,
      name: c.name,
      items: c.items
        .map((i) => {
          const v = i.variantId ? byId.get(i.variantId) : undefined;
          if (!v) return null;
          const { variety, size } = singleProduct
            ? splitVariantName(i.label ?? v.name)
            : { variety: (i.label ?? v.product.name).trim(), size: v.name?.trim() || null };
          return {
            variantId: v.id,
            sku: v.sku,
            productSlug: v.product.slug,
            productName: v.product.name,
            variantName: v.name,
            variety,
            size,
            retailPriceCents: v.retailPriceCents,
            compareAtPriceCents: v.compareAtPriceCents,
            unitsPerCase: v.unitsPerCase,
            inStock: v.inStock,
          } satisfies CollectionItemData;
        })
        .filter((i): i is CollectionItemData => i !== null),
    }))
    .filter((c) => c.items.length > 0);
  if (categories.length === 0) return null;
  return { slug: col.slug, name: col.name, brand: col.brand, description: col.description, categories };
}

/** Full data for a site-visible collection by slug (for /shop/collection/[slug]). */
export async function getCollectionBySlug(slug: string): Promise<CollectionData | null> {
  const prisma = getPrisma();
  if (!prisma) return null;
  try {
    const col = await prisma.collection.findFirst({
      where: { slug, isActive: true, showOnSite: true },
      select: {
        slug: true, name: true, brand: true, description: true,
        categories: {
          orderBy: { position: "asc" },
          select: {
            id: true, name: true,
            items: { where: { variantId: { not: null } }, orderBy: { position: "asc" }, select: { variantId: true, label: true, productId: true } },
          },
        },
      },
    });
    if (!col) return null;
    return buildCollectionData(col);
  } catch (error) {
    onDbError("getCollectionBySlug", error);
    return null;
  }
}

/** A storefront collection card for the shop grid — one card standing in for
 *  all of a collection's member products. */
export interface CollectionCardData {
  slug: string;
  name: string;
  brand: string | null;
  heroImageUrl: string | null;
  productCount: number;
  /** Member product ids — the grid hides these and shows this card instead. */
  productIds: string[];
  /** Primary department (most common among members) — for grid filtering. */
  categorySlug: string | null;
  categoryName: string | null;
  /** Primary origin (most common among members) — for country filtering. */
  country: string | null;
  position: number;
}

function topBy<T>(items: T[], key: (t: T) => string | null | undefined): string | null {
  const counts = new Map<string, number>();
  for (const it of items) {
    const k = key(it);
    if (k) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  let best: string | null = null;
  let bestN = 0;
  for (const [k, n] of counts) if (n > bestN) { best = k; bestN = n; }
  return best;
}

/** Multi-product site-visible collections as grid cards, each summarising and
 *  standing in for its member products. Single-product collections (e.g.
 *  Morocolives) are excluded — they keep their normal product card. */
export async function getStorefrontCollections(): Promise<CollectionCardData[]> {
  const prisma = getPrisma();
  if (!prisma) return [];
  try {
    const cols = await prisma.collection.findMany({
      where: { isActive: true, showOnSite: true, showInCatalog: true },
      orderBy: { position: "asc" },
      select: {
        slug: true, name: true, brand: true, heroImageUrl: true, position: true,
        items: {
          select: {
            product: {
              select: { id: true, imageUrl: true, origin: true, category: { select: { slug: true, name: true } } },
            },
          },
        },
      },
    });
    return cols
      .map((col) => {
        // Distinct products (items may be variants of the same product).
        const byId = new Map(col.items.map((i) => [i.product.id, i.product]));
        const products = [...byId.values()];
        const productIds = [...byId.keys()];
        const uniqueImages = products.map((p) => p.imageUrl).filter((u): u is string => !!u);
        const catSlug = topBy(products, (p) => p.category?.slug);
        const catName = products.find((p) => p.category?.slug === catSlug)?.category?.name ?? null;
        return {
          slug: col.slug,
          name: col.name,
          brand: col.brand,
          heroImageUrl: col.heroImageUrl ?? uniqueImages[0] ?? null,
          productCount: products.length,
          productIds,
          categorySlug: catSlug,
          categoryName: catName,
          country: topBy(products, (p) => p.origin),
          position: col.position,
        } satisfies CollectionCardData;
      })
      // Only consolidate real multi-product collections.
      .filter((c) => c.productCount > 1);
  } catch (error) {
    onDbError("getStorefrontCollections", error);
    return [];
  }
}

/** The site-visible collection a product belongs to, resolved to full selector
 *  data (so a single-product collection's product page can show the selector). */
export async function getProductCollection(productId: string): Promise<CollectionData | null> {
  const prisma = getPrisma();
  if (!prisma) return null;
  try {
    const col = await prisma.collection.findFirst({
      where: { isActive: true, showOnSite: true, items: { some: { productId } } },
      select: {
        slug: true, name: true, brand: true, description: true,
        categories: {
          orderBy: { position: "asc" },
          select: {
            id: true, name: true,
            items: { where: { variantId: { not: null } }, orderBy: { position: "asc" }, select: { variantId: true, label: true, productId: true } },
          },
        },
      },
    });
    if (!col) return null;
    return buildCollectionData(col);
  } catch (error) {
    onDbError("getProductCollection", error);
    return null;
  }
}

export interface PricedVariant {
  variantId: string;
  sku: string;
  variantName: string;
  productName: string;
  unitPriceCents: number | null;
}

/**
 * Authoritative pricing for a set of variant ids. Quote submissions re-price
 * against this rather than trusting the amounts held in the browser. A null
 * price is preserved as null (quote-only line).
 */
export async function getVariantsByIds(
  ids: string[],
): Promise<Map<string, PricedVariant>> {
  const unique = [...new Set(ids)];
  const result = new Map<string, PricedVariant>();
  if (unique.length === 0) return result;

  const prisma = getPrisma();

  if (!prisma) {
    for (const product of seedProducts) {
      for (const variant of product.variants) {
        if (unique.includes(variant.id)) {
          result.set(variant.id, {
            variantId: variant.id,
            sku: variant.sku,
            variantName: variant.name,
            productName: product.name,
            unitPriceCents: variant.retailPriceCents,
          });
        }
      }
    }
    return result;
  }

  try {
    const rows = await prisma.productVariant.findMany({
      where: { id: { in: unique } },
      include: { product: { select: { name: true } } },
    });
    for (const row of rows) {
      result.set(row.id, {
        variantId: row.id,
        sku: row.sku,
        variantName: row.name,
        productName: row.product.name,
        unitPriceCents: row.retailPriceCents,
      });
    }
  } catch (error) {
    // A write path (quote submission) depends on this; surface rather than
    // silently re-pricing against stale fallback data.
    onDbError("getVariantsByIds", error);
    throw error;
  }

  return result;
}

export async function getProductSlugs(): Promise<string[]> {
  const prisma = getPrisma();
  if (prisma) {
    try {
      const rows = await prisma.product.findMany({
        where: { isActive: true, imageUrl: { not: null } },
        select: { slug: true },
      });
      return rows.map((row) => row.slug);
    } catch (error) {
      onDbError("getProductSlugs", error);
    }
  }
  return seedProducts.filter((product) => !product.hidden).map((product) => product.slug);
}

function filterSeedProducts(query: ProductQuery): Product[] {
  const needle = query.search?.trim().toLowerCase();

  return seedProducts.filter((product) => {
    if (product.hidden) return false;
    if (query.categorySlug && product.categorySlug !== query.categorySlug) {
      return false;
    }
    if (query.collectionName && !product.collections.includes(query.collectionName)) {
      return false;
    }
    if (query.country && product.origin !== query.country) {
      return false;
    }
    if (query.featuredOnly && !product.isFeatured) {
      return false;
    }
    if (needle) {
      const haystack = [
        product.name,
        product.brand,
        product.tagline,
        product.origin,
        product.categoryName,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(needle)) return false;
    }
    return true;
  });
}
