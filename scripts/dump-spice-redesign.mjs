// Spice collections grouped by subcategory for the redesigned catalog samples.
// Run: npx tsx scripts/dump-spice-redesign.mjs <outfile>
import "dotenv/config";
import { writeFileSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
const out = process.argv[2] || "spice-redesign.json";
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

const run = async () => {
  const data = {};
  for (const slug of ["marrakech-natural-spices", "al-tayyib"]) {
    const c = await prisma.collection.findUnique({
      where: { slug },
      select: { name: true, categories: { orderBy: { position: "asc" }, select: { name: true,
        items: { orderBy: { position: "asc" }, select: { label: true,
          product: { select: { name: true, imageUrl: true } },
          variant: { select: { sku: true, name: true, unitsPerCase: true } } } } } } },
    });
    const groups = [];
    for (const cat of c.categories) {
      const items = cat.items.filter((i) => i.variant).map((i) => ({
        label: (i.label || i.product.name), sku: i.variant.sku, size: i.variant.name,
        upc: i.variant.unitsPerCase, imageUrl: i.product.imageUrl,
      }));
      if (items.length) groups.push({ sub: cat.name, items });
    }
    data[slug] = { name: c.name, groups };
  }
  writeFileSync(out, JSON.stringify(data, null, 0));
  for (const [k, v] of Object.entries(data)) console.log(k, v.groups.length, "subcats", v.groups.reduce((n, g) => n + g.items.length, 0), "items");
  await prisma.$disconnect();
};
run().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
