import "server-only";

import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";

import {
  CREAM,
  DANGER,
  GOLD,
  INK,
  LINE,
  MUTED,
  WHITE,
  drawTracked,
  loadBrandFonts,
  sanitize,
  trackedWidth,
} from "@/lib/pdf-brand";
import { site } from "@/lib/site";
import { formatPrice } from "@/lib/utils";

export interface InvoicePdfLine {
  description: string;
  quantity: number;
  unitPriceCents: number;
  lineTotalCents: number;
  isCredit?: boolean;
  sku?: string | null;
}

export interface InvoicePdfData {
  number: string;
  statusLabel: string;
  issueDate: Date;
  dueDate: Date | null;
  terms: string | null;
  salesRep: string | null;
  billToName: string;
  billToContact: string | null;
  billToEmail: string | null;
  billToAddress: string | null;
  lines: InvoicePdfLine[];
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  taxCents: number;
  totalCents: number;
  paidCents: number;
  notes: string | null;
  signerName: string | null;
  signedAt: Date | null;
  /// PNG/JPEG data-URL of the drawn signature, embedded on the signature line.
  signatureData: string | null;
}

const fmtDate = (d: Date) =>
  d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

const fullAddress = `${site.address.line1}, ${site.address.city}, ${site.address.state} ${site.address.postalCode}`;

/** Map the app's status label to the pill shown top-right, and its tone. */
function pill(statusLabel: string, balance: number, total: number): { text: string; tone: "gold" | "paid" | "muted" } {
  const s = statusLabel.toLowerCase();
  if (s === "paid" || (balance <= 0 && total > 0)) return { text: "PAID", tone: "paid" };
  if (s === "void") return { text: "VOID", tone: "muted" };
  if (s === "draft") return { text: "DRAFT", tone: "muted" };
  if (s === "overdue") return { text: "OVERDUE", tone: "gold" };
  if (s === "partial") return { text: "PARTIAL", tone: "gold" };
  if (s === "open") return { text: "UNPAID", tone: "gold" };
  return { text: statusLabel.toUpperCase(), tone: "gold" };
}

/** Builds a clean, paginated, branded PDF invoice. No external service required. */
export async function buildInvoicePdf(inv: InvoicePdfData): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`Invoice ${inv.number} — ${site.name}`);
  doc.setAuthor(site.name);
  const f = await loadBrandFonts(doc);

  const width = 612, height = 792; // US Letter
  const M = 54;
  const right = width - M;
  const CONTENT_BOTTOM = 92; // nothing but the page footer is drawn below this

  let page!: PDFPage;
  let y = 0;
  let pageNo = 0;

  const text = (
    s: string,
    x: number,
    yy: number,
    opts: { size?: number; font?: PDFFont; color?: ReturnType<typeof rgb> } = {},
  ) => {
    page.drawText(sanitize(s), { x, y: yy, size: opts.size ?? 10, font: opts.font ?? f.sans, color: opts.color ?? INK });
  };
  const textR = (
    s: string,
    xRight: number,
    yy: number,
    opts: { size?: number; font?: PDFFont; color?: ReturnType<typeof rgb> } = {},
  ) => {
    const font = opts.font ?? f.sans;
    const size = opts.size ?? 10;
    text(s, xRight - font.widthOfTextAtSize(sanitize(s), size), yy, opts);
  };
  const hr = (yy: number, x0 = M, x1 = right, thickness = 0.6, color = LINE) =>
    page.drawLine({ start: { x: x0, y: yy }, end: { x: x1, y: yy }, thickness, color });

  const drawPageFooter = () => {
    hr(62, M, right, 0.6);
    text("Bringing international tastes to the States", M, 50, { size: 7.5, color: MUTED });
    const mid = `${site.email.toLowerCase()}  ·  ${site.phone}`;
    text(mid, (width - f.sans.widthOfTextAtSize(mid, 7.5)) / 2, 50, { size: 7.5, color: MUTED });
    textR(`PAGE ${pageNo}`, right, 50, { size: 7.5, font: f.sansBold, color: MUTED });
  };
  const newPage = () => {
    page = doc.addPage([width, height]);
    page.drawRectangle({ x: 0, y: 0, width, height, color: CREAM });
    pageNo += 1;
    drawPageFooter();
    y = height - M;
  };

  // ── Table geometry ────────────────────────────────────────────────────────
  const skuX = M;
  const descX = M + 60;
  const colQty = 398;
  const colUnit = 474;
  const colAmt = right;

  const drawTableHead = () => {
    drawTracked(page, "SKU", skuX, y, { font: f.sansBold, size: 7.5, color: GOLD });
    drawTracked(page, "DESCRIPTION", descX, y, { font: f.sansBold, size: 7.5, color: GOLD });
    textR("QTY", colQty, y, { size: 7.5, font: f.sansBold, color: GOLD });
    textR("UNIT", colUnit, y, { size: 7.5, font: f.sansBold, color: GOLD });
    textR("AMOUNT", colAmt, y, { size: 7.5, font: f.sansBold, color: GOLD });
    y -= 7;
    hr(y, M, right, 0.8, GOLD);
    y -= 15;
  };

  newPage();

  // ── Letterhead ──────────────────────────────────────────────────────────
  const wordmarkBase = y - 20;
  text(site.name, M, wordmarkBase, { size: 26, font: f.serifBold, color: INK });
  page.drawLine({ start: { x: M, y: wordmarkBase - 9 }, end: { x: M + 206, y: wordmarkBase - 9 }, thickness: 1.6, color: GOLD });
  drawTracked(page, "INTERNATIONAL TASTES, DELIVERED TO THE STATES", M, wordmarkBase - 22, { font: f.sans, size: 7, color: MUTED, tracking: 1.4 });

  // INVOICE + status pill (right)
  const invW = trackedWidth("INVOICE", f.sansBold, 15, 3);
  drawTracked(page, "INVOICE", right - invW, wordmarkBase + 2, { font: f.sansBold, size: 15, color: GOLD, tracking: 3 });
  const pl = pill(inv.statusLabel, inv.totalCents - inv.paidCents, inv.totalCents);
  const plTone = pl.tone === "paid" ? INK : pl.tone === "muted" ? MUTED : GOLD;
  const plText = pl.text;
  const plW = trackedWidth(plText, f.sansBold, 8, 1.2) + 20;
  const plX = right - plW;
  const plY = wordmarkBase - 24;
  page.drawRectangle({ x: plX, y: plY, width: plW, height: 17, color: plTone, borderWidth: 0 });
  drawTracked(page, plText, plX + 10, plY + 5, { font: f.sansBold, size: 8, color: WHITE, tracking: 1.2 });

  y = wordmarkBase - 44;
  hr(y);
  y -= 15;
  text(`${fullAddress}  ·  ${site.phone}  ·  ${site.email}`, M, y, { size: 8, color: MUTED });
  y -= 26;

  // ── Bill-to (left) + meta (right) ─────────────────────────────────────────
  const blockTop = y;
  drawTracked(page, "BILL TO", M, blockTop, { font: f.sansBold, size: 7.5, color: GOLD, tracking: 1.2 });
  let by = blockTop - 17;
  text(inv.billToName, M, by, { size: 13, font: f.serif, color: INK });
  by -= 15;
  for (const line of [inv.billToContact, inv.billToEmail, inv.billToAddress]) {
    if (!line) continue;
    text(line, M, by, { size: 9, color: MUTED });
    by -= 13;
  }

  const metaLabelX = 384;
  const metaRows: [string, string][] = [["Invoice #", inv.number], ["Date", fmtDate(inv.issueDate)]];
  if (inv.dueDate) metaRows.push(["Due date", fmtDate(inv.dueDate)]);
  if (inv.terms) metaRows.push(["Terms", inv.terms]);
  if (inv.salesRep) metaRows.push(["Sales rep", inv.salesRep]);
  let my = blockTop;
  for (const [k, v] of metaRows) {
    text(k, metaLabelX, my, { size: 8.5, color: MUTED });
    textR(v, right, my, { size: 9, font: f.sansBold, color: INK });
    my -= 15;
  }

  y = Math.min(by, my) - 20;

  // ── Line items ────────────────────────────────────────────────────────────
  drawTableHead();
  const descMax = colQty - 16 - descX;
  for (const l of inv.lines) {
    if (y < CONTENT_BOTTOM + 24) { newPage(); drawTableHead(); }
    const credit = !!l.isCredit;
    const lineColor = credit ? DANGER : INK;
    const skuLabel = l.sku ? l.sku : credit ? "CREDIT" : "";
    if (skuLabel) text(skuLabel, skuX, y, { size: 8, font: f.mono, color: credit ? DANGER : MUTED });
    let desc = sanitize(l.description);
    while (desc && f.sans.widthOfTextAtSize(desc, 9.5) > descMax) desc = desc.slice(0, -1);
    if (desc.length < sanitize(l.description).length) desc = desc.replace(/.\s*$/, "") + "…";
    text(desc, descX, y, { size: 9.5, color: lineColor });
    if (!credit) {
      textR(String(l.quantity), colQty, y, { size: 9, color: MUTED });
      textR(formatPrice(l.unitPriceCents), colUnit, y, { size: 9, color: MUTED });
    }
    textR(credit ? `−${formatPrice(Math.abs(l.lineTotalCents))}` : formatPrice(l.lineTotalCents), colAmt, y, { size: 9.5, font: f.sansBold, color: lineColor });
    y -= 11;
    hr(y);
    y -= 13;
  }

  // ── Totals (right) ────────────────────────────────────────────────────────
  const creditsCents = Math.abs(inv.lines.filter((l) => l.isCredit).reduce((s, l) => s + l.lineTotalCents, 0));
  const totalRowsCount = 1 + (inv.discountCents > 0 ? 1 : 0) + (creditsCents > 0 ? 1 : 0) + (inv.shippingCents > 0 ? 1 : 0) + (inv.taxCents > 0 ? 1 : 0) + (inv.paidCents > 0 ? 1 : 0);
  const totalsBlockH = totalRowsCount * 16 + 44;
  if (y - totalsBlockH < CONTENT_BOTTOM) newPage();
  y -= 6;
  const labelX = colUnit - 92;
  const totalRow = (label: string, value: string, color = MUTED, font = f.sans) => {
    text(label, labelX, y, { size: 9.5, color, font });
    textR(value, colAmt, y, { size: 9.5, color, font });
    y -= 16;
  };
  totalRow("Subtotal", formatPrice(inv.subtotalCents));
  if (inv.discountCents > 0) totalRow("Discount", `−${formatPrice(inv.discountCents)}`);
  if (creditsCents > 0) totalRow("Credits", `−${formatPrice(creditsCents)}`, DANGER);
  if (inv.shippingCents > 0) totalRow("Delivery", formatPrice(inv.shippingCents));
  if (inv.taxCents > 0) totalRow("Tax", formatPrice(inv.taxCents));
  if (inv.paidCents > 0) totalRow("Paid", `−${formatPrice(inv.paidCents)}`);
  y -= 2;
  hr(y + 8, labelX, colAmt, 0.9, GOLD);
  const balance = inv.totalCents - inv.paidCents;
  drawTracked(page, "BALANCE DUE", labelX, y - 8, { font: f.sansBold, size: 9, color: GOLD, tracking: 1 });
  textR(formatPrice(Math.max(balance, 0)), colAmt, y - 14, { size: 21, font: f.serif, color: INK });
  y -= 34;

  // ── Notes ─────────────────────────────────────────────────────────────────
  if (inv.notes) {
    const noteLines = wrap(inv.notes, f.sans, 9, right - M);
    if (y - (24 + noteLines.length * 12) < CONTENT_BOTTOM) newPage();
    drawTracked(page, "NOTES", M, y, { font: f.sansBold, size: 7.5, color: GOLD, tracking: 1.2 });
    y -= 15;
    for (const chunk of noteLines) {
      text(chunk, M, y, { size: 9, color: MUTED });
      y -= 12;
    }
    y -= 6;
  }

  // ── Signature (only when signed) ───────────────────────────────────────────
  if (inv.signerName && inv.signedAt) {
    if (y - 60 < CONTENT_BOTTOM) newPage();
    y -= 18;
    const lineY = y;
    hr(lineY, M, 250, 0.8);
    text("Signature", M, lineY - 12, { size: 8, font: f.sansBold, color: MUTED });
    hr(lineY, 312, right, 0.8);
    text("Date", 312, lineY - 12, { size: 8, font: f.sansBold, color: MUTED });
    let placed = false;
    const d = inv.signatureData;
    if (d && d.startsWith("data:image")) {
      try {
        const img = d.includes("image/png") ? await doc.embedPng(d) : await doc.embedJpg(d);
        const scale = Math.min(180 / img.width, 46 / img.height, 1);
        page.drawImage(img, { x: M + 2, y: lineY + 4, width: img.width * scale, height: img.height * scale });
        placed = true;
      } catch { /* fall back to typed name */ }
    }
    if (!placed) text(inv.signerName, M + 4, lineY + 8, { size: 15, font: f.serif, color: INK });
    text(fmtDate(inv.signedAt), 316, lineY + 8, { size: 10, color: INK });
    y = lineY - 26;
    text(`Accepted electronically by ${inv.signerName} on ${fmtDate(inv.signedAt)}.`, M, y, { size: 8, color: MUTED });
    y -= 14;
  }

  // ── Remit + thank-you (flows after content; keeps together) ────────────────
  if (y - 54 < CONTENT_BOTTOM) newPage();
  y -= 16;
  hr(y + 6);
  text(`Remit to ${site.name}  ·  ${fullAddress}`, M, y - 8, { size: 8, color: MUTED });
  text(`Questions: ${site.phone}  ·  ${site.email}`, M, y - 20, { size: 8, color: MUTED });
  drawTracked(page, "THANK YOU FOR YOUR BUSINESS", M, y - 40, { font: f.serif, size: 11, color: GOLD, tracking: 1.5 });

  return doc.save();
}

function wrap(s: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const words = sanitize(s).split(/\s+/);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const trial = cur ? `${cur} ${w}` : w;
    if (font.widthOfTextAtSize(trial, size) <= maxWidth) cur = trial;
    else { if (cur) lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 6);
}
