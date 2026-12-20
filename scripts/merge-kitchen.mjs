// Apply the grouping rule to Kitchen cookware: merge same-item products that
// differ only by model/style/size into one product with descriptive variants.
// Non-destructive: variants moved (same id + SKU); emptied products deactivated.
// Backs up kitchen products first.
// Run: npx tsx scripts/merge-kitchen.mjs <backup.json>
import "dotenv/config";
import { writeFileSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

const backupPath = process.argv[2] || "kitchen-backup.json";
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

function basekey(name) {
  let n = (name || "").toLowerCase();
  n = n.replace(/\([^)]*\)/g, " ");
  n = n.replace(/\b\d+([.,]\d+)?\s*(g|kg|ml|l|cl|lb|lbs|oz|pieces?|pcs?|cm|mm)\b/g, " ");
  n = n.replace(/[^a-z0-9 ]+/g, " ");
  return n.replace(/\s+/g, " ").trim();
}
function distinguisher(name, base) {
  let s = name;
  for (const w of base.split(" ")) {
    if (w.length < 2) continue;
    s = s.replace(new RegExp(`\\b${w}\\b`, "ig"), " ");
  }
  return s.replace(/[-–]/g, " ").replace(/\s+/g, " ").trim();
}

const run = async () => {
  const prods = await prisma.product.findMany({
    where: { categoryId: "cat_kitchen", isActive: true },
    select: { id: true, name: true, imageUrl: true, variants: { orderBy: { position: "asc" }, select: { id: true, name: true } } },
  });
  writeFileSync(backupPath, JSON.stringify(prods, null, 1));
  console.log(`Backed up ${prods.length} kitchen products -> ${backupPath}`);

  const groups = {};
  for (const p of prods) (groups[basekey(p.name)] ??= []).push(p);

  let merged = 0;
  for (const [base, members] of Object.entries(groups)) {
    if (members.length < 2) continue;
    // primary = shortest name (closest to base), prefer one with image
    members.sort((a, b) => a.name.length - b.name.length);
    const primary = members.find((m) => m.imageUrl) || members[0];
    const productName = members.reduce((s, m) => (m.name.length < s.length ? m.name : s), members[0].name);
    let pos = 0; let bestImg = primary.imageUrl;
    for (const m of members) {
      if (!bestImg && m.imageUrl) bestImg = m.imageUrl;
      const dist = distinguisher(m.name, base);
      for (const v of m.variants) {
        const sizePart = v.name && v.name.toLowerCase() !== "each" ? v.name : "";
        let label = [dist, sizePart].filter(Boolean).join(" · ") || v.name || "Standard";
        await prisma.productVariant.update({ where: { id: v.id }, data: { name: label.slice(0, 60), productId: primary.id, position: pos++ } });
      }
      if (m.id !== primary.id) await prisma.product.update({ where: { id: m.id }, data: { isActive: false } });
    }
    await prisma.product.update({ where: { id: primary.id }, data: { name: productName, imageUrl: bestImg, isActive: true } });
    const n = await prisma.productVariant.count({ where: { productId: primary.id } });
    console.log(`  ✓ ${productName}: ${n} variants (from ${members.length} products)`);
    merged++;
  }
  console.log(`Merged ${merged} kitchen groups.`);
  await prisma.$disconnect();
};
run().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
