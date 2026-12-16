// One-off cleanup: the old auto-save Enhance button created a new enhanced
// pending photo on every click, so some products accumulated many duplicates.
// This rejects the redundant enhanced copies (and deletes their orphaned
// MediaAssets), leaving:
//   - originals untouched;
//   - products whose original is already clean hi-res: NO enhanced copy;
//   - genuinely low-res products: original + exactly ONE (earliest) enhanced.
// Run: node scripts/dedupe-pending-enhanced.mjs
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

// Originals already clean hi-res -> drop every enhanced copy.
const REJECT_ALL_ENHANCED = new Set([
  "custom_amor-ben-amor-harissa",
  "prod_tagine-spice-blend-tayeb-70-g",
  "cmxqm5xgr000k9wvuwc4ufcey", // ASTA Black
]);
// Low-res originals -> keep the earliest enhanced, reject the rest.
const KEEP_ONE_ENHANCED = new Set([
  "cmxqm5x8z00029wvus7lsqk9o", // Niziere Emotion
  "cmxqm5xap00069wvurnrkbagp", // Bonal
  "cmxqm5xce000a9wvunllh8rn0", // Oscar
  "cmxqm5xfw000i9wvu0094rqri", // ASTA Epice
  "cmxqm5xla000u9wvu55x3sj0z", // Chakour
  "cmxqm5xn0000y9wvuxl4tv70k", // Sergio
]);

async function rejectPhoto(p) {
  await prisma.pendingProductPhoto.update({ where: { id: p.id }, data: { status: "rejected", reviewedAt: new Date() } });
  if (p.mediaUrl.startsWith("/media/")) {
    await prisma.mediaAsset.delete({ where: { id: p.mediaUrl.slice("/media/".length) } }).catch(() => {});
  }
}

const run = async () => {
  const productIds = [...REJECT_ALL_ENHANCED, ...KEEP_ONE_ENHANCED];
  let rejected = 0;
  const summary = [];
  for (const pid of productIds) {
    const enh = await prisma.pendingProductPhoto.findMany({
      where: { productId: pid, status: "pending", note: { startsWith: "AI-enhanced" } },
      orderBy: { createdAt: "asc" },
      select: { id: true, mediaUrl: true },
    });
    let toReject = [];
    if (REJECT_ALL_ENHANCED.has(pid)) toReject = enh;
    else toReject = enh.slice(1); // keep earliest
    for (const p of toReject) { await rejectPhoto(p); rejected += 1; }
    if (enh.length) summary.push(`${pid}: had ${enh.length} enhanced, rejected ${toReject.length}, kept ${enh.length - toReject.length}`);
  }
  console.log(`Rejected ${rejected} duplicate enhanced photos.`);
  summary.forEach((s) => console.log("  " + s));

  const total = await prisma.pendingProductPhoto.count({ where: { status: "pending" } });
  const perProduct = await prisma.$queryRawUnsafe(
    `SELECT count(*) AS n FROM (SELECT "productId" FROM "PendingProductPhoto" WHERE status='pending' GROUP BY "productId" HAVING count(*) > 2) t`,
  );
  console.log(`\nPending total now: ${total}. Products with >2 pending photos: ${perProduct[0]?.n ?? 0}`);
  await prisma.$disconnect();
};
run().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
