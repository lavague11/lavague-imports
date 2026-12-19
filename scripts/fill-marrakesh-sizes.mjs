// Fill unit size + units-per-case for the Marrakesh spice line from each
// product's own slug/name (they aren't in Noura's catalogue). The line ships 12
// per case; the size is the slug suffix (8oz, 16oz, 2-5oz=2.5oz, 1-lbs=1 lb).
// Backs up prior values. Run: node scripts/fill-marrakesh-sizes.mjs <backup.json>
import "dotenv/config";
import { writeFileSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const backupPath = process.argv[2];

function parseSize(slug) {
  // trailing size: -8oz, -16oz, -2-5oz (2.5oz), -1-lbs / -1-lb, -7-oz
  let m = slug.match(/-(\d+)-(\d+)oz\b/);           // 2-5oz -> 2.5 oz
  if (m) return `${m[1]}.${m[2]} oz`;
  m = slug.match(/-(\d+(?:\.\d+)?)\s*oz\b/) || slug.match(/-(\d+)-oz\b/);
  if (m) return `${m[1]} oz`;
  m = slug.match(/-(\d+(?:\.\d+)?)-lbs?\b/) || slug.match(/-(\d+)lbs?\b/);
  if (m) return `${m[1]} lb`;
  return null;
}

const run = async () => {
  const prods = await prisma.product.findMany({
    where: { isActive: true, source: "wix", name: { startsWith: "Marrakesh ", mode: "insensitive" } },
    select: { id: true, name: true, slug: true, casePack: true, variants: { orderBy: { position: "asc" }, select: { id: true, name: true, unitsPerCase: true } } },
  });
  const backup = []; let sized = 0, caseOnly = 0; const noSize = [];
  for (const p of prods) {
    const v = p.variants[0];
    if (!v) continue;
    const size = parseSize(p.slug);
    backup.push({ variantId: v.id, name: v.name, unitsPerCase: v.unitsPerCase, productId: p.id, casePack: p.casePack });
    await prisma.productVariant.update({ where: { id: v.id }, data: { name: size ?? v.name, unitsPerCase: 12 } });
    await prisma.product.update({ where: { id: p.id }, data: { casePack: 12 } });
    if (size) sized += 1; else { caseOnly += 1; noSize.push(p.name); }
  }
  writeFileSync(backupPath, JSON.stringify(backup, null, 1));
  console.log(`Marrakesh products: ${prods.length}. Size+case set: ${sized}. Case-only (no size in slug): ${caseOnly}.`);
  if (noSize.length) { console.log("No size parsed (set 12/case, kept unit name):"); noSize.forEach((n) => console.log("  - " + n)); }
  await prisma.$disconnect();
};
run().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
