// Phase 3 rollout: build the Marrakech Natural Spices and Al Tayyib collections
// from existing products (one item per product -> its single variant), classified
// into categories. Non-destructive. Al Tayyib EXCLUDES non-spice items
// (cookware / sauces / honey / pastry / grains) — they stay as individual products.
// Idempotent (rebuilds each collection cleanly).
// Run: node scripts/seed-spice-collections.mjs
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

const low = (s) => (s || "").toLowerCase();
function spiceCat(n) {
  const s = low(n);
  if (s.includes("citric") || s.includes("sea salt") || /\bsalt\b/.test(s) || s.includes("sumac")) return "Salts & Souring Agents";
  if (s.includes("sprinkle") || s.includes("flax") || s.includes("poppy") || s.includes("sesame") || s.includes("gum") || s.includes("annat") || s.includes("colour") || s.includes("color")) return "Specialty Ingredients";
  if (s.includes("cayenne") || s.includes("paprika") || s.includes("chili") || s.includes("chilli") || s.includes("crushed red") || s.includes("marash") || s.includes("aleppo") || s.includes("alepo") || s.includes("hot pepper") || s.includes("pul")) return "Peppers & Chilies";
  if (["leaves","leaf","basil","oregano","thyme","rosemary","sage","mint","parsley","chamomile","camomile","bay","chive","cilantro","dill weed","verbena","lavender","pennyroyal","tarragon","laurel","wormwood","eucalyptus"].some((h) => s.includes(h))) return "Dried Herbs & Aromatics";
  if (["seasoning","blend","bbq","cajun","curry","biryani","shawarma","kofta","kafta","kabsah","mansaf","falafel","jerk","ras al hanout","ras el hanout","7 spice","seven spice","garam","pickling","italian","sausage","steak","hamburger","iraqi","yemani","shish","adobo","kibbeh","seafood","moroccan spice","chili mix","garamasala","mrouzia","kebab"].some((b) => s.includes(b))) return "Spice Blends & Seasonings";
  if (s.includes("ground") || s.includes("powder") || s.includes("granulated") || s.includes("minced") || s.includes("turmeric") || s.includes("tumeric")) return "Ground Spices & Powders";
  if (s.includes("whole") || s.includes("seed") || s.includes("stick") || /\bstar\b/.test(s) || s.includes("anise") || s.includes("caraway") || s.includes("fennel") || s.includes("fenugreek") || s.includes("nutmeg") || s.includes("clove") || s.includes("coriander") || s.includes("cumin") || s.includes("mustard")) return "Whole Spices & Seeds";
  if (s.includes("cinnamon") || s.includes("ginger") || s.includes("all spice") || s.includes("allspice")) return "Ground Spices & Powders";
  return "Other Spices";
}
function tayebCat(n) {
  const s = low(n);
  if (s.includes("tajine") || s.includes("tajin ")) return null; // cookware — exclude
  if (s.includes("sauce")) return null;
  if (s.includes("honey")) return null;
  if (s.includes("malsouka") || s.includes("pastry") || s.includes("spring roll")) return null;
  if (s.includes("semolina")) return null;
  if (s.includes("arabic gum") || s.includes("gum arabic")) return "Specialty Ingredients";
  return spiceCat(n);
}
const ORDER = ["Whole Spices & Seeds","Ground Spices & Powders","Dried Herbs & Aromatics","Peppers & Chilies","Spice Blends & Seasonings","Salts & Souring Agents","Specialty Ingredients","Other Spices"];
const clean = (n) => n.replace(/^Marrakesh\s+/i, "").replace(/^Tayeb\s+/i, "").replace(/\s+Tayeb(\s+\d.*)?$/i, "").replace(/\s+\d+\s*(g|oz|ml|kg|lb|lbs)\b.*$/i, "").trim();

async function build(slug, name, brand, products, classify) {
  const existing = await prisma.collection.findUnique({ where: { slug }, select: { id: true } });
  if (existing) await prisma.collection.delete({ where: { id: existing.id } });
  const col = await prisma.collection.create({ data: { slug, name, brand, layout: "grouped", description: `${name} — browse by category.` }, select: { id: true } });
  const groups = {};
  let skipped = 0;
  for (const p of products) {
    const v = p.variants[0];
    if (!v) continue;
    const cat = classify(p.name);
    if (!cat) { skipped++; continue; }
    (groups[cat] ??= []).push({ p, v });
  }
  const used = ORDER.filter((c) => groups[c]).concat(Object.keys(groups).filter((c) => !ORDER.includes(c)));
  const catId = {}; let cpos = 0;
  for (const c of used) { const cc = await prisma.collectionCategory.create({ data: { collectionId: col.id, name: c, position: cpos++ }, select: { id: true } }); catId[c] = cc.id; }
  let n = 0;
  for (const c of used) {
    let ipos = 0;
    for (const { p, v } of groups[c].sort((a, b) => a.p.name.localeCompare(b.p.name))) {
      await prisma.collectionItem.create({ data: { collectionId: col.id, categoryId: catId[c], productId: p.id, variantId: v.id, label: clean(p.name), position: ipos++ } });
      n++;
    }
  }
  console.log(`${name}: ${used.length} categories, ${n} items, ${skipped} excluded (non-spice).`);
  for (const c of used) console.log(`   ${c}: ${groups[c].length}`);
}

const run = async () => {
  const mk = await prisma.product.findMany({ where: { isActive: true, source: "wix", name: { startsWith: "Marrakesh ", mode: "insensitive" } }, select: { id: true, name: true, variants: { orderBy: { position: "asc" }, take: 1, select: { id: true } } } });
  await build("marrakech-natural-spices", "Marrakech Natural Spices", "Marrakesh", mk, spiceCat);
  const ty = await prisma.product.findMany({ where: { isActive: true, OR: [{ brand: { contains: "tayeb", mode: "insensitive" } }, { name: { contains: "tayeb", mode: "insensitive" } }] }, select: { id: true, name: true, variants: { orderBy: { position: "asc" }, take: 1, select: { id: true } } } });
  await build("al-tayyib", "Al Tayyib", "Tayeb", ty, tayebCat);
  await prisma.$disconnect();
};
run().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
