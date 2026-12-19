// Dump every product (name/brand/source/active/image) to a file for offline
// diffing against the Noura catalogue. Read-only.
// Run: npx tsx scripts/dump-all-products.mjs <outpath>
import "dotenv/config";
import { writeFileSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

const out = process.argv[2] || "all-products.json";
const run = async () => {
  const rows = await prisma.product.findMany({
    select: { id: true, slug: true, name: true, brand: true, source: true, isActive: true, imageUrl: true,
      categoryId: true, category: { select: { slug: true, name: true } } },
    orderBy: { name: "asc" },
  });
  const data = rows.map((r) => ({
    id: r.id, slug: r.slug, name: r.name, brand: r.brand, source: r.source,
    active: r.isActive, hasImage: !!r.imageUrl,
    categorySlug: r.category?.slug ?? null, categoryName: r.category?.name ?? null,
  }));
  writeFileSync(out, JSON.stringify(data, null, 0), "utf-8");
  console.log(`Wrote ${data.length} products to ${out}`);
  console.log("active+image:", data.filter((d) => d.active && d.hasImage).length);
  console.log("by source:", JSON.stringify([...data.reduce((m, d) => m.set(d.source ?? "(null)", (m.get(d.source ?? "(null)") ?? 0) + 1), new Map())].sort((a, b) => b[1] - a[1])));
  await prisma.$disconnect();
};
run().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
