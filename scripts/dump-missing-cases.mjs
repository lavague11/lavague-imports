// Dump the sellable (active+photo) SKUs still missing units/case, as a fill-in CSV.
// Run: npx tsx scripts/dump-missing-cases.mjs <out.csv>
import "dotenv/config";
import { writeFileSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
const out = process.argv[2] || "missing-cases.csv";
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const run = async () => {
  const rows = await prisma.productVariant.findMany({
    where: { unitsPerCase: null, product: { isActive: true, imageUrl: { not: null } } },
    select: { sku: true, name: true, product: { select: { name: true, brand: true, category: { select: { name: true } } } } },
    orderBy: [{ product: { brand: "asc" } }, { product: { name: "asc" } }],
  });
  const esc = (s) => `"${String(s ?? "").replace(/"/g, '""')}"`;
  const lines = ["Brand,Product,Size,SKU,Category,Units per case (FILL IN)"];
  for (const v of rows) lines.push([v.product.brand, v.product.name, v.name, v.sku, v.product.category?.name, ""].map(esc).join(","));
  writeFileSync(out, lines.join("\n"), "utf-8");
  console.log(`Wrote ${rows.length} SKUs needing a case pack -> ${out}`);
  await prisma.$disconnect();
};
run().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
