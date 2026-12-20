// Reuse an existing product's photo for an image-less product that is the same
// item. Copies the donor's imageUrl (same /media/<id>) onto the target.
// Run: npx tsx scripts/apply-borrow-photos.mjs <borrow.json> <backup.json>
import "dotenv/config";
import { readFileSync, writeFileSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
const [borrowPath, backupPath] = process.argv.slice(2);
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const borrows = JSON.parse(readFileSync(borrowPath, "utf8"));
const run = async () => {
  const backup = []; let done = 0;
  for (const b of borrows) {
    const donor = await prisma.product.findUnique({ where: { id: b.donorId }, select: { imageUrl: true } });
    const target = await prisma.product.findUnique({ where: { id: b.id }, select: { imageUrl: true, images: true } });
    if (!donor?.imageUrl || !target) continue;
    backup.push({ id: b.id, imageUrl: target.imageUrl, images: target.images });
    await prisma.product.update({ where: { id: b.id }, data: { imageUrl: donor.imageUrl, images: [donor.imageUrl] } });
    done++;
  }
  writeFileSync(backupPath, JSON.stringify(backup, null, 1));
  console.log(`Applied ${done} borrowed photos. Backup -> ${backupPath}`);
  await prisma.$disconnect();
};
run().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
