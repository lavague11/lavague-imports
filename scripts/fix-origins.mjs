// One-off data fix: correct country-of-origin for products that were
// mis-guessed at import time (e.g. "Greek style" olives -> Greece, the Moroccan
// "National" vinegar -> Pakistan). All five are actually Moroccan. Zamzam water
// is genuinely Saudi and is deliberately NOT touched.
// Run: npx tsx scripts/fix-origins.mjs
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

const TO_MOROCCO = [
  "black-olives-greek-style-400g",
  "black-olives-greek-style-vacuum-oualili-20-kg-5kg-x-4",
  "vinegar-national-20cl",
  "vinegar-national-50cl",
  "sable-cinnamon-biscuit-pack-of-10",
];

const run = async () => {
  const before = await prisma.product.findMany({
    where: { slug: { in: TO_MOROCCO } },
    select: { slug: true, name: true, origin: true },
  });
  console.log("Before:");
  for (const p of before) console.log(`  ${p.origin ?? "(none)"} -> Morocco | ${p.name}`);

  const res = await prisma.product.updateMany({
    where: { slug: { in: TO_MOROCCO } },
    data: { origin: "Morocco" },
  });
  console.log(`\nUpdated ${res.count} products to origin = Morocco.`);

  const after = await prisma.product.groupBy({
    by: ["origin"],
    where: { isActive: true, imageUrl: { not: null } },
    _count: { _all: true },
    orderBy: { _count: { origin: "desc" } },
  });
  console.log("\nActive origin distribution now:");
  for (const r of after) console.log(`  ${r.origin ?? "(none)"}: ${r._count._all}`);
  await prisma.$disconnect();
};
run().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
