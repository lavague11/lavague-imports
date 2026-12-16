// A product that already has an APPROVED image (product.imageUrl set) shouldn't
// also carry a leftover pending photo — that's the stray "second listing".
// This hard-deletes any pending photo whose product already has an image.
// Run: node scripts/clear-approved-strays.mjs
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

const run = async () => {
  const pending = await prisma.pendingProductPhoto.findMany({
    where: { status: "pending", product: { imageUrl: { not: null } } },
    select: { id: true, mediaUrl: true, product: { select: { name: true, imageUrl: true } } },
  });
  let removed = 0;
  for (const p of pending) {
    // Don't delete the very photo that was approved (same asset as imageUrl).
    if (p.product.imageUrl === p.mediaUrl) continue;
    await prisma.pendingProductPhoto.delete({ where: { id: p.id } });
    if (p.mediaUrl.startsWith("/media/")) await prisma.mediaAsset.delete({ where: { id: p.mediaUrl.slice("/media/".length) } }).catch(() => {});
    console.log(`  removed stray pending for ${p.product.name}`);
    removed += 1;
  }
  const total = await prisma.pendingProductPhoto.count({ where: { status: "pending" } });
  console.log(`Removed ${removed} stray pending photos. Pending now: ${total}`);
  await prisma.$disconnect();
};
run().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
