// After the kitchen merge, strip the leftover size token (e.g. "25 Cm") from the
// names of merged (multi-variant) kitchen products, since size is now a variant.
// Run: npx tsx scripts/clean-kitchen-names.mjs
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

const run = async () => {
  const prods = await prisma.product.findMany({
    where: { categoryId: "cat_kitchen", isActive: true },
    select: { id: true, name: true, _count: { select: { variants: true } } },
  });
  let n = 0;
  for (const p of prods) {
    if (p._count.variants < 2) continue;
    let name = p.name
      .replace(/\b\d+([.,]\d+)?\s*cm\b/gi, " ")
      .replace(/\b\d+([.,]\d+)?\s*(l|cl|ml)\b/gi, " ")
      .replace(/\s*-\s*/g, " - ")
      .replace(/^\s*-\s*|\s*-\s*$/g, "")
      .replace(/\s{2,}/g, " ")
      .replace(/\s+-\s+/g, " - ")
      .trim();
    if (name && name !== p.name) {
      await prisma.product.update({ where: { id: p.id }, data: { name } });
      console.log(`  ${p.name}  ->  ${name}`);
      n++;
    }
  }
  console.log(`Cleaned ${n} kitchen product names.`);
  await prisma.$disconnect();
};
run().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
