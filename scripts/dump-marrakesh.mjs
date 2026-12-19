import "dotenv/config";
import { writeFileSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const rows = await prisma.product.findMany({
  where: { source: "wix", OR: [{ name: { contains: "marrak", mode: "insensitive" } }, { slug: { startsWith: "marrak" } }] },
  select: { id: true, name: true, slug: true, imageUrl: true },
  orderBy: { name: "asc" },
});
writeFileSync(process.argv[2], JSON.stringify(rows, null, 1));
console.log("wrote", rows.length);
await prisma.$disconnect();
