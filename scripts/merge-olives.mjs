// Pilot of the grouping rule on Olives: fold the Oualili green-olive preparations
// (pitted / sliced / hot / stuffed / cracked-with-lemon) into ONE product with
// "<prep> · <size>" variants, and the two Greek-style black-olive listings into
// one. Non-destructive: variants are MOVED (same id + SKU, so order/quote history
// keeps resolving); emptied source products are DEACTIVATED, not deleted.
// Backs up every olives-pickles product+variant first.
// Run: npx tsx scripts/merge-olives.mjs <backup.json>
import "dotenv/config";
import { writeFileSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

const backupPath = process.argv[2] || "olives-backup.json";
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

// group -> { primary, name, members: {productId: prepLabel|null} }
const GROUPS = [
  {
    primary: "prod_pitted-green-olives-oualili-7kg",
    name: "Oualili Green Olives",
    members: {
      "prod_pitted-green-olives-oualili-7kg": "Pitted",
      "prod_slices-green-olives-oualili-340g": "Sliced",
      "prod_hot-green-olives-oualili-8kg": "Hot",
      "prod_stuffed-green-olives-with-vegetables-oualili-8kg": "Stuffed w/ Vegetables",
      "prod_broken-green-olives-and-lemon-oualili-8kg": "Cracked w/ Lemon",
      "prod_broken-green-olives-with-lemon-oualili-1-9-kg": "Cracked w/ Lemon",
    },
  },
  {
    primary: "prod_black-olives-greek-style-400g",
    name: "Oualili Black Olives (Greek Style)",
    members: {
      "prod_black-olives-greek-style-400g": null,
      "prod_black-olives-greek-style-vacuum-oualili-20-kg-5kg-x-4": null,
    },
  },
];
// Light cleanup renames for already-grouped single-family products.
const RENAME = {
  "prod_red-olives-oualili-400g": "Oualili Red Olives",
  "prod_mixed-olives-oualili-8kg": "Oualili Mixed Olives",
  "prod_olives-salad-oualili-400g": "Oualili Olive Salad",
  "prod_olives-msslala-oualili-8kg": "Oualili Msslala Olives",
};

const run = async () => {
  // Backup
  const all = await prisma.product.findMany({
    where: { categoryId: "cat_olives-pickles" },
    select: { id: true, name: true, isActive: true, imageUrl: true, categoryId: true,
      variants: { select: { id: true, name: true, sku: true, productId: true, position: true } } },
  });
  writeFileSync(backupPath, JSON.stringify(all, null, 1));
  console.log(`Backed up ${all.length} olive products -> ${backupPath}`);

  for (const g of GROUPS) {
    const primary = await prisma.product.findUnique({ where: { id: g.primary }, select: { id: true, imageUrl: true } });
    if (!primary) { console.log(`! primary missing: ${g.primary}`); continue; }
    let pos = 0;
    let bestImg = primary.imageUrl;
    for (const [pid, prep] of Object.entries(g.members)) {
      const p = await prisma.product.findUnique({ where: { id: pid }, select: { id: true, imageUrl: true, variants: { orderBy: { position: "asc" }, select: { id: true, name: true } } } });
      if (!p) { console.log(`  ! member missing: ${pid}`); continue; }
      if (!bestImg && p.imageUrl) bestImg = p.imageUrl;
      for (const v of p.variants) {
        const label = prep ? `${prep} · ${v.name}` : v.name;
        await prisma.productVariant.update({ where: { id: v.id }, data: { name: label, productId: g.primary, position: pos++ } });
      }
      if (pid !== g.primary) {
        await prisma.product.update({ where: { id: pid }, data: { isActive: false } });
      }
    }
    await prisma.product.update({ where: { id: g.primary }, data: { name: g.name, imageUrl: bestImg, isActive: true } });
    const n = await prisma.productVariant.count({ where: { productId: g.primary } });
    console.log(`  ✓ ${g.name}: ${n} variants`);
  }

  for (const [pid, name] of Object.entries(RENAME)) {
    const p = await prisma.product.findUnique({ where: { id: pid }, select: { id: true } });
    if (p) { await prisma.product.update({ where: { id: pid }, data: { name } }); console.log(`  ~ renamed -> ${name}`); }
  }
  await prisma.$disconnect();
};
run().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
