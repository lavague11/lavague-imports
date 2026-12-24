// Set El Ouazzania case packs (unitsPerCase) per the owner's confirmation.
// Backs up current values first. Run:
//   DATABASE_SSL_NO_VERIFY=1 npx tsx scripts/fix-ouazzania-casepacks.mjs --apply
import "dotenv/config";
import { writeFileSync, mkdirSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
const APPLY = process.argv.includes("--apply");
const CASE = { HOV1: 12, HOV2: 12, HOEV2: 6, HOV5: 6 };
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const run = async () => {
  const skus = Object.keys(CASE);
  const before = await prisma.productVariant.findMany({
    where: { sku: { in: skus } },
    select: { sku: true, name: true, unitsPerCase: true },
  });
  console.log("current:", before);
  if (!APPLY) { console.log("\nDRY RUN — pass --apply to write."); await prisma.$disconnect(); return; }
  mkdirSync("scripts/backups", { recursive: true });
  writeFileSync("scripts/backups/ouazzania-casepacks.backup.json",
    JSON.stringify({ when: new Date().toISOString(), before }, null, 1));
  for (const [sku, upc] of Object.entries(CASE)) {
    const r = await prisma.productVariant.updateMany({ where: { sku }, data: { unitsPerCase: upc } });
    console.log(`  ${sku} -> ${upc}/case (${r.count} row)`);
  }
  const after = await prisma.productVariant.findMany({
    where: { sku: { in: skus } }, select: { sku: true, name: true, unitsPerCase: true } });
  console.log("after:", after);
  await prisma.$disconnect();
};
run().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
