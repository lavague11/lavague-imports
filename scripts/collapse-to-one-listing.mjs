// Collapse the review queue to EXACTLY ONE pending photo per product.
//  - For products that have an AI-enhanced copy + a low-res original: keep the
//    enhanced (clean) one, hard-delete the original row + its MediaAsset.
//  - For Grand Lion: keep the user-provided clean box, drop the stacked shot.
//  - Any other product with >1 pending: keep the newest high-confidence, drop
//    the rest. Originals of already-clean products stay as-is (single listing).
// Run: node scripts/collapse-to-one-listing.mjs
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

async function hardDelete(p) {
  await prisma.pendingProductPhoto.delete({ where: { id: p.id } });
  if (p.mediaUrl.startsWith("/media/")) {
    await prisma.mediaAsset.delete({ where: { id: p.mediaUrl.slice("/media/".length) } }).catch(() => {});
  }
}

const run = async () => {
  const products = await prisma.pendingProductPhoto.groupBy({ by: ["productId"], where: { status: "pending" }, _count: true });
  let removed = 0;
  const log = [];
  for (const row of products) {
    if (row._count <= 1) continue;
    const photos = await prisma.pendingProductPhoto.findMany({
      where: { productId: row.productId, status: "pending" },
      orderBy: { createdAt: "asc" },
      select: { id: true, mediaUrl: true, note: true, confidence: true, sourceUrl: true, createdAt: true },
    });
    const enhanced = photos.filter((p) => p.note?.startsWith("AI-enhanced"));
    const userProvided = photos.filter((p) => p.sourceUrl?.startsWith("user-"));
    let keep;
    if (userProvided.length) keep = userProvided[userProvided.length - 1]; // newest user upload wins
    else if (enhanced.length) keep = enhanced[enhanced.length - 1]; // the clean enhanced copy
    else keep = photos.find((p) => p.confidence === "high") ?? photos[photos.length - 1];
    const drop = photos.filter((p) => p.id !== keep.id);
    for (const d of drop) { await hardDelete(d); removed += 1; }
    log.push(`${row.productId}: had ${photos.length}, kept ${keep.id} (${keep.note?.slice(0, 24) || keep.sourceUrl?.slice(0, 24)}), removed ${drop.length}`);
  }
  console.log(`Removed ${removed} extra listings.`);
  log.forEach((l) => console.log("  " + l));
  const total = await prisma.pendingProductPhoto.count({ where: { status: "pending" } });
  const over1 = await prisma.$queryRawUnsafe(`SELECT count(*) AS n FROM (SELECT "productId" FROM "PendingProductPhoto" WHERE status='pending' GROUP BY "productId" HAVING count(*)>1) t`);
  console.log(`\nPending total: ${total}. Products with >1 listing: ${over1[0]?.n ?? 0}`);
  await prisma.$disconnect();
};
run().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
