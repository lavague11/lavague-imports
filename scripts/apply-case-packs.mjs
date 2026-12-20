// Fill ProductVariant.unitsPerCase from the Noura cross-reference (authoritative
// "Carried" rows: {sku: case}). Only fills where it is currently NULL — never
// overwrites an existing value. Backs up prior state.
// Run: npx tsx scripts/apply-case-packs.mjs <fills.json> <backup.json>
import "dotenv/config";
import { readFileSync, writeFileSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
const [fillsPath, backupPath] = process.argv.slice(2);
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const fills = JSON.parse(readFileSync(fillsPath, "utf8"));

const run = async () => {
  const backup = []; let filled = 0, had = 0, notfound = 0;
  for (const [sku, caseN] of Object.entries(fills)) {
    const v = await prisma.productVariant.findUnique({ where: { sku }, select: { id: true, unitsPerCase: true } });
    if (!v) { notfound++; continue; }
    if (v.unitsPerCase != null) { had++; continue; }   // don't overwrite
    backup.push({ sku, unitsPerCase: v.unitsPerCase });
    await prisma.productVariant.update({ where: { sku }, data: { unitsPerCase: caseN } });
    filled++;
  }
  writeFileSync(backupPath, JSON.stringify(backup, null, 1));
  console.log(`Filled ${filled} case packs. Already had a value: ${had}. SKU not found: ${notfound}.`);
  // remaining missing (shown, active+image)
  const remaining = await prisma.productVariant.count({
    where: { unitsPerCase: null, product: { isActive: true, imageUrl: { not: null } } },
  });
  console.log(`Variants still missing units/case (shown products): ${remaining}`);
  await prisma.$disconnect();
};
run().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
