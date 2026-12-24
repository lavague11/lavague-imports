// List of active products with NO photo (the items added to the catalogue as
// "Additional Items" / photo-to-follow). For sourcing photos.
// Run: npx tsx scripts/dump-nophoto-items.mjs <outfile.json>
import "dotenv/config";
import { writeFileSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
const out = process.argv[2] || "nophoto-items.json";
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const run = async () => {
  const rows = await prisma.product.findMany({
    where: { isActive: true, imageUrl: null },
    select: { name: true, brand: true, source: true, origin: true, categoryId: true,
      variants: { orderBy: { position: "asc" }, select: { sku: true, name: true, unitsPerCase: true } } },
    orderBy: [{ source: "asc" }, { name: "asc" }],
  });
  const flat = [];
  for (const p of rows) {
    const vs = p.variants.length ? p.variants : [{ sku: "", name: "", unitsPerCase: null }];
    for (const v of vs) flat.push({
      source: p.source || "", brand: p.brand || "", product: p.name,
      size: v.name || "", unitsPerCase: v.unitsPerCase ?? "", sku: v.sku || "",
      category: (p.categoryId || "").replace(/^cat_/, ""),
    });
  }
  writeFileSync(out, JSON.stringify(flat, null, 0));
  console.log("no-photo products:", rows.length, " SKU rows:", flat.length);
  const bySrc = {};
  for (const r of flat) bySrc[r.source] = (bySrc[r.source] || 0) + 1;
  console.log("by source (SKU rows):", bySrc);
  await prisma.$disconnect();
};
run().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
