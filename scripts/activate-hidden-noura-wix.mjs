// Activate hidden Noura/Wix products that are NOT exact-name duplicates of an
// already-active product. Backs up the affected ids first (reversible).
// Run: DATABASE_SSL_NO_VERIFY=1 npx tsx scripts/activate-hidden-noura-wix.mjs [--apply]
import "dotenv/config";
import { writeFileSync, mkdirSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
const APPLY = process.argv.includes("--apply");
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const norm = (s) => (s || "").toLowerCase().replace(/\s+/g, " ").trim();
const run = async () => {
  const active = await prisma.product.findMany({ where: { isActive: true }, select: { name: true } });
  const activeNames = new Set(active.map((p) => norm(p.name)));
  const hidden = await prisma.product.findMany({
    where: { isActive: false, source: { in: ["noura", "noura-catalogue", "wix"] } },
    select: { id: true, name: true, source: true, imageUrl: true },
  });
  const toActivate = hidden.filter((p) => !activeNames.has(norm(p.name)));
  const held = hidden.filter((p) => activeNames.has(norm(p.name)));
  console.log(`hidden total: ${hidden.length}  activate: ${toActivate.length}  held(dup name): ${held.length}`);
  const by = (arr) => arr.reduce((a, p) => ((a[p.source] = (a[p.source] || 0) + 1), a), {});
  console.log("  activate by source:", by(toActivate));
  console.log("  held by source:", by(held));
  if (!APPLY) { console.log("\nDRY RUN — pass --apply to write."); await prisma.$disconnect(); return; }
  mkdirSync("scripts/backups", { recursive: true });
  writeFileSync("scripts/backups/activate-hidden-noura-wix.backup.json",
    JSON.stringify({ when: new Date().toISOString(), activatedIds: toActivate.map((p) => p.id),
      heldDupNames: held.map((p) => ({ id: p.id, name: p.name, source: p.source })) }, null, 1));
  const r = await prisma.product.updateMany({ where: { id: { in: toActivate.map((p) => p.id) } }, data: { isActive: true } });
  console.log("activated:", r.count, "-> backup at scripts/backups/activate-hidden-noura-wix.backup.json");
  await prisma.$disconnect();
};
run().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
