import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { ProductImage } from "@/components/catalog/product-image";
import { Flag } from "@/components/ui/flag";
import type { CollectionCardData } from "@/lib/catalog";

// A single card standing in for a whole collection in the shop grid. Links to
// the collection's browse page rather than a product page.
export function CollectionCard({ collection }: { collection: CollectionCardData }) {
  const href = `/shop/collection/${collection.slug}`;
  return (
    <article className="group flex flex-col overflow-hidden rounded-card border border-olive-200 bg-white ring-1 ring-olive-100 transition-shadow hover:shadow-lg hover:shadow-olive-900/5">
      <Link href={href} className="relative block">
        <ProductImage
          src={collection.heroImageUrl}
          alt={collection.name}
          className="aspect-square w-full border-b border-olive-50"
        />
        <span className="absolute top-3 left-3 rounded-full bg-olive-900/90 px-2.5 py-1 text-xs font-medium text-white">
          Collection · {collection.productCount}
        </span>
      </Link>

      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <p className="eyebrow flex items-center gap-1.5 truncate">
          {collection.country ? (
            <>
              <Flag country={collection.country} className="w-4" />
              <span className="normal-case tracking-normal text-olive-800">
                {collection.country}
              </span>
            </>
          ) : (
            <span className="truncate">{collection.brand ?? collection.categoryName}</span>
          )}
        </p>
        <h3 className="mt-1.5 min-h-[2.6rem] text-sm leading-snug sm:min-h-[2.9rem] sm:text-base">
          <Link href={href} className="line-clamp-2 text-olive-900 hover:underline">
            {collection.name}
          </Link>
        </h3>

        <div className="mt-3 flex min-h-6 items-baseline gap-2">
          <span className="text-sm font-medium text-olive-600">
            {collection.productCount} products
          </span>
        </div>

        <div className="mt-auto pt-4">
          <Link
            href={href}
            className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-full border border-olive-300 bg-white px-4 text-sm font-medium text-olive-900 transition-colors hover:border-olive-500 hover:bg-olive-50"
          >
            Browse collection
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </article>
  );
}
