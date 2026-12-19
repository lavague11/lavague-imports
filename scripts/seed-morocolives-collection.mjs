// Phase 2 pilot: build the Morocolives collection from the product's 39 variants.
// Non-destructive — the product + variants are untouched; we only add collection
// rows that reference them. Idempotent (rebuilds the collection cleanly).
// Run: node scripts/seed-morocolives-collection.mjs
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

function cat(n) {
  const s = n.toLowerCase();
  if (s.includes("harissa")) return "Harissa & Condiments";
  if (s.includes("preserved lemon")) return "Pickles & Specialty";
  if (s.includes("gherkin") || s.includes("giardiniera") || s.includes("pickled")) return "Pickles & Specialty";
  if (s.includes("hot pepper") || (s.includes("pepper") && !s.includes("olive"))) return "Pickles & Specialty";
  if (s.includes("kalamata")) return "Purple & Kalamata Olives";
  if (s.includes("stuffed")) return "Stuffed Olives";
  if (s.includes("oil cured") || s.includes("cured")) return "Cured Olives";
  if (s.includes("mix") || s.includes("mediterranean")) return "Mixed Olives";
  if (s.includes("black")) return "Black Olives";
  return "Green Olives";
}
const ORDER = ["Green Olives","Black Olives","Purple & Kalamata Olives","Cured Olives","Mixed Olives","Stuffed Olives","Pickles & Specialty","Harissa & Condiments"];

const run = async () => {
  const prod = await prisma.product.findFirst({
    where: { name: { contains: "morocolive", mode: "insensitive" } },
    select: { id: true, name: true, imageUrl: true, variants: { orderBy: { position: "asc" }, select: { id: true, name: true } } },
  });
  if (!prod) throw new Error("Morocolives product not found");

  // Clean rebuild
  const existing = await prisma.collection.findUnique({ where: { slug: "morocolives" }, select: { id: true } });
  if (existing) await prisma.collection.delete({ where: { id: existing.id } }); // cascade clears categories+items

  const col = await prisma.collection.create({
    data: { slug: "morocolives", name: "Morocolives", brand: "Morocolives", heroImageUrl: prod.imageUrl ?? null,
      description: "Moroccan olives, pickles and specialties — over 40 varieties.", layout: "grouped" },
    select: { id: true },
  });

  // group variants by category
  const groups = {};
  for (const v of prod.variants) { (groups[cat(v.name)] ??= []).push(v); }
  const usedCats = ORDER.filter((c) => groups[c]);
  const catId = {};
  let cpos = 0;
  for (const c of usedCats) {
    const cc = await prisma.collectionCategory.create({ data: { collectionId: col.id, name: c, position: cpos++ }, select: { id: true } });
    catId[c] = cc.id;
  }
  let n = 0;
  for (const c of usedCats) {
    let ipos = 0;
    for (const v of groups[c]) {
      await prisma.collectionItem.create({ data: { collectionId: col.id, categoryId: catId[c], productId: prod.id, variantId: v.id, label: v.name, position: ipos++ } });
      n++;
    }
  }
  console.log(`Morocolives collection built: ${usedCats.length} categories, ${n} items.`);
  for (const c of usedCats) console.log(`  ${c}: ${groups[c].length}`);
  await prisma.$disconnect();
};
run().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
