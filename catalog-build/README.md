# Catalog builder

Regenerates **La Vague Catalog.pdf** (print PDF, matches the old catalog format)
from live product data.

## Regenerate
1. Refresh the data from the DB (TOC-ordered sections, grid + big-variation lists):
   ```
   npx tsx scripts/dump-catalog-full.mjs catalog-build/catalog-data.json
   ```
2. Build the PDF (downloads/caches product images, lays out all sections):
   ```
   python catalog-build/build-catalog.py
   ```
   Output: `La Vague Catalog.pdf` in the project root.

## Files
- `catalog-data.json` — catalog content (sections in old-catalog TOC order).
- `hero.webp` — cover image (homepage product lineup).
- `build-catalog.py` — fpdf2 layout (cover, TOC with page numbers, grid pages,
  big-variation list pages). Output is a FILLABLE wholesale order form: a Qty text field per SKU (grid + big-lists) and customer-info fields on the TOC page, added via pypdf (AcroForm).
  Needs `pip install fpdf2 pillow pypdf`. Images cache in `catalog-build/catimgs/`.

## Layout rules (from the old catalog)
- Category → brand/line → product, green banners, 3-col grid: photo + name + SKU + case pack.
- Products with 15+ variations use the one-photo + numbered variation list style.
- Grouped: one entry per product with its sizes listed together.
