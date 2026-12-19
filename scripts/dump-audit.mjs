import "dotenv/config";
import { writeFileSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const dir = process.argv[2];

const mk = await prisma.product.findMany({
  where: { isActive: true, source: "wix", name: { startsWith: "Marrakesh ", mode: "insensitive" } },
  select: { id: true, name: true, slug: true, imageUrl: true, variants: { orderBy: { position: "asc" }, take: 1, select: { name: true, unitsPerCase: true } } },
  orderBy: { name: "asc" },
});
const tayeb = await prisma.product.findMany({
  where: { isActive: true, OR: [{ brand: { contains: "tayeb", mode: "insensitive" } }, { name: { contains: "tayeb", mode: "insensitive" } }] },
  select: { id: true, name: true, source: true, categoryId: true, variants: { orderBy: { position: "asc" }, take: 1, select: { name: true } } },
  orderBy: { name: "asc" },
});
const moro = await prisma.product.findFirst({
  where: { name: { contains: "morocolive", mode: "insensitive" } },
  select: { id: true, name: true, variants: { orderBy: { position: "asc" }, select: { id: true, name: true, sku: true } } },
});
writeFileSync(dir + "/audit-marrakesh.json", JSON.stringify(mk, null, 1));
writeFileSync(dir + "/audit-tayeb.json", JSON.stringify(tayeb, null, 1));
writeFileSync(dir + "/audit-morocolives.json", JSON.stringify(moro, null, 1));
console.log(`marrakesh ${mk.length}, tayeb ${tayeb.length}, morocolives variants ${moro?.variants.length}`);
await prisma.$disconnect();
