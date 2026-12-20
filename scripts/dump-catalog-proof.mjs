// Dump proof data for the catalog rebuild: Olive Oil section (grid) + Morocolives
// (big-variation list). Writes JSON the Python builder reads. Read-only.
// Run: npx tsx scripts/dump-catalog-proof.mjs <outdir>
import "dotenv/config";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
const out = process.argv[2] || ".";
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

const run = async () => {
  // Olive oils (clean set, grouped by brand order)
  const oilNames = [
    "Extra Virgin Olive Oil El Ouazzania",
    "Virgin Olive Oil El Ouazzania",
    "Olive Oil Virgin El Ouazzania 5l",
    "Al Maghribya Moroccan Extra Virgin Olive Oil 1l*15 1 L",
    "Al Maghribya Moroccan Extra Virgin Olive Oil 2l*12 2 L",
    "Al Maghribya Moroccan Extra Virgin Olive Oil 5l*4 5 L",
    "The Red - Moroccan Extra Virgin Olive Oil - 3L Tin",
    "The Blue - Moroccan Extra Virgin Olive Oil - 3L Tin",
    "Red Olive Oil - Bold & Dynamic - 500ml",
    "Blue Olive Oil - Bright & Fruity - 500ml",
  ];
  const oils = [];
  for (const nm of oilNames) {
    const p = await prisma.product.findFirst({
      where: { name: nm, isActive: true },
      select: { name: true, brand: true, imageUrl: true, variants: { orderBy: { position: "asc" }, select: { name: true, sku: true, unitsPerCase: true } } },
    });
    if (p) oils.push(p);
  }
  writeFileSync(join(out, "cat-oliveoil.json"), JSON.stringify(oils, null, 1));

  const moro = await prisma.product.findUnique({
    where: { id: "prod_morocolives-harissa-2-11-lbs" },
    select: { name: true, imageUrl: true, variants: { orderBy: { position: "asc" }, select: { name: true, sku: true } } },
  });
  writeFileSync(join(out, "cat-morocolives.json"), JSON.stringify(moro, null, 1));
  console.log(`oils ${oils.length}, morocolives variants ${moro?.variants.length}`);
  await prisma.$disconnect();
};
run().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
