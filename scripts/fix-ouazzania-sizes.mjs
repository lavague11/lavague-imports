// Correct El Ouazzania olive-oil sizes in the store, per owner confirmation:
//   Virgin Olive Oil      -> 1 L (HOV1), 2 L (HOV2), 5 L (HOV5)
//   Extra Virgin Olive Oil -> 2 L (HOEV2)  [the green bottle]
// The DB had wrong size labels (SKU encoded the real size) and three phantom
// sizes that do not exist. Backs up ALL El Ouazzania variants first, then:
//   - fixes size labels (ProductVariant.name)
//   - deletes the 3 phantom variants (no order history references them)
// unitsPerCase is left untouched (flagged separately for owner review).
// Run: npx tsx scripts/fix-ouazzania-sizes.mjs scripts/backups/ouazzania-sizes.backup.json
import "dotenv/config";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

const backupPath = process.argv[2] || "scripts/backups/ouazzania-sizes.backup.json";
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

const SIZE_FIX = { HOV1: "1 L", HOV2: "2 L", HOEV2: "2 L", HOV5: "5 L" };
const DELETE_SKUS = ["HOV1/2", "HOEV750", "HOEV1/2"];
const ALL = [...Object.keys(SIZE_FIX), ...DELETE_SKUS];

const run = async () => {
  // backup full state of every El Ouazzania variant we touch
  const before = await prisma.productVariant.findMany({
    where: { sku: { in: ALL } },
    select: { id: true, sku: true, name: true, unitsPerCase: true, inStock: true, position: true, productId: true },
  });
  mkdirSync(dirname(backupPath), { recursive: true });
  writeFileSync(backupPath, JSON.stringify(before, null, 1));
  console.log(`Backed up ${before.length} variants -> ${backupPath}`);

  let renamed = 0, deleted = 0, missing = [];
  for (const [sku, size] of Object.entries(SIZE_FIX)) {
    const v = before.find((b) => b.sku === sku);
    if (!v) { missing.push(sku); continue; }
    if (v.name !== size) {
      await prisma.productVariant.update({ where: { sku }, data: { name: size } });
      console.log(`  size: ${sku}  "${v.name}" -> "${size}"`);
      renamed++;
    }
  }
  for (const sku of DELETE_SKUS) {
    const v = before.find((b) => b.sku === sku);
    if (!v) { missing.push(sku); continue; }
    await prisma.productVariant.delete({ where: { sku } });
    console.log(`  deleted phantom: ${sku} ("${v.name}")`);
    deleted++;
  }
  console.log(`\nDone. Renamed ${renamed}, deleted ${deleted}.` + (missing.length ? ` Not found: ${missing.join(", ")}` : ""));

  // show the resulting virgin + extra-virgin lineup
  const after = await prisma.productVariant.findMany({
    where: { sku: { in: Object.keys(SIZE_FIX) } },
    select: { sku: true, name: true, unitsPerCase: true },
    orderBy: { sku: "asc" },
  });
  console.log("\nResulting lineup:");
  for (const v of after) console.log(`  ${v.sku}: ${v.name}  (unitsPerCase=${v.unitsPerCase ?? "null"})`);
  await prisma.$disconnect();
};
run().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
