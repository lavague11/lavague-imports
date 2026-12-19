// Create Noura catalogue products that we don't carry yet, so every Noura item
// is shown. Each: one product (source=noura-catalogue, active, price on request,
// origin left null to avoid wrong-country guesses), one variant (pack parsed
// from size), Noura supplier photo attached when available.
// Idempotent-ish: skips a name whose slug already exists (never overwrites).
// Run: npx tsx scripts/create-noura-products.mjs <items.json> <imgDir> <out.json>
import "dotenv/config";
import { readFileSync, writeFileSync, existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

const [itemsPath, imgDir, outPath] = process.argv.slice(2);
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const items = JSON.parse(readFileSync(itemsPath, "utf8"));

const SOURCE = "noura-catalogue";
const CAT = {
  "Pastry & Dough": "cat_flour-baking",
  "Soft Drinks": "cat_beverages",
  "Tea and Coffee": "cat_beverages",
  "Cookies & Sweets": "cat_sweets-snacks",
  "Charcoal": "cat_pantry",
  "Kitchen items": "cat_kitchen",
  "Soap & Cleaning": "cat_body-home",
  "Olive Oil": "cat_oils-ghee",
  "Olives": "cat_olives-pickles",
  "Spices and Herbs": "cat_spices-herbs",
  "Sardines": "cat_seafood",
  "Tuna": "cat_seafood",
  "Couscous": "cat_pasta-couscous",
  "Pasta and Noodles": "cat_pasta-couscous",
  "Flours, Semolina and Grains": "cat_rice-grains",
  "Sauces and Condiments": "cat_canned-jarred",
  "Soups and Stock": "cat_pantry",
  "Baking Ingredients": "cat_flour-baking",
  "Dessert Mixes": "cat_flour-baking",
  "Honey, Jam and Dried Fruit": "cat_honey-jams",
  "Preserved Vegetables and Lemons": "cat_canned-jarred",
  "Other Products": "cat_pantry",
};
const slugify = (s) => (s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
  .replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 70) || "item");
const skuFrom = (slug) => ("LV-NC-" + slug).toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 60);
const ctype = (f) => { const l = f.toLowerCase(); return l.endsWith(".png") ? "image/png" : (l.endsWith(".jpg") || l.endsWith(".jpeg")) ? "image/jpeg" : "image/webp"; };

function parseSize(raw) {
  if (!raw) return { name: "Each", unitsPerCase: null };
  const s = String(raw).replace(/�/g, "x").replace(/×/g, "x");
  const m = s.split(/\s+x\s+/i);
  const name = (m[0] || s).trim() || "Each";
  let unitsPerCase = null;
  if (m[1]) { const n = m[1].match(/\d+/); if (n) unitsPerCase = parseInt(n[0], 10); }
  return { name: name.slice(0, 60), unitsPerCase };
}

const run = async () => {
  const existingSlugs = new Set((await prisma.product.findMany({ select: { slug: true } })).map((r) => r.slug));
  const existingSkus = new Set((await prisma.productVariant.findMany({ select: { sku: true } })).map((r) => r.sku));
  const created = [], skipped = [];
  for (const it of items) {
    let slug = slugify(it.slug || it.name);
    if (existingSlugs.has(slug)) { slug = slug + "-noura"; }
    if (existingSlugs.has(slug)) { skipped.push(`${it.name}: slug exists (${slug})`); continue; }
    const catId = CAT[it.category] || "cat_pantry";
    const { name: vName, unitsPerCase } = parseSize(it.size);
    let sku = skuFrom(slug); let i = 2; while (existingSkus.has(sku)) { sku = skuFrom(slug) + "-" + i++; }
    existingSkus.add(sku); existingSlugs.add(slug);

    // optional photo
    let imageUrl = null;
    if (it.imgfile && existsSync(join(imgDir, it.imgfile)) && statSync(join(imgDir, it.imgfile)).size > 0) {
      const bytes = readFileSync(join(imgDir, it.imgfile));
      const asset = await prisma.mediaAsset.create({ data: { contentType: ctype(it.imgfile), data: Uint8Array.from(bytes) }, select: { id: true } });
      imageUrl = `/media/${asset.id}`;
    }
    // Variants: either a grouped `variants` array, or the single parsed size.
    const variantDefs = Array.isArray(it.variants) && it.variants.length
      ? it.variants.map((v) => parseSize(v.size))
      : [{ name: vName, unitsPerCase }];
    const primaryCase = variantDefs[0].unitsPerCase ?? unitsPerCase;

    const desc = `${it.name}${it.brand ? ` — ${it.brand}` : ""}. Imported from the Noura range. Wholesale — price on request.`;
    const product = await prisma.product.create({
      data: {
        slug, name: it.name, brand: it.brand || null, origin: null, description: desc,
        source: SOURCE, isCustom: true, isActive: true, categoryId: catId,
        casePack: primaryCase, imageUrl, images: imageUrl ? [imageUrl] : [], collections: [],
      },
      select: { id: true },
    });
    let pos = 0;
    for (const vd of variantDefs) {
      let vsku = pos === 0 ? sku : skuFrom(slug) + "-" + (pos + 1);
      while (existingSkus.has(vsku)) vsku = vsku + "-X";
      existingSkus.add(vsku);
      await prisma.productVariant.create({
        data: { sku: vsku, name: vd.name || "Each", productId: product.id, unitsPerCase: vd.unitsPerCase ?? null, retailPriceCents: null, position: pos },
      });
      pos += 1;
    }
    created.push({ slug, name: it.name, category: catId, hasImage: !!imageUrl, sku, variants: variantDefs.length });
  }
  writeFileSync(outPath, JSON.stringify(created, null, 1));
  console.log(`Created ${created.length} products (${created.filter((c) => c.hasImage).length} with photo, shown now).`);
  console.log(`Without photo (created, need a photo to show): ${created.filter((c) => !c.hasImage).length}`);
  if (skipped.length) { console.log("Skipped:"); skipped.forEach((s) => console.log("  ! " + s)); }
  await prisma.$disconnect();
};
run().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
