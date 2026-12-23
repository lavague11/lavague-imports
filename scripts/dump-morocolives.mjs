// Morocolives (single product, 40+ variants) for the redesigned catalog.
// Run: npx tsx scripts/dump-morocolives.mjs <outfile>
import "dotenv/config";
import { writeFileSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
const out = process.argv[2] || "cat-morocolives.json";
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const run = async () => {
  const p = await prisma.product.findUnique({
    where: { id: "prod_morocolives-harissa-2-11-lbs" },
    select: { name: true, imageUrl: true,
      variants: { orderBy: { position: "asc" }, select: { name: true, sku: true, unitsPerCase: true } } },
  });
  if (!p) throw new Error("Morocolives product not found");
  writeFileSync(out, JSON.stringify({ name: p.name, imageUrl: p.imageUrl, variants: p.variants }, null, 0));
  console.log("morocolives variants:", p.variants.length);
  await prisma.$disconnect();
};
run().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
