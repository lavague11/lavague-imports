// Replace the generic Marrakesh-spice product photos with the user's renamed
// originals. Reads a matches JSON [{file, pid, pname}] + the image folder,
// stores each image as a MediaAsset, sets product.imageUrl (and images[0]) to it.
// Backs up prior imageUrl/images to a file first so it's reversible.
// Run: node scripts/update-marrakesh-photos.mjs <matches.json> <imgDir> <backup.json>
import "dotenv/config";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

const [matchesPath, imgDir, backupPath] = process.argv.slice(2);
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const matches = JSON.parse(readFileSync(matchesPath, "utf8")).filter((m) => m.pid);

function ctype(f) {
  const l = f.toLowerCase();
  if (l.endsWith(".png")) return "image/png";
  if (l.endsWith(".jpg") || l.endsWith(".jpeg")) return "image/jpeg";
  return "image/webp";
}

const run = async () => {
  const backup = [];
  let done = 0, skip = [];
  for (const m of matches) {
    const prod = await prisma.product.findUnique({ where: { id: m.pid }, select: { id: true, name: true, imageUrl: true, images: true } });
    if (!prod) { skip.push(`${m.file}: product ${m.pid} not found`); continue; }
    backup.push({ id: prod.id, name: prod.name, imageUrl: prod.imageUrl, images: prod.images });
    const bytes = readFileSync(join(imgDir, m.file));
    const asset = await prisma.mediaAsset.create({ data: { contentType: ctype(m.file), data: Uint8Array.from(bytes) }, select: { id: true } });
    const url = `/media/${asset.id}`;
    await prisma.product.update({ where: { id: prod.id }, data: { imageUrl: url, images: [url] } });
    done += 1;
  }
  writeFileSync(backupPath, JSON.stringify(backup, null, 1));
  console.log(`Updated ${done} product photos. Backup -> ${backupPath}`);
  if (skip.length) { console.log("Skipped:"); skip.forEach((s) => console.log("  ! " + s)); }
  await prisma.$disconnect();
};
run().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
