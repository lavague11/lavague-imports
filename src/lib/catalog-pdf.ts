import { rgb, PDFDocument, type PDFFont, type PDFPage, type RGB } from "pdf-lib";
import QRCode from "qrcode";

import {
  CREAM,
  GOLD,
  INK,
  LINE,
  MUTED,
  OLIVE,
  WHITE,
  drawTracked,
  loadBrandFonts,
  trackedWidth,
} from "@/lib/pdf-brand";

// US Letter, points.
const PAGE_W = 612;
const PAGE_H = 792;
const MARGIN = 50;
const COLS = 3;

// Catalog-specific mid-olive used for secondary headings/labels.
const OLIVE_MID = rgb(0.42, 0.44, 0.31);

export interface PdfProduct {
  name: string;
  sku: string;
  size: string;
  /** Secondary line under the name, e.g. "70 g · Spices & Herbs". */
  meta: string;
  /** Case-pack label (units per case), e.g. "12/case"; null if unknown. */
  casePack?: string | null;
  /** Country of origin (drives the flag icon); null if unknown. */
  origin: string | null;
  image?: { bytes: Uint8Array; type: "png" | "jpg" } | null;
}
/** A labelled run of products within a section (e.g. a category inside a
 *  country). An empty label draws no sub-divider. */
export interface PdfSubgroup {
  label: string;
  products: PdfProduct[];
  /** Render as a compact multi-column list (name · size · SKU) instead of image
   *  cards — for large single-brand variation groups. */
  list?: boolean;
}
export interface PdfSection {
  name: string;
  subgroups: PdfSubgroup[];
}
export interface CatalogPdfInput {
  scopeLabel: string;
  dateLabel: string;
  shopUrl: string;
  phone: string;
  email: string;
  sections: PdfSection[];
  /** Country name → flag image bytes (embedded once, reused per product). */
  flags: Record<string, { bytes: Uint8Array; type: "png" | "jpg" }>;
}

/** Transliterate to WinAnsi-safe ASCII — keeps brand names with Turkish/Arabic/
 *  extended letters legible and avoids any missing-glyph surprises. */
function ascii(s: string | null | undefined): string {
  return (s ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "") // strip combining diacritics (é→e, ç→c, ş→s)
    .replace(/ı/g, "i").replace(/İ/g, "I")
    .replace(/ł/g, "l").replace(/Ł/g, "L").replace(/ø/g, "o").replace(/Ø/g, "O")
    .replace(/æ/g, "ae").replace(/Æ/g, "AE").replace(/œ/g, "oe").replace(/Œ/g, "OE").replace(/ß/g, "ss")
    .replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-").replace(/\u2026/g, "...")
    .replace(/[^\x20-\x7e]/g, ""); // drop anything still non-ASCII
}

/** Hard-truncate a single string to a pixel width, ellipsising if it overflows
 *  (works for unbreakable tokens like long hyphenated SKUs). */
function clip(s: string, font: PDFFont, size: number, maxW: number): string {
  if (!s || font.widthOfTextAtSize(s, size) <= maxW) return s;
  let t = s;
  while (t && font.widthOfTextAtSize(t + "…", size) > maxW) t = t.slice(0, -1);
  return t + "…";
}

/** Greedy word-wrap into at most `maxLines` lines, ellipsising overflow. */
function wrap(text: string, font: PDFFont, size: number, maxWidth: number, maxLines: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const trial = cur ? `${cur} ${w}` : w;
    if (font.widthOfTextAtSize(trial, size) <= maxWidth) {
      cur = trial;
    } else {
      if (cur) lines.push(cur);
      cur = w;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  // ellipsis if we ran out of room
  if (lines.length === maxLines) {
    let last = lines[maxLines - 1];
    while (last && font.widthOfTextAtSize(last + "…", size) > maxWidth) last = last.slice(0, -1);
    if (words.join(" ") !== lines.join(" ")) lines[maxLines - 1] = last.trimEnd() + "…";
  }
  return lines;
}

interface Ctx {
  doc: PDFDocument;
  serif: PDFFont;
  serifBold: PDFFont;
  sans: PDFFont;
  sansMed: PDFFont;
  sansBold: PDFFont;
  mono: PDFFont;
  flags: Map<string, import("pdf-lib").PDFImage>;
  domain: string;
  contact: string;
}

/** Paints the warm cream paper behind a freshly added page. */
function bg(page: PDFPage) {
  page.drawRectangle({ x: 0, y: 0, width: PAGE_W, height: PAGE_H, color: CREAM });
}

function footer(page: PDFPage, ctx: Ctx, pageNo: number) {
  page.drawLine({ start: { x: MARGIN, y: 44 }, end: { x: PAGE_W - MARGIN, y: 44 }, thickness: 0.6, color: LINE });
  page.drawText("Bringing international tastes to the States", { x: MARGIN, y: 32, size: 7.5, font: ctx.sans, color: MUTED });
  const mid = ctx.contact;
  page.drawText(mid, { x: (PAGE_W - ctx.sans.widthOfTextAtSize(mid, 7.5)) / 2, y: 32, size: 7.5, font: ctx.sans, color: MUTED });
  const pg = `PAGE ${pageNo}`;
  page.drawText(pg, { x: PAGE_W - MARGIN - ctx.sansBold.widthOfTextAtSize(pg, 7.5), y: 32, size: 7.5, font: ctx.sansBold, color: MUTED });
}

function centered(page: PDFPage, text: string, y: number, font: PDFFont, size: number, color: RGB) {
  const w = font.widthOfTextAtSize(text, size);
  page.drawText(text, { x: (PAGE_W - w) / 2, y, size, font, color });
}

async function drawCover(ctx: Ctx, input: CatalogPdfInput) {
  const page = ctx.doc.addPage([PAGE_W, PAGE_H]);
  bg(page);
  page.drawRectangle({ x: 0, y: PAGE_H - 182, width: PAGE_W, height: 182, color: OLIVE });
  // gold hairline along the base of the olive band
  page.drawLine({ start: { x: 0, y: PAGE_H - 182 }, end: { x: PAGE_W, y: PAGE_H - 182 }, thickness: 2, color: GOLD });

  centered(page, "La Vague Imports", PAGE_H - 108, ctx.serifBold, 32, WHITE);
  const tag = "INTERNATIONAL TASTES, DELIVERED TO THE STATES";
  const tagW = trackedWidth(tag, ctx.sans, 8.5, 1.5);
  drawTracked(page, tag, (PAGE_W - tagW) / 2, PAGE_H - 132, { font: ctx.sans, size: 8.5, color: rgb(0.85, 0.87, 0.78), tracking: 1.5 });

  centered(page, "Product Catalog", 470, ctx.serif, 40, INK);
  // short gold rule under the title
  page.drawLine({ start: { x: (PAGE_W - 70) / 2, y: 456 }, end: { x: (PAGE_W + 70) / 2, y: 456 }, thickness: 1.6, color: GOLD });
  centered(page, input.scopeLabel, 432, ctx.sans, 12, OLIVE_MID);
  centered(page, input.dateLabel, 412, ctx.sans, 10, MUTED);

  // QR
  try {
    const qrPng = await QRCode.toBuffer(input.shopUrl, { type: "png", margin: 1, width: 300 });
    const qr = await ctx.doc.embedPng(qrPng);
    const size = 150;
    page.drawImage(qr, { x: (PAGE_W - size) / 2, y: 175, width: size, height: size });
    centered(page, "Scan to browse & order online", 155, ctx.sans, 10, OLIVE_MID);
    centered(page, input.shopUrl.replace(/^https?:\/\//, ""), 140, ctx.sans, 8.5, MUTED);
  } catch {
    /* QR optional */
  }

  centered(page, `Order by phone ${input.phone}  ·  ${input.email}`, 80, ctx.sans, 9, MUTED);
}

function drawTOC(ctx: Ctx, entries: { name: string; page: number }[], tocPages: number) {
  const perPage = 34;
  for (let p = 0; p < tocPages; p++) {
    const page = ctx.doc.addPage([PAGE_W, PAGE_H]);
    bg(page);
    if (p === 0) {
      page.drawText("Contents", { x: MARGIN, y: PAGE_H - 80, size: 26, font: ctx.serif, color: INK });
      page.drawLine({ start: { x: MARGIN, y: PAGE_H - 90 }, end: { x: MARGIN + 60, y: PAGE_H - 90 }, thickness: 1.6, color: GOLD });
      page.drawLine({ start: { x: MARGIN + 68, y: PAGE_H - 90 }, end: { x: PAGE_W - MARGIN, y: PAGE_H - 90 }, thickness: 0.75, color: LINE });
    }
    let y = PAGE_H - (p === 0 ? 120 : 70);
    for (const e of entries.slice(p * perPage, (p + 1) * perPage)) {
      page.drawText(e.name, { x: MARGIN, y, size: 11, font: ctx.sansBold, color: OLIVE });
      const pageStr = String(e.page);
      const pw = ctx.sans.widthOfTextAtSize(pageStr, 11);
      page.drawText(pageStr, { x: PAGE_W - MARGIN - pw, y, size: 11, font: ctx.sans, color: GOLD });
      // dotted leader
      const nameW = ctx.sansBold.widthOfTextAtSize(e.name, 11);
      page.drawText(".".repeat(120), {
        x: MARGIN + nameW + 6,
        y,
        size: 11,
        font: ctx.sans,
        color: LINE,
        maxWidth: PAGE_W - MARGIN * 2 - nameW - pw - 12,
      });
      y -= 19;
    }
    footer(page, ctx, 2 + p);
  }
}

function centered2(page: PDFPage, font: PDFFont, text: string, x: number, y: number, w: number, size: number, color: RGB) {
  const tw = font.widthOfTextAtSize(text, size);
  page.drawText(text, { x: x + (w - tw) / 2, y, size, font, color });
}

/** One product card at the given top-left position. */
async function drawCard(ctx: Ctx, page: PDFPage, prod: PdfProduct, x: number, cellTop: number, cellW: number, rowH: number) {
  const pad = 8;
  const cellBottom = cellTop - rowH;
  page.drawRectangle({ x, y: cellBottom, width: cellW, height: rowH, color: WHITE, borderColor: LINE, borderWidth: 0.6 });

  const imgTop = cellTop - pad;
  const imgBottom = cellBottom + 56;
  const imgH = imgTop - imgBottom;
  const imgLeft = x + pad;
  const imgW = cellW - pad * 2;

  let drew = false;
  if (prod.image) {
    try {
      const img = prod.image.type === "png" ? await ctx.doc.embedPng(prod.image.bytes) : await ctx.doc.embedJpg(prod.image.bytes);
      const scale = Math.min(imgW / img.width, imgH / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      page.drawImage(img, { x: imgLeft + (imgW - dw) / 2, y: imgBottom + (imgH - dh) / 2, width: dw, height: dh });
      drew = true;
    } catch {
      /* placeholder below */
    }
  }
  if (!drew) centered2(page, ctx.serif, "La Vague", imgLeft, imgBottom + imgH / 2 - 4, imgW, 12, rgb(0.78, 0.8, 0.7));

  page.drawLine({ start: { x: x + pad, y: cellBottom + 52 }, end: { x: x + cellW - pad, y: cellBottom + 52 }, thickness: 0.5, color: LINE });

  let ty = cellBottom + 42;
  for (const ln of wrap(prod.name, ctx.sansBold, 8.5, imgW, 2)) {
    page.drawText(ln, { x: x + pad, y: ty, size: 8.5, font: ctx.sansBold, color: OLIVE });
    ty -= 10;
  }
  if (prod.sku) page.drawText(clip(`SKU ${prod.sku}`, ctx.mono, 6.5, imgW), { x: x + pad, y: cellBottom + 9, size: 6.5, font: ctx.mono, color: OLIVE_MID });

  const metaY = cellBottom + 21;
  let mx = x + pad;
  const flag = prod.origin ? ctx.flags.get(prod.origin) : undefined;
  if (flag) {
    const fw = 12;
    const fh = (flag.height / flag.width) * fw;
    page.drawImage(flag, { x: x + pad, y: metaY - 1, width: fw, height: fh });
    page.drawRectangle({ x: x + pad, y: metaY - 1, width: fw, height: fh, borderColor: LINE, borderWidth: 0.4 });
    mx = x + pad + fw + 5;
  }
  // Case pack (units per case) — the wholesale buyer's key number. Right-aligned
  // and bold on the meta row, so the meta (size · category) wraps to its left.
  let metaRight = x + cellW - pad;
  if (prod.casePack) {
    const cpW = ctx.sansBold.widthOfTextAtSize(prod.casePack, 7);
    page.drawText(prod.casePack, { x: metaRight - cpW, y: metaY + 1, size: 7, font: ctx.sansBold, color: GOLD });
    metaRight -= cpW + 6;
  }
  if (prod.meta) page.drawText(wrap(prod.meta, ctx.sans, 7, Math.max(10, metaRight - mx), 1)[0] ?? "", { x: mx, y: metaY + 1, size: 7, font: ctx.sans, color: MUTED });
}

/** Section (country/category) header, drawn atop every page of that section. */
function drawSectionHeader(ctx: Ctx, page: PDFPage, section: PdfSection) {
  drawTracked(page, "LA VAGUE IMPORTS  ·  INTERNATIONAL TASTES", MARGIN, PAGE_H - 48, { font: ctx.sansBold, size: 7, color: GOLD, tracking: 0.8 });
  let hx = MARGIN;
  const headerFlag = ctx.flags.get(section.name);
  if (headerFlag) {
    const fw = 27;
    const fh = (headerFlag.height / headerFlag.width) * fw;
    page.drawImage(headerFlag, { x: MARGIN, y: PAGE_H - 76, width: fw, height: fh });
    page.drawRectangle({ x: MARGIN, y: PAGE_H - 76, width: fw, height: fh, borderColor: LINE, borderWidth: 0.5 });
    hx = MARGIN + fw + 11;
  }
  page.drawText(section.name, { x: hx, y: PAGE_H - 73, size: 23, font: ctx.serif, color: INK });
  page.drawRectangle({ x: MARGIN, y: PAGE_H - 88, width: 46, height: 2.5, color: GOLD });
  page.drawLine({ start: { x: MARGIN + 54, y: PAGE_H - 87 }, end: { x: PAGE_W - MARGIN, y: PAGE_H - 87 }, thickness: 0.75, color: LINE });
}

/** One compact list row (name · size · SKU) for a variation-list subgroup. */
function drawListItem(ctx: Ctx, page: PDFPage, prod: PdfProduct, x: number, yTop: number, colW: number) {
  const y = yTop - 9;
  const nm = prod.name.replace(/^marrakesh\s+/i, "");
  const sku = prod.sku ? prod.sku : "";
  const sizePart = prod.size || "";
  // size in muted sans, SKU in mono, right-aligned together
  let rightX = x + colW;
  if (sku) {
    const sW = ctx.mono.widthOfTextAtSize(sku, 6.5);
    page.drawText(sku, { x: rightX - sW, y, size: 6.5, font: ctx.mono, color: MUTED });
    rightX -= sW + 8;
  }
  if (sizePart) {
    const zW = ctx.sans.widthOfTextAtSize(sizePart, 6.5);
    page.drawText(sizePart, { x: rightX - zW, y, size: 6.5, font: ctx.sans, color: MUTED });
    rightX -= zW + 8;
  }
  const nmMax = rightX - x - 4;
  page.drawText(wrap(nm, ctx.sansBold, 7.5, Math.max(20, nmMax), 1)[0] ?? nm, { x, y, size: 7.5, font: ctx.sansBold, color: OLIVE });
  page.drawLine({ start: { x, y: yTop - 13 }, end: { x: x + colW, y: yTop - 13 }, thickness: 0.3, color: LINE });
}

/** A category sub-divider inside a section: label + rule. */
function drawSubdivider(ctx: Ctx, page: PDFPage, label: string, yTop: number) {
  const up = label.toUpperCase();
  const lw = drawTracked(page, up, MARGIN, yTop - 12, { font: ctx.sansBold, size: 9, color: GOLD, tracking: 0.8 });
  page.drawLine({ start: { x: MARGIN + lw + 10, y: yTop - 9 }, end: { x: PAGE_W - MARGIN, y: yTop - 9 }, thickness: 0.6, color: LINE });
}

/**
 * Flows sections (each a country or category) with category sub-dividers,
 * breaking pages as needed. draw:false measures per-section page counts for the
 * TOC; draw:true renders. Returns pages used per section.
 */
async function renderSections(ctx: Ctx, sections: PdfSection[], opts: { draw: boolean; startAbs: number }): Promise<number[]> {
  const gap = 16;
  const rowGap = 16;
  const rowH = 138;
  const contentTop = PAGE_H - 100;
  const bottom = 60;
  const subH = 24;
  const subGap = 6;

  const perSection: number[] = [];
  let absPage = opts.startAbs;

  for (const section of sections) {
    let page: PDFPage | null = null;
    let y = 0;
    let used = 0;
    const newPage = () => {
      if (opts.draw) {
        page = ctx.doc.addPage([PAGE_W, PAGE_H]);
        bg(page);
        drawSectionHeader(ctx, page, section);
        footer(page, ctx, absPage);
      }
      used++;
      absPage++;
      y = contentTop;
    };
    newPage();

    for (const sub of section.subgroups) {
      if (!sub.products.length) continue;
      if (sub.label) {
        if (y - subH - rowH < bottom) newPage();
        if (opts.draw && page) drawSubdivider(ctx, page, sub.label, y);
        y -= subH;
      }
      const isList = !!sub.list;
      const cols = isList ? 2 : COLS;
      const colGap = isList ? 26 : gap;
      const rH = isList ? 14 : rowH;
      const rGap = isList ? 3 : rowGap;
      const cW = (PAGE_W - MARGIN * 2 - colGap * (cols - 1)) / cols;
      for (let i = 0; i < sub.products.length; i += cols) {
        if (y - rH < bottom) newPage();
        if (opts.draw && page) {
          const rowProds = sub.products.slice(i, i + cols);
          for (let col = 0; col < rowProds.length; col++) {
            const px = MARGIN + col * (cW + colGap);
            if (isList) drawListItem(ctx, page, rowProds[col], px, y, cW);
            else await drawCard(ctx, page, rowProds[col], px, y, cW, rH);
          }
        }
        y -= rH + rGap;
      }
      y -= subGap;
    }
    perSection.push(used);
  }
  return perSection;
}

function drawOrderPages(ctx: Ctx, sections: PdfSection[], input: CatalogPdfInput, startPage: number) {
  const all = sections.flatMap((s) => s.subgroups.flatMap((g) => g.products));
  const rowH = 22;
  const top = PAGE_H - 130;
  const bottom = 80;
  const perPage = Math.floor((top - bottom) / rowH);
  const pages = Math.max(1, Math.ceil(all.length / perPage));
  const colX = { sku: MARGIN, name: MARGIN + 90, size: MARGIN + 330, qty: PAGE_W - MARGIN - 70 };

  let pageNo = startPage;
  for (let p = 0; p < pages; p++) {
    const page = ctx.doc.addPage([PAGE_W, PAGE_H]);
    bg(page);
    if (p === 0) {
      page.drawText("Order Form", { x: MARGIN, y: PAGE_H - 70, size: 26, font: ctx.serif, color: INK });
      page.drawLine({ start: { x: MARGIN, y: PAGE_H - 80 }, end: { x: MARGIN + 60, y: PAGE_H - 80 }, thickness: 1.6, color: GOLD });
      page.drawText(
        `Mark the quantities you want and send this page to ${input.email} or call ${input.phone}. We reply with a quote, case packs, and freight.`,
        { x: MARGIN, y: PAGE_H - 98, size: 9, font: ctx.sans, color: MUTED, maxWidth: PAGE_W - MARGIN * 2, lineHeight: 12 },
      );
    }
    // header row
    const hy = top + 6;
    page.drawRectangle({ x: MARGIN, y: hy - 4, width: PAGE_W - MARGIN * 2, height: 18, color: OLIVE });
    page.drawText("SKU", { x: colX.sku + 4, y: hy, size: 8, font: ctx.sansBold, color: WHITE });
    page.drawText("Product", { x: colX.name, y: hy, size: 8, font: ctx.sansBold, color: WHITE });
    page.drawText("Size", { x: colX.size, y: hy, size: 8, font: ctx.sansBold, color: WHITE });
    page.drawText("Qty", { x: colX.qty + 20, y: hy, size: 8, font: ctx.sansBold, color: WHITE });

    let y = top - rowH + 6;
    for (const prod of all.slice(p * perPage, (p + 1) * perPage)) {
      page.drawText(clip(prod.sku || "—", ctx.mono, 7.5, colX.name - colX.sku - 10), { x: colX.sku + 4, y, size: 7.5, font: ctx.mono, color: OLIVE_MID });
      page.drawText(wrap(prod.name, ctx.sans, 8.5, colX.size - colX.name - 8, 1)[0] ?? "", { x: colX.name, y, size: 8.5, font: ctx.sans, color: OLIVE });
      const sizeCol = [prod.size, prod.casePack].filter(Boolean).join("  ·  ");
      page.drawText(wrap(sizeCol, ctx.sans, 8, colX.qty - colX.size - 8, 1)[0] ?? "", { x: colX.size, y, size: 8, font: ctx.sans, color: MUTED });
      page.drawRectangle({ x: colX.qty, y: y - 4, width: 56, height: 16, borderColor: LINE, borderWidth: 0.75 });
      page.drawLine({ start: { x: MARGIN, y: y - 8 }, end: { x: PAGE_W - MARGIN, y: y - 8 }, thickness: 0.4, color: LINE });
      y -= rowH;
    }
    footer(page, ctx, pageNo);
    pageNo++;
  }
}

/** Builds the catalog PDF and returns its bytes. */
export async function buildCatalogPdf(input: CatalogPdfInput): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle("La Vague Imports — Product Catalog");
  doc.setAuthor("La Vague Imports");
  const f = await loadBrandFonts(doc);
  const ctx: Ctx = {
    doc,
    serif: f.serif,
    serifBold: f.serifBold,
    sans: f.sans,
    sansMed: f.sansMed,
    sansBold: f.sansBold,
    mono: f.mono,
    flags: new Map(),
    domain: input.shopUrl.replace(/^https?:\/\//, "").replace(/\/.*$/, ""),
    contact: `${input.shopUrl.replace(/^https?:\/\//, "").replace(/\/.*$/, "")}  ·  ${input.phone}`,
  };
  for (const [country, fl] of Object.entries(input.flags)) {
    try {
      ctx.flags.set(country, fl.type === "png" ? await doc.embedPng(fl.bytes) : await doc.embedJpg(fl.bytes));
    } catch {
      /* skip a bad flag */
    }
  }

  const sections: PdfSection[] = input.sections
    .map((s) => ({
      name: ascii(s.name),
      subgroups: s.subgroups
        .filter((g) => g.products.length > 0)
        .map((g) => ({
          label: ascii(g.label),
          products: g.products.map((p) => ({
            ...p,
            name: ascii(p.name),
            sku: ascii(p.sku),
            size: ascii(p.size),
            meta: ascii(p.meta),
            casePack: p.casePack ? ascii(p.casePack) : null,
            origin: p.origin,
          })),
        })),
    }))
    .filter((s) => s.subgroups.length > 0);
  const coverInput = { ...input, scopeLabel: ascii(input.scopeLabel), dateLabel: ascii(input.dateLabel) };

  // Page math: cover(1) + toc(tocPages) + sections(measured) + order.
  const tocPages = Math.max(1, Math.ceil((sections.length + 1) / 34));
  const firstSectionPage = 1 + tocPages + 1;
  const perSection = await renderSections(ctx, sections, { draw: false, startAbs: firstSectionPage });

  let cursor = firstSectionPage;
  const tocEntries: { name: string; page: number }[] = [];
  sections.forEach((s, i) => {
    tocEntries.push({ name: s.name, page: cursor });
    cursor += perSection[i];
  });
  const orderStart = cursor;
  tocEntries.push({ name: "Order form", page: orderStart });

  await drawCover(ctx, coverInput);
  drawTOC(ctx, tocEntries.map((e) => ({ name: ascii(e.name), page: e.page })), tocPages);
  await renderSections(ctx, sections, { draw: true, startAbs: firstSectionPage });
  drawOrderPages(ctx, sections, input, orderStart);

  return doc.save();
}
