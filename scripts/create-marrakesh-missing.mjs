// Create the 3 Marrakesh spice products that had a photo but no product
// (Celery Seed, Chopped Onion, Garlic Salt), mirroring the existing line, and
// attach the user's photo to each. Run: node scripts/create-marrakesh-missing.mjs <imgDir>
import "dotenv/config";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

const imgDir = process.argv[2];
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

const ITEMS = [
  { slug: "marrakesh-celery-seed-12-8oz",   name: "Marrakesh Celery Seed",   size: "8 oz",  sku: "MK-CELERY-8OZ",     file: "Marrakech-Celery-Seed-8oz.webp" },
  { slug: "marrakesh-chopped-onion-12-8oz", name: "Marrakesh Chopped Onion", size: "8 oz",  sku: "MK-CHOPPEDONION-8OZ", file: "Marrakech-Chopped-Onion-8oz.webp" },
  { slug: "marrakesh-garlic-salt-12-16oz",  name: "Marrakesh Garlic Salt",   size: "16 oz", sku: "MK-GARLICSALT-16OZ", file: "Marrakech-Garlic-Salt-16oz.webp" },
];

function ctype(f){ const l=f.toLowerCase(); return l.endsWith(".png")?"image/png":l.endsWith(".jpg")||l.endsWith(".jpeg")?"image/jpeg":"image/webp"; }
function descFor(n){ const up=n.replace(/^Marrakesh /,"").toUpperCase(); return `Marrakesh ${up} is an aromatic spice. Available by the case of 12 for wholesale orders. Perfect for seasoning your favourite recipes.`; }

const run = async () => {
  const out = [];
  for (const it of ITEMS) {
    const bytes = readFileSync(join(imgDir, it.file));
    const asset = await prisma.mediaAsset.create({ data: { contentType: ctype(it.file), data: Uint8Array.from(bytes) }, select: { id: true } });
    const url = `/media/${asset.id}`;
    const prod = await prisma.product.upsert({
      where: { slug: it.slug },
      update: { imageUrl: url, images: [url] },
      create: {
        slug: it.slug, name: it.name, brand: "Marrakesh", origin: "Morocco", description: descFor(it.name),
        categoryId: "cat_spices-herbs", source: "wix", isCustom: true, isActive: true, retailEnabled: true,
        casePack: 12, imageUrl: url, images: [url],
        variants: { create: [{ sku: it.sku, name: "Each", unitsPerCase: 12, retailPriceCents: null, position: 0 }] },
      },
      select: { id: true, name: true },
    });
    out.push(`${prod.name}  (${it.size})  -> ${url}`);
  }
  console.log("Created/updated:"); out.forEach((o)=>console.log("  + "+o));
  await prisma.$disconnect();
};
run().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
