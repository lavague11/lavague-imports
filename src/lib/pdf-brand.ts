import { readFile } from "node:fs/promises";
import { join } from "node:path";

import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";

/**
 * Shared visual identity for La Vague Imports PDFs (invoice + catalog), so both
 * documents read as one brand: warm cream paper, a Playfair Display wordmark,
 * Inter for body/labels, a gold accent, and a monospace SKU column.
 *
 * Fonts are the same Playfair Display + Inter the web app uses (next/font),
 * bundled as TTFs under public/fonts and embedded with fontkit. If a font file
 * can't be read for any reason, we fall back to the PDF standard fonts so a
 * document still renders rather than 500-ing.
 */

// ── Palette ────────────────────────────────────────────────────────────────
export const CREAM = rgb(0.98, 0.972, 0.945); // page paper
export const CARD = rgb(1, 1, 1);
export const INK = rgb(0.227, 0.22, 0.165); // primary text + wordmark (dark olive-brown)
export const OLIVE = rgb(0.251, 0.267, 0.168); // deep olive (headings on catalog)
export const GOLD = rgb(0.659, 0.522, 0.267); // accent: title word, rules, pill, totals
export const GOLD_SOFT = rgb(0.82, 0.73, 0.55);
export const MUTED = rgb(0.545, 0.537, 0.478); // secondary text / labels
export const LINE = rgb(0.886, 0.871, 0.824); // hairline rules
export const DANGER = rgb(0.69, 0.278, 0.169); // credits / unpaid (terracotta)
export const WHITE = rgb(1, 1, 1);

export interface BrandFonts {
  /** Playfair Display SemiBold — titles, section names, the big total. */
  serif: PDFFont;
  /** Playfair Display Bold — the wordmark. */
  serifBold: PDFFont;
  /** Inter Regular — body, addresses, meta values. */
  sans: PDFFont;
  /** Inter Medium — table cells, emphasis. */
  sansMed: PDFFont;
  /** Inter SemiBold — labels, column heads, amounts, the status pill. */
  sansBold: PDFFont;
  /** Courier — monospace SKU column. */
  mono: PDFFont;
  /** True when the real brand TTFs were embedded (false = standard-font fallback). */
  branded: boolean;
}

const FONT_DIR = join(process.cwd(), "public", "fonts");

async function tryRead(name: string): Promise<Buffer | null> {
  try {
    return await readFile(join(FONT_DIR, name));
  } catch {
    return null;
  }
}

/**
 * Embeds the brand fonts into `doc`. Call once per document. Always resolves —
 * on any failure it returns the PDF standard fonts so the PDF still builds.
 */
export async function loadBrandFonts(doc: PDFDocument): Promise<BrandFonts> {
  const mono = await doc.embedFont(StandardFonts.Courier);
  try {
    const [pfBold, pfSemi, interReg, interMed, interSemi] = await Promise.all([
      tryRead("Playfair-Bold.ttf"),
      tryRead("Playfair-SemiBold.ttf"),
      tryRead("Inter-Regular.ttf"),
      tryRead("Inter-Medium.ttf"),
      tryRead("Inter-SemiBold.ttf"),
    ]);
    if (!pfBold || !pfSemi || !interReg || !interMed || !interSemi) throw new Error("font file missing");
    doc.registerFontkit(fontkit);
    const opts = { subset: true } as const;
    const [serifBold, serif, sans, sansMed, sansBold] = await Promise.all([
      doc.embedFont(pfBold, opts),
      doc.embedFont(pfSemi, opts),
      doc.embedFont(interReg, opts),
      doc.embedFont(interMed, opts),
      doc.embedFont(interSemi, opts),
    ]);
    return { serif, serifBold, sans, sansMed, sansBold, mono, branded: true };
  } catch {
    // Standard-font fallback (Times/Helvetica/Courier) — still on-brand enough.
    const [serifBold, serif, sans, sansBold] = await Promise.all([
      doc.embedFont(StandardFonts.TimesRomanBold),
      doc.embedFont(StandardFonts.TimesRoman),
      doc.embedFont(StandardFonts.Helvetica),
      doc.embedFont(StandardFonts.HelveticaBold),
    ]);
    return { serif, serifBold, sans, sansMed: sans, sansBold, mono, branded: false };
  }
}

/**
 * Map typography to glyphs the bundled fonts carry (broad Latin + common
 * symbols), and drop anything outside that (e.g. Arabic) so a stray glyph can't
 * break encoding. Keeps é/ç/ñ etc. which the fonts do include.
 */
export function sanitize(s: string): string {
  return (s ?? "")
    .replace(/\u2212/g, "-") // minus sign → hyphen
    .replace(/[\u2010-\u2015]/g, "-")
    .replace(/[\u2018\u2019\u201B]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/[\u00A0\u2007\u202F]/g, " ")
    // keep printable Latin-1 + a few punctuation marks we rely on (· × – —)
    .replace(/[^\x20-\x7E\u00A1-\u024F\u00B7\u00D7\u2013\u2014]/g, "");
}

/** Letter-spaced uppercase, drawn manually (pdf-lib has no tracking). Returns
 *  the total width drawn so callers can lay out around it. */
export function drawTracked(
  page: import("pdf-lib").PDFPage,
  s: string,
  x: number,
  y: number,
  opts: { font: PDFFont; size: number; color: ReturnType<typeof rgb>; tracking?: number },
): number {
  const tracking = opts.tracking ?? opts.size * 0.14;
  let cx = x;
  for (const ch of sanitize(s)) {
    page.drawText(ch, { x: cx, y, size: opts.size, font: opts.font, color: opts.color });
    cx += opts.font.widthOfTextAtSize(ch, opts.size) + tracking;
  }
  return cx - tracking - x;
}

/** Width of a tracked string (to right-align or center it). */
export function trackedWidth(s: string, font: PDFFont, size: number, tracking?: number): number {
  const t = tracking ?? size * 0.14;
  const str = sanitize(s);
  if (!str.length) return 0;
  let w = 0;
  for (const ch of str) w += font.widthOfTextAtSize(ch, size) + t;
  return w - t;
}
