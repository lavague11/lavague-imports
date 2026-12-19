// Phase 2: create the Collection / CollectionCategory / CollectionItem tables
// (matching the Prisma models). Idempotent. Run: node scripts/create-collection-tables.mjs
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

const STMTS = [
`CREATE TABLE IF NOT EXISTS "Collection" (
  "id" text PRIMARY KEY, "slug" text NOT NULL UNIQUE, "name" text NOT NULL,
  "brand" text, "description" text, "heroImageUrl" text,
  "showOnSite" boolean NOT NULL DEFAULT true, "showInCatalog" boolean NOT NULL DEFAULT true,
  "layout" text NOT NULL DEFAULT 'grouped', "position" integer NOT NULL DEFAULT 0,
  "isActive" boolean NOT NULL DEFAULT true,
  "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now() )`,
`CREATE TABLE IF NOT EXISTS "CollectionCategory" (
  "id" text PRIMARY KEY,
  "collectionId" text NOT NULL REFERENCES "Collection"("id") ON DELETE CASCADE,
  "name" text NOT NULL, "heroImageUrl" text, "position" integer NOT NULL DEFAULT 0 )`,
`CREATE INDEX IF NOT EXISTS "CollectionCategory_collectionId_idx" ON "CollectionCategory"("collectionId")`,
`CREATE TABLE IF NOT EXISTS "CollectionItem" (
  "id" text PRIMARY KEY,
  "collectionId" text NOT NULL REFERENCES "Collection"("id") ON DELETE CASCADE,
  "categoryId" text REFERENCES "CollectionCategory"("id") ON DELETE SET NULL,
  "productId" text NOT NULL REFERENCES "Product"("id") ON DELETE CASCADE,
  "variantId" text REFERENCES "ProductVariant"("id") ON DELETE CASCADE,
  "label" text, "position" integer NOT NULL DEFAULT 0 )`,
`CREATE INDEX IF NOT EXISTS "CollectionItem_collectionId_idx" ON "CollectionItem"("collectionId")`,
`CREATE INDEX IF NOT EXISTS "CollectionItem_categoryId_idx" ON "CollectionItem"("categoryId")`,
`CREATE INDEX IF NOT EXISTS "CollectionItem_productId_idx" ON "CollectionItem"("productId")`,
];
const run = async () => {
  for (const s of STMTS) { await prisma.$executeRawUnsafe(s); }
  console.log("Collection tables ready.");
  await prisma.$disconnect();
};
run().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
