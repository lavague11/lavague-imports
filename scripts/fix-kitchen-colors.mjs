import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const run = async () => {
  const prods = await prisma.product.findMany({ where: { categoryId: "cat_kitchen", isActive: true, name: { contains: "- colors" } }, select: { id: true, name: true } });
  for (const p of prods) {
    const name = p.name.replace(/mul(t)?i\s*-\s*colors/ig, "Multi-colors");
    if (name !== p.name) { await prisma.product.update({ where: { id: p.id }, data: { name } }); console.log(`  ${p.name} -> ${name}`); }
  }
  console.log("done");
  await prisma.$disconnect();
};
run().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
