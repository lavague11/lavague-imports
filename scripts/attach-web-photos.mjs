// Attach web-sourced product photos. Input: a JSON map { productId: absoluteImagePath }.
// Creates a MediaAsset from each file and sets product.imageUrl/images. Backs up prior state.
// Run: npx tsx scripts/attach-web-photos.mjs <map.json> <backup.json>
import "dotenv/config";
import { readFileSync, writeFileSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
const [mapPath, backupPath] = process.argv.slice(2);
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const map = JSON.parse(readFileSync(mapPath, "utf8"));
const ctype = (f) => { const l = f.toLowerCase(); return l.endsWith(".png") ? "image/png" : (l.endsWith(".jpg") || l.endsWith(".jpeg")) ? "image/jpeg" : "image/webp"; };
const run = async () => {
  const backup = []; let done = 0; const skip = [];
  for (const [pid, path] of Object.entries(map)) {
    const p = await prisma.product.findUnique({ where: { id: pid }, select: { id: true, name: true, imageUrl: true, images: true } });
    if (!p) { skip.push(`${pid}: not found`); continue; }
    let bytes; try { bytes = readFileSync(path); } catch { skip.push(`${pid}: file missing ${path}`); continue; }
    backup.push({ id: p.id, imageUrl: p.imageUrl, images: p.images });
    const asset = await prisma.mediaAsset.create({ data: { contentType: ctype(path), data: Uint8Array.from(bytes) }, select: { id: true } });
    const url = `/media/${asset.id}`;
    await prisma.product.update({ where: { id: p.id }, data: { imageUrl: url, images: [url] } });
    done++;
  }
  writeFileSync(backupPath, JSON.stringify(backup, null, 1));
  console.log(`Attached ${done} web photos. Backup -> ${backupPath}`);
  if (skip.length) { console.log("Skipped:"); skip.forEach((s) => console.log("  ! " + s)); }
  await prisma.$disconnect();
};
run().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
