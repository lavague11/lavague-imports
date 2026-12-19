import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";

import { CollectionSelector } from "@/components/cart/collection-selector";
import { Container } from "@/components/ui/container";
import { getCollectionBySlug } from "@/lib/catalog";

export async function generateMetadata({
  params,
}: PageProps<"/shop/collection/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const collection = await getCollectionBySlug(slug);
  if (!collection) return { title: "Collection not found" };
  return {
    title: collection.name,
    description: collection.description ?? `Browse the ${collection.name} collection.`,
  };
}

export default async function CollectionPage({
  params,
}: PageProps<"/shop/collection/[slug]">) {
  const { slug } = await params;
  const collection = await getCollectionBySlug(slug);
  if (!collection) notFound();

  const totalItems = collection.categories.reduce((n, c) => n + c.items.length, 0);

  return (
    <Container className="py-10 lg:py-14">
      <nav aria-label="Breadcrumb">
        <ol className="flex flex-wrap items-center gap-1.5 text-sm text-olive-600">
          <li>
            <Link href="/shop" className="hover:text-olive-900 hover:underline">
              Shop
            </Link>
          </li>
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          <li aria-current="page" className="text-olive-900">
            {collection.name}
          </li>
        </ol>
      </nav>

      <div className="mt-8 max-w-2xl">
        {collection.brand ? <p className="eyebrow">{collection.brand}</p> : null}
        <h1 className="mt-3 text-3xl leading-tight text-olive-900 sm:text-4xl">
          {collection.name}
        </h1>
        {collection.description ? (
          <p className="mt-3 text-lg text-olive-600">{collection.description}</p>
        ) : null}
        <p className="mt-2 text-sm text-olive-600">
          {totalItems} products across {collection.categories.length}{" "}
          {collection.categories.length === 1 ? "category" : "categories"}. Pick a
          category, then a variety and size — everything ships from one order.
        </p>
      </div>

      <div className="mt-10 max-w-2xl rounded-card border border-olive-100 bg-white p-5 sm:p-6">
        <CollectionSelector categories={collection.categories} />
      </div>

      <p className="mt-8 max-w-2xl text-sm text-olive-600">
        Buying for a business?{" "}
        <Link
          href="/wholesale"
          className="font-medium text-olive-800 underline underline-offset-4 hover:text-olive-900"
        >
          Open a wholesale account
        </Link>{" "}
        for case pricing and delivery.
      </p>
    </Container>
  );
}
