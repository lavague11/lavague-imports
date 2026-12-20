// Full audit dump: every product + variant with the fields needed to audit
// families, duplicates, and missing case quantities. Read-only.
// Run: npx tsx scripts/dump-audit-full.mjs <outfile>
import "dotenv/config";
import { writeFileSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
const out = process.argv[2] || "audit.json";
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

const run = async () => {
  const rows = await prisma.product.findMany({
    select: {
      id: true, slug: true, name: true, brand: true, origin: true, source: true,
      isActive: true, imageUrl: true, categoryId: true,
      category: { select: { slug: true, name: true } },
      variants: { orderBy: { position: "asc" }, select: { id: true, name: true, sku: true, unitsPerCase: true, retailPriceCents: true, inStock: true } },
    },
    orderBy: { name: "asc" },
  });
  const data = rows.map((r) => ({
    id: r.id, slug: r.slug, name: r.name, brand: r.brand, origin: r.origin, source: r.source,
    active: r.isActive, hasImage: !!r.imageUrl,
    categorySlug: r.category?.slug ?? null, categoryName: r.category?.name ?? null,
    variants: r.variants.map((v) => ({ name: v.name, sku: v.sku, upc: v.unitsPerCase, price: v.retailPriceCents, inStock: v.inStock })),
  }));
  writeFileSync(out, JSON.stringify(data, null, 0), "utf-8");
  const vcount = data.reduce((n, p) => n + p.variants.length, 0);
  const missUpc = data.reduce((n, p) => n + p.variants.filter((v) => v.upc == null).length, 0);
  console.log(`products ${data.length}, variants ${vcount}, variants missing units/case ${missUpc}`);
  console.log(`active+image ${data.filter((p) => p.active && p.hasImage).length}`);
  await prisma.$disconnect();
};
run().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
