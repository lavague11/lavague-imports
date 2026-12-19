// Fill units-per-case on the Dec-2026 container products from Noura's catalogue
// (nourainc.com). Only sets quantities that were missing or confirms them.
// Run: node scripts/apply-noura-quantities.mjs
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

// productId -> { unitsPerCase for the (first) variant, label }  (from Noura)
const Q = [
  ["cmxqm5x7200009wvu5vbdmbai", 20, "Boukhari 250g ×20"],
  ["cmxqm5x8z00029wvus7lsqk9o", 20, "Niziere Emotion 250g ×20"],
  ["cmxqm5x9u00049wvuspq0da6q", 20, "Niziere Petit Dejeuner (Breakfast) 250g ×20"],
  ["cmxqm5xap00069wvurnrkbagp", 20, "Bonal 250g ×20"],
  ["cmxqm5xbk00089wvuqcr5l2dh", 20, "Aroma 250g ×20"],
  ["cmxqm5xce000a9wvunllh8rn0", 20, "Oscar 250g ×20"],
  ["custom_1001-algerian-ground-coffee-espresso", 20, "1001 250g ×20"],
];

const run = async () => {
  for (const [pid, upc, label] of Q) {
    const v = await prisma.productVariant.findFirst({ where: { productId: pid }, orderBy: { position: "asc" } });
    if (!v) { console.log(`  ! no variant for ${label}`); continue; }
    await prisma.productVariant.update({ where: { id: v.id }, data: { unitsPerCase: upc } });
    await prisma.product.update({ where: { id: pid }, data: { casePack: upc } });
    console.log(`  ✓ ${label}  (was ${v.unitsPerCase ?? "—"})`);
  }
  await prisma.$disconnect();
};
run().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
