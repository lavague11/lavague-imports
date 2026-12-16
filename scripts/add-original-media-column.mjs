// Adds PendingProductPhoto.originalMediaUrl so an in-place enhancement can retain
// the pre-enhancement image for recovery without showing it as a second listing.
// Run: node scripts/add-original-media-column.mjs
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const run = async () => {
  await prisma.$executeRawUnsafe(`ALTER TABLE "PendingProductPhoto" ADD COLUMN IF NOT EXISTS "originalMediaUrl" TEXT`);
  console.log("originalMediaUrl column ready.");
  await prisma.$disconnect();
};
run().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
