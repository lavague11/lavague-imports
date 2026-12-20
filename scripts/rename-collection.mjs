// Rename a collection's display name (slug unchanged). Run:
//   npx tsx scripts/rename-collection.mjs <slug> "<new name>"
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const [slug, name] = process.argv.slice(2);
const run = async () => {
  const before = await prisma.collection.findUnique({ where: { slug }, select: { name: true } });
  const res = await prisma.collection.update({ where: { slug }, data: { name } });
  console.log(`"${before?.name}" -> "${res.name}" (slug ${slug})`);
  await prisma.$disconnect();
};
run().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
