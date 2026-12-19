// Dump Noura-sourced products that have no photo, for matching against Noura's
// online catalogue. Run: node scripts/dump-noura-photoless.mjs <outfile>
import "dotenv/config";
import { writeFileSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const out = process.argv[2] || "noura-photoless.json";
const rows = await prisma.product.findMany({
  where: { source: "noura", OR: [{ imageUrl: null }, { imageUrl: "" }] },
  select: { id: true, name: true, brand: true },
  orderBy: { name: "asc" },
});
writeFileSync(out, JSON.stringify(rows, null, 1));
console.log(`wrote ${rows.length} products -> ${out}`);
await prisma.$disconnect();
