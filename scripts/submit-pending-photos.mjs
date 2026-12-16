// Submit sourced product photos to the Photo Review queue (#8).
// Reads a JSON manifest: [{ file, productId, sourceUrl, width, height,
// confidence, note }]. Stores each image as a MediaAsset (bytes in DB) and
// creates a PendingProductPhoto (status "pending"). Nothing touches a product's
// live image — approval happens on /admin/photo-review.
//
// Idempotent: skips if a pending/approved photo already exists for the same
// (productId, sourceUrl).
// Run: node scripts/submit-pending-photos.mjs <manifest.json>
import "dotenv/config";
import { readFileSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

const manifestPath = process.argv[2];
if (!manifestPath) { console.error("usage: node submit-pending-photos.mjs <manifest.json>"); process.exit(1); }
if (!process.env.DATABASE_URL) { console.error("DATABASE_URL not set"); process.exit(1); }

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const items = JSON.parse(readFileSync(manifestPath, "utf8"));

function ctypeFor(file) {
  const f = file.toLowerCase();
  if (f.endsWith(".png")) return "image/png";
  if (f.endsWith(".webp")) return "image/webp";
  return "image/jpeg";
}

const run = async () => {
  const done = [], skipped = [];
  for (const it of items) {
    const prod = await prisma.product.findUnique({ where: { id: it.productId }, select: { id: true, name: true } });
    if (!prod) { skipped.push(`NO PRODUCT ${it.productId} (${it.file})`); continue; }
    const existing = await prisma.pendingProductPhoto.findFirst({
      where: { productId: it.productId, sourceUrl: it.sourceUrl, status: { in: ["pending", "approved"] } },
      select: { id: true },
    });
    if (existing) { skipped.push(`DUP ${prod.name} (${it.sourceUrl})`); continue; }

    const bytes = readFileSync(it.file);
    const asset = await prisma.mediaAsset.create({
      data: { contentType: ctypeFor(it.file), data: Uint8Array.from(bytes) },
      select: { id: true },
    });
    await prisma.pendingProductPhoto.create({
      data: {
        productId: it.productId,
        mediaUrl: `/media/${asset.id}`,
        sourceUrl: it.sourceUrl,
        width: it.width ?? null,
        height: it.height ?? null,
        confidence: it.confidence || "medium",
        note: it.note ?? null,
        status: "pending",
      },
    });
    done.push(`${prod.name}  [${it.confidence}]  ${it.width}x${it.height}  -> /media/${asset.id}`);
  }
  console.log(`\nSUBMITTED ${done.length} pending photos:`);
  done.forEach((d) => console.log("  + " + d));
  if (skipped.length) { console.log(`\nSKIPPED ${skipped.length}:`); skipped.forEach((s) => console.log("  ! " + s)); }
  const total = await prisma.pendingProductPhoto.count({ where: { status: "pending" } });
  console.log(`\nPhoto Review now holds ${total} pending photos.`);
  await prisma.$disconnect();
};
run().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
