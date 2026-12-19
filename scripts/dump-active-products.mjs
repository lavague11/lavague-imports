import "dotenv/config";
import { writeFileSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const rows = await prisma.product.findMany({
  where: { isActive: true, source: { in: ["noura", "wix"] } },
  select: { id: true, name: true, brand: true, source: true, casePack: true,
    variants: { orderBy: { position: "asc" }, select: { id: true, name: true, unitsPerCase: true, position: true } } },
  orderBy: { name: "asc" },
});
writeFileSync(process.argv[2], JSON.stringify(rows, null, 1));
console.log("wrote", rows.length, "products");
await prisma.$disconnect();
