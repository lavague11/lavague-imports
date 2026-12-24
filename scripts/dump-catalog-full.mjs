// Full catalog data in the OLD catalog's TOC order. Grid sections = normal
// products (grouped: one entry, its sizes listed). Big-list sections = one photo
// + a numbered variation list (Morocolives product; Marrakech & Al Tayyib
// collections -> each member product + its SKU). Read-only.
// Run: npx tsx scripts/dump-catalog-full.mjs <outfile>
import "dotenv/config";
import { writeFileSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
const out = process.argv[2] || "catalog-data.json";
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

const low = (s) => (s || "").toLowerCase();
const has = (p, ...ws) => ws.some((w) => low(p.name).includes(w) || low(p.brand).includes(w));

const run = async () => {
  // Collection member product ids (Marrakech, Al Tayyib) — excluded from grids, shown as big-list.
  const cols = await prisma.collection.findMany({
    where: { isActive: true, showOnSite: true },
    select: { slug: true, name: true, heroImageUrl: true,
      items: { orderBy: [{ categoryId: "asc" }, { position: "asc" }],
        select: { label: true, product: { select: { id: true, name: true, imageUrl: true } }, variant: { select: { sku: true } } } } },
  });
  const bySlug = Object.fromEntries(cols.map((c) => [c.slug, c]));
  const memberIds = new Set();
  for (const slug of ["marrakech-natural-spices", "al-tayyib"]) {
    for (const it of bySlug[slug]?.items ?? []) memberIds.add(it.product.id);
  }

  // Include products WITHOUT an image too: they are split into `more` (photo to
  // follow) per section so every active SKU is orderable.
  const all = await prisma.product.findMany({
    where: { isActive: true },
    select: { id: true, name: true, brand: true, origin: true, imageUrl: true, categoryId: true,
      variants: { orderBy: { position: "asc" }, select: { name: true, sku: true, unitsPerCase: true } } },
  });
  const MORO = "prod_morocolives-harissa-2-11-lbs";
  const SKIP = new Set(["Ouazzania Olive Oil"]); // thin generic duplicate of El Ouazzania
  // El Ouazzania is rendered as a curated small-family page, so keep it out of the grids.
  const pool = all.filter((p) => !memberIds.has(p.id) && p.id !== MORO && !SKIP.has(p.name)
    && !low(p.name).includes("ouazzania"));

  // Section routing: first matching rule wins. cat = categoryId.
  const route = (p) => {
    const c = p.categoryId, n = low(p.name), b = low(p.brand);
    if (has(p, "sardine")) return "sardines";
    if (has(p, "tuna") && !has(p, "olive oil")) return "tuna";
    if (c === "cat_oils-ghee" && (has(p, "olive oil", "ouazz", "maghrib", "bold", "dynamic") || n.includes("evo"))) return "oliveoil";
    if (c === "cat_pasta-couscous") return "pasta";
    if (c === "cat_seafood" && has(p, "sardine")) return "sardines";
    if (c === "cat_seafood" && has(p, "tuna")) return "tuna";
    if (c === "cat_seafood") return "sardines";
    if ((b.includes("tayeb") || n.includes("tayeb")) && has(p, "sauce", "harissa", "tajine", "pizza", "ketchup", "mayo", "mustard")) return "tayebsauces";
    if (c === "cat_spices-herbs") return "spices";
    if (has(p, "custard", "flan", "ideal", "llan", "raib", "flan")) return "custards";
    if (c === "cat_flour-baking" || c === "cat_bakery-bread" || has(p, "kunafa", "kataifi", "baklava", "phyllo", "filo", "malsouka", "pastry", "qatayef", "kahk", "sahlab", "dough")) return "pastry";
    if (c === "cat_honey-jams") return "jams";
    if (c === "cat_sweets-snacks") return "biscuits";
    if (c === "cat_beverages" && has(p, "tea", "the ", "green tea", "kharaz", "ahlou", "gunpowder", "chunmee")) return "teas";
    if (c === "cat_beverages") return "drinks";
    if (low(p.origin) === "algeria") return "algerian";
    if (c === "cat_kitchen") return "kitchen";
    if (c === "cat_body-home" && has(p, "laundry", "soap", "detergent", "savon")) return "laundry";
    if (c === "cat_body-home") return "bodycare";
    if (has(p, "charcoal", "coco noura", "coco")) return "coconoura";
    return "extras";
  };

  const sectionsOrder = [
    ["oliveoil", "Olive Oils", "grid"],
    ["pasta", "Couscous & Pasta", "grid"],
    ["broth", "Broth & Soups", "grid"],
    ["olives", "Olives", "grid"],
    ["sardines", "Sardines", "grid"],
    ["tuna", "Tuna", "grid"],
    ["tayebsauces", "Tayeb Brands — Sauces, Spice & Herbs", "grid"],
    ["spices", "Spice & Herbs", "grid"],
    ["custards", "Custards & Flans", "grid"],
    ["pastry", "Pastry Preparations", "grid"],
    ["jams", "Jams — El Baraka", "grid"],
    ["biscuits", "Biscuits & Sweets", "grid"],
    ["teas", "Teas", "grid"],
    ["drinks", "Drinks", "grid"],
    ["algerian", "Algerian Products", "grid"],
    ["kitchen", "Kitchen Items", "grid"],
    ["bodycare", "Body Care", "grid"],
    ["laundry", "Laundry Soap", "grid"],
    ["extras", "Extras", "grid"],
    ["coconoura", "Coco Noura", "grid"],
  ];

  // Olives/broth: split from pantry + olives-pickles
  const buckets = {};
  for (const [k] of sectionsOrder) buckets[k] = { grid: [], more: [] };
  for (const p of pool) {
    let key;
    if (p.categoryId === "cat_olives-pickles") key = "olives";
    else if (p.categoryId === "cat_pantry" && has(p, "broth", "bouillon", "soup", "stock", "cube", "harira")) key = "broth";
    else key = route(p);
    const entry = { name: p.name, brand: p.brand, imageUrl: p.imageUrl,
      variants: p.variants.map((v) => ({ name: v.name, sku: v.sku, unitsPerCase: v.unitsPerCase })) };
    (buckets[key] ??= { grid: [], more: [] })[p.imageUrl ? "grid" : "more"].push(entry);
  }

  // Big-list entries
  const moro = all.find((p) => p.id === MORO);
  const bigMoro = moro ? { name: "Morocolives | Main |", note: "Over 40+ Types", imageUrl: moro.imageUrl,
    variations: moro.variants.map((v) => ({ name: v.name, sku: v.sku })) } : null;
  const bigFor = (slug, title, note) => {
    const c = bySlug[slug]; if (!c) return null;
    const seen = new Set(); const vars = []; let sampleImg = c.heroImageUrl || null;
    for (const it of c.items) { const key = it.product.id; if (seen.has(key)) continue; seen.add(key);
      if (!sampleImg && it.product.imageUrl) sampleImg = it.product.imageUrl; // fall back to a sample product photo
      vars.push({ name: (it.label || it.product.name), sku: it.variant?.sku || "" }); }
    return { name: title, note, imageUrl: sampleImg, variations: vars };
  };
  const bigMarr = bigFor("marrakech-natural-spices", "Marrakesh Natural Spices", "100+ Kinds");
  const bigTay = bigFor("al-tayyib", "Al Tayeb | Main |", "Spices & Herbs");

  const sections = sectionsOrder.map(([key, title, style]) => {
    const b = buckets[key] || { grid: [], more: [] };
    const s = { key, title, style, grid: b.grid || [], more: b.more || [], big: [] };
    if (key === "olives" && bigMoro) s.big.push(bigMoro);
    if (key === "spices") { if (bigMarr) s.big.push(bigMarr); if (bigTay) s.big.push(bigTay); }
    return s;
  }).filter((s) => s.grid.length || s.more.length || s.big.length);

  writeFileSync(out, JSON.stringify({ sections }, null, 1));
  console.log("sections:");
  let moreTot = 0;
  for (const s of sections) { moreTot += s.more.length;
    console.log(`  ${s.title}: ${s.grid.length} grid` + (s.more.length ? ` + ${s.more.length} more(no photo)` : "") + (s.big.length ? ` + ${s.big.length} big-list` : "")); }
  console.log("total more(no-photo) products:", moreTot);
  await prisma.$disconnect();
};
run().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
