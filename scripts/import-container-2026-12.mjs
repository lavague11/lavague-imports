// One-off: add the Dec-2026 incoming container (Master Product Catalog, 26 SKUs)
// to the Products table as HIDDEN DRAFTS (isActive=false, needsReview=true,
// isCustom=true) with no price (quote-only). Origin, unit size, units/case and
// net case weight are captured. Size-variants are grouped onto one product.
// Three items already exist as live stubs and are ENRICHED, not duplicated.
//
// Idempotent: products upsert by slug, variants upsert by sku, enrich by id.
// Run: node scripts/import-container-2026-12.mjs
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set.");
  process.exit(1);
}
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

const SOURCE = "container-2026-12";

function slugify(s) {
  return (
    s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 70) || "item"
  );
}
function skuFrom(slug, token) {
  return ("LV-" + slug + (token ? "-" + token : "")).toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 60);
}

// --- New products to create (hidden drafts). Each variant: {size, token, unitsPerCase, caseNote} ---
const NEW = [
  // Coffee (Algeria) — 250 g ground
  { cat: "cat_beverages", brand: "Boukhari", name: "Boukhari Café", origin: "Algeria", variants: [{ size: "250 g", token: "250G" }] },
  { cat: "cat_beverages", brand: "Nizière", name: "Nizière Émotion", origin: "Algeria", variants: [{ size: "250 g", token: "250G" }] },
  { cat: "cat_beverages", brand: "Nizière", name: "Nizière Petit Déjeuner", origin: "Algeria", variants: [{ size: "250 g", token: "250G" }] },
  { cat: "cat_beverages", brand: "Bonal", name: "Bonal Café Moulu", origin: "Algeria", variants: [{ size: "250 g", token: "250G" }] },
  { cat: "cat_beverages", brand: "Aroma", name: "Aroma Café Robusta", origin: "Algeria", variants: [{ size: "250 g", token: "250G" }] },
  { cat: "cat_beverages", brand: "Oscar", name: "Oscar Trésor Noir", origin: "Algeria", variants: [{ size: "250 g", token: "250G" }] },
  // Coffee (Morocco) — ASTA, 200 g ground, 12/case, 2.4 kg
  { cat: "cat_beverages", brand: "ASTA", name: "ASTA Arabica Raffiné – 100% Arabica", origin: "Morocco", variants: [{ size: "200 g", token: "200G", unitsPerCase: 12, caseNote: "12 × 200 g (2.4 kg)" }] },
  { cat: "cat_beverages", brand: "ASTA", name: "ASTA Prestige – 50% Arabica", origin: "Morocco", variants: [{ size: "200 g", token: "200G", unitsPerCase: 12, caseNote: "12 × 200 g (2.4 kg)" }] },
  { cat: "cat_beverages", brand: "ASTA", name: "ASTA Tonique", origin: "Morocco", variants: [{ size: "200 g", token: "200G", unitsPerCase: 12, caseNote: "12 × 200 g (2.4 kg)" }] },
  { cat: "cat_beverages", brand: "ASTA", name: "ASTA Épicé – Spiced Coffee", origin: "Morocco", variants: [{ size: "200 g", token: "200G", unitsPerCase: 12, caseNote: "12 × 200 g (2.4 kg)" }] },
  { cat: "cat_beverages", brand: "ASTA", name: "ASTA Black Strong Ristretto – Intensity 11", origin: "Morocco", tagline: "Nespresso-compatible aluminium capsules", variants: [{ size: "12 capsules", token: "12CAPS", unitsPerCase: 10, caseNote: "10 × 12 capsules (120 capsules)" }] },
  // Tea
  { cat: "cat_beverages", brand: "Taragalte", name: "Taragalte Premium Chunmee Green Tea (41022)", origin: "Morocco", variants: [{ size: "500 g", token: "500G" }] },
  { cat: "cat_beverages", brand: "Dahmiss", name: "Dahmiss Green Tea (41022)", origin: "China / Morocco", variants: [
    { size: "500 g", token: "500G", unitsPerCase: 20, caseNote: "20 × 500 g (10 kg)" },
    { size: "200 g", token: "200G", unitsPerCase: 50, caseNote: "50 × 200 g (10 kg)" },
  ] },
  { cat: "cat_beverages", brand: "Grand Lion", name: "Grand Lion Extra Chunmee Green Tea (4011)", origin: "China", variants: [
    { size: "200 g (B552)", token: "200G-B552", unitsPerCase: 50, caseNote: "50 × 200 g (10 kg)" },
    { size: "500 g (B553)", token: "500G-B553", unitsPerCase: 24, caseNote: "24 × 500 g (12 kg)" },
  ] },
  { cat: "cat_beverages", brand: "Chakour", name: "Chakour Green Tea (4011)", origin: "China / Morocco", variants: [{ size: "500 g", token: "500G", unitsPerCase: 24, caseNote: "24 × 500 g (12 kg)" }] },
  // Biscuits, wafers & cakes (Morocco, Best Biscuits Maroc)
  { cat: "cat_sweets-snacks", brand: "Be Supreme", name: "Be Supreme Dubai Style Chocolate Cake", origin: "Morocco", variants: [{ size: "pack of 5", token: "P5", unitsPerCase: 24, caseNote: "24 × 5 (120 units)" }] },
  { cat: "cat_sweets-snacks", brand: "Excelo", name: "Excelo Sergio Cream-Filled Wafers", origin: "Morocco", variants: [{ size: "single", token: "STD", unitsPerCase: 24, caseNote: "24 per case" }] },
  { cat: "cat_sweets-snacks", brand: "Pickërs", name: "Pickërs Chocolate & Hazelnut Wafer – Blue", origin: "Morocco", variants: [{ size: "pack of 6", token: "P6-BLUE", unitsPerCase: 24, caseNote: "24 × 6 (144 units)" }] },
  { cat: "cat_sweets-snacks", brand: "Pickërs", name: "Pickërs Chocolate Wafer – Brown", origin: "Morocco", variants: [{ size: "pack of 6", token: "P6-BROWN", unitsPerCase: 24, caseNote: "24 × 6 (144 units)" }] },
  // Pasta & pastry
  { cat: "cat_flour-baking", brand: "Tayeb", name: "Tayeb Malsouka – Brik Pastry Sheets", origin: "Tunisia", variants: [{ size: "case of 100 sheets", token: "C100", unitsPerCase: 100, caseNote: "100 sheets per case" }] },
  { cat: "cat_pasta-couscous", brand: "Tayeb", name: "Tayeb Longkou Vermicelli – Bean Thread Noodles", origin: "China", variants: [{ size: "200 g", token: "200G", unitsPerCase: 50, caseNote: "50 × 200 g (10 kg)" }] },
];

// --- Existing live stubs to ENRICH (not duplicate) ---
const ENRICH = [
  { id: "custom_1001-algerian-ground-coffee-espresso", origin: "Algeria", size: "250 g", caseNote: null },
  { id: "custom_cheikh-ahlou-41022-green-tea", origin: null, size: "500 g", unitsPerCase: 20, caseNote: "20 × 500 g (10 kg)" },
  { id: "custom_amor-ben-amor-harissa", origin: "Algeria", size: "135 g", unitsPerCase: 70, caseNote: "70 × 135 g (9.45 kg)" },
];

function descFor(it) {
  const parts = [];
  parts.push(`${it.name}${it.origin ? ` — ${it.origin}` : ""}.`);
  const caseNotes = it.variants.map((v) => v.caseNote).filter(Boolean);
  if (caseNotes.length) parts.push(`Case pack: ${caseNotes.join("; ")}.`);
  parts.push("Wholesale import — price on request.");
  return parts.join(" ");
}

const run = async () => {
  const existingSkus = new Set((await prisma.productVariant.findMany({ select: { sku: true } })).map((r) => r.sku));
  const created = [];
  const skipped = [];

  for (const it of NEW) {
    const slug = slugify(it.name);
    const casePackPrimary = it.variants[0].unitsPerCase ?? null;
    const product = await prisma.product.upsert({
      where: { slug },
      update: {
        name: it.name, brand: it.brand, origin: it.origin ?? null, tagline: it.tagline ?? null,
        description: descFor(it), source: SOURCE, isCustom: true, needsReview: true, isActive: false,
        categoryId: it.cat, casePack: casePackPrimary,
      },
      create: {
        slug, name: it.name, brand: it.brand, origin: it.origin ?? null, tagline: it.tagline ?? null,
        description: descFor(it), source: SOURCE, isCustom: true, needsReview: true, isActive: false,
        categoryId: it.cat, casePack: casePackPrimary, images: [], collections: [],
      },
    });
    let pos = 0;
    for (const v of it.variants) {
      let sku = skuFrom(slug, v.token);
      while (existingSkus.has(sku) && !sku.endsWith("-X")) {
        // only append if the collision isn't this product's own re-run variant
        const owned = await prisma.productVariant.findUnique({ where: { sku }, select: { productId: true } });
        if (owned && owned.productId === product.id) break;
        sku = sku + "-X";
      }
      existingSkus.add(sku);
      await prisma.productVariant.upsert({
        where: { sku },
        update: { name: v.size, unitsPerCase: v.unitsPerCase ?? null, position: pos },
        create: { sku, name: v.size, productId: product.id, unitsPerCase: v.unitsPerCase ?? null, retailPriceCents: null, position: pos },
      });
      pos += 1;
    }
    created.push(`${product.slug}  (${it.variants.length} variant${it.variants.length > 1 ? "s" : ""})`);
  }

  // Enrich existing live stubs.
  const enriched = [];
  for (const e of ENRICH) {
    const p = await prisma.product.findUnique({ where: { id: e.id }, include: { variants: { orderBy: { position: "asc" }, take: 1 } } });
    if (!p) { skipped.push(`ENRICH miss: ${e.id}`); continue; }
    const extra = [];
    if (e.caseNote) extra.push(`Case pack: ${e.caseNote}.`);
    const newDesc = (p.description && p.description.trim().length > 0 && !p.description.startsWith("Wholesale import"))
      ? p.description
      : `${p.name}${e.origin ? ` — ${e.origin}` : ""}. ${extra.join(" ")} Wholesale import — price on request.`.replace(/\s+/g, " ").trim();
    await prisma.product.update({
      where: { id: e.id },
      data: { origin: e.origin ?? p.origin ?? null, casePack: e.unitsPerCase ?? p.casePack ?? null, description: newDesc },
    });
    if (p.variants[0]) {
      await prisma.productVariant.update({ where: { id: p.variants[0].id }, data: { name: e.size, unitsPerCase: e.unitsPerCase ?? p.variants[0].unitsPerCase ?? null } });
    }
    enriched.push(`${p.slug} (${e.id})`);
  }

  console.log(`\nCREATED/UPSERTED ${created.length} new draft products:`);
  created.forEach((c) => console.log("  + " + c));
  console.log(`\nENRICHED ${enriched.length} existing products:`);
  enriched.forEach((c) => console.log("  ~ " + c));
  if (skipped.length) { console.log("\nSKIPPED:"); skipped.forEach((s) => console.log("  ! " + s)); }

  const totalProducts = await prisma.product.count({ where: { source: SOURCE } });
  const totalVariants = await prisma.productVariant.count({ where: { product: { source: SOURCE } } });
  console.log(`\nSource "${SOURCE}": ${totalProducts} products, ${totalVariants} variants (all hidden drafts).`);

  await prisma.$disconnect();
};

run().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
