// Hide (isActive=false) the Kahk products. Reversible; backs up prior state.
// Run: npx tsx scripts/hide-kahk.mjs <backup.json>
import "dotenv/config";
import { writeFileSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
const backupPath = process.argv[2] || "kahk-backup.json";
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const run = async () => {
  const kahk = await prisma.product.findMany({
    where: { isActive: true, name: { contains: "kahk", mode: "insensitive" } },
    select: { id: true, name: true, isActive: true },
  });
  writeFileSync(backupPath, JSON.stringify(kahk, null, 1));
  for (const p of kahk) {
    await prisma.product.update({ where: { id: p.id }, data: { isActive: false } });
    console.log("  hidden:", p.name);
  }
  console.log(`Hid ${kahk.length} Kahk products. Backup -> ${backupPath}`);
  await prisma.$disconnect();
};
run().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
