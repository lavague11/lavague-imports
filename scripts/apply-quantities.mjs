// Apply pack quantities (unit size + units per case) parsed from Noura's
// catalogue to matched products. Sets variant.name + variant.unitsPerCase and
// product.casePack. Backs up prior values first. Reversible.
// Run: node scripts/apply-quantities.mjs <updates.json> <backup.json>
import "dotenv/config";
import { readFileSync, writeFileSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

const [updPath, backupPath] = process.argv.slice(2);
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const updates = JSON.parse(readFileSync(updPath, "utf8"));

const run = async () => {
  const backup = [];
  let done = 0;
  for (const u of updates) {
    const v = await prisma.productVariant.findUnique({ where: { id: u.variantId }, select: { id: true, name: true, unitsPerCase: true, productId: true } });
    if (!v) continue;
    const prod = await prisma.product.findUnique({ where: { id: u.productId }, select: { casePack: true } });
    backup.push({ variantId: v.id, name: v.name, unitsPerCase: v.unitsPerCase, productId: u.productId, casePack: prod?.casePack ?? null });
    await prisma.productVariant.update({ where: { id: v.id }, data: { name: u.unit, unitsPerCase: u.case ?? null } });
    await prisma.product.update({ where: { id: u.productId }, data: { casePack: u.case ?? null } });
    done += 1;
  }
  writeFileSync(backupPath, JSON.stringify(backup, null, 1));
  console.log(`Applied ${done} quantity updates. Backup -> ${backupPath}`);
  await prisma.$disconnect();
};
run().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
