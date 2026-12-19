// Hide every currently-active product whose source is NOT noura or wix, so the
// storefront shows only Noura + Wix. Reversible (sets isActive=false). Backs up
// the affected product ids first. Run: node scripts/keep-only-noura-wix.mjs <backup.json>
import "dotenv/config";
import { writeFileSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const backupPath = process.argv[2];
const KEEP = ["noura", "wix"];

const run = async () => {
  const toHide = await prisma.product.findMany({
    where: { isActive: true, NOT: { source: { in: KEEP } } },
    select: { id: true, source: true },
  });
  writeFileSync(backupPath, JSON.stringify(toHide.map((p) => p.id), null, 1));
  const res = await prisma.product.updateMany({
    where: { isActive: true, NOT: { source: { in: KEEP } } },
    data: { isActive: false },
  });
  const active = await prisma.product.groupBy({ by: ["source"], where: { isActive: true }, _count: true });
  console.log(`Hid ${res.count} products (backup: ${backupPath}).`);
  console.log("Still active by source:");
  for (const a of active.sort((x, y) => y._count - x._count)) console.log(`  ${a.source}: ${a._count}`);
  await prisma.$disconnect();
};
run().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
