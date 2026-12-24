import "server-only";

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

/**
 * Cost model for the OpenAI image "Enhance" feature. We NEVER hardcode a
 * per-photo dollar figure: the real cost of each enhancement is computed from
 * the token `usage` the API returns, using a pricing table (OpenAI gpt-image
 * launch rates by default, overridable). Each enhancement's real cost is
 * recorded so future batch estimates use the historical average.
 *
 * Config + stats live in a small JSON file on the server disk (gitignored),
 * mirroring the API-key vault — no database migration needed.
 */

export type ImgQuality = "low" | "medium" | "high";
export type EnhanceTier = "eco" | "flare" | "sunburst";

// Which model + quality each tier maps to. "eco" is the lower-cost bulk setting.
export const TIER_INFO: Record<EnhanceTier, { model: string; quality: ImgQuality; label: string }> = {
  eco: { model: "gpt-image-2.6-flare", quality: "low", label: "Eco · low cost" },
  flare: { model: "gpt-image-2.6-flare", quality: "medium", label: "Standard" },
  sunburst: { model: "gpt-image-2.6-sunburst", quality: "high", label: "Best quality" },
};

// OpenAI gpt-image launch pricing, USD per 1,000,000 tokens. Editable via the
// stored config (rates). Source: OpenAI gpt-image-1 (text $5 / image-in $10 /
// image-out $40 per 1M tokens).
const DEFAULT_RATES = { textInputPerM: 5, imageInputPerM: 10, imageOutputPerM: 40 };

// Approx tokens for a single 1024×1024 edit, used ONLY for the first estimate
// before any real usage has been recorded. Real cost always comes from the API.
const DEFAULT_OUTPUT_TOKENS: Record<ImgQuality, number> = { low: 272, medium: 1056, high: 4160 };
const EST_TEXT_INPUT_TOKENS = 200; // our clean-up prompt
const EST_IMAGE_INPUT_TOKENS = 300; // the source photo

export interface EnhanceConfig {
  /** Hard cap on total spend for one bulk run, in USD. */
  maxBatchUsd: number;
  /** Default quality tier for bulk "Enhance all". */
  bulkQuality: EnhanceTier;
}

interface TierStat { samples: number; totalUsd: number; totalInputTokens: number; totalOutputTokens: number }
type Rates = typeof DEFAULT_RATES;
interface CostStore { config: EnhanceConfig; stats: Record<string, TierStat>; rates?: Partial<Rates> }

const DEFAULT_CONFIG: EnhanceConfig = { maxBatchUsd: 25, bulkQuality: "flare" };

export interface ImageUsage {
  input_tokens?: number;
  output_tokens?: number;
  total_tokens?: number;
  input_tokens_details?: { text_tokens?: number; image_tokens?: number };
}

function storePath(): string {
  return process.env.ENHANCE_COST_PATH || join(process.cwd(), ".data", "enhance-cost.json");
}

function read(): CostStore {
  try {
    const s = JSON.parse(readFileSync(storePath(), "utf8")) as Partial<CostStore>;
    return { config: { ...DEFAULT_CONFIG, ...(s.config ?? {}) }, stats: s.stats ?? {}, rates: s.rates };
  } catch {
    return { config: { ...DEFAULT_CONFIG }, stats: {} };
  }
}

function write(s: CostStore): void {
  const p = storePath();
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, JSON.stringify(s, null, 2));
}

function rates(): Rates {
  return { ...DEFAULT_RATES, ...(read().rates ?? {}) };
}

/** Real USD cost of one enhancement from the API's token usage. */
export function costFromUsage(u: ImageUsage | null | undefined): number {
  if (!u) return 0;
  const r = rates();
  const textIn = u.input_tokens_details?.text_tokens ?? u.input_tokens ?? 0;
  const imageIn = u.input_tokens_details?.image_tokens ?? 0;
  const out = u.output_tokens ?? 0;
  return (textIn * r.textInputPerM + imageIn * r.imageInputPerM + out * r.imageOutputPerM) / 1_000_000;
}

/** Record a completed enhancement's real usage + cost against its tier. */
export function recordCost(tier: EnhanceTier, u: ImageUsage | null | undefined, usd: number): void {
  const s = read();
  const st = s.stats[tier] ?? { samples: 0, totalUsd: 0, totalInputTokens: 0, totalOutputTokens: 0 };
  st.samples += 1;
  st.totalUsd += usd;
  st.totalInputTokens += u?.input_tokens ?? 0;
  st.totalOutputTokens += u?.output_tokens ?? 0;
  s.stats[tier] = st;
  write(s);
}

/** Best per-photo estimate for a tier: historical average if we have data, else
 *  a pricing-table estimate. */
export function estimatePerPhotoUsd(tier: EnhanceTier): { usd: number; source: "history" | "estimate"; samples: number } {
  const s = read();
  const st = s.stats[tier];
  if (st && st.samples > 0) return { usd: st.totalUsd / st.samples, source: "history", samples: st.samples };
  const r = rates();
  const out = DEFAULT_OUTPUT_TOKENS[TIER_INFO[tier].quality];
  const usd = (EST_TEXT_INPUT_TOKENS * r.textInputPerM + EST_IMAGE_INPUT_TOKENS * r.imageInputPerM + out * r.imageOutputPerM) / 1_000_000;
  return { usd, source: "estimate", samples: 0 };
}

export function getConfig(): EnhanceConfig {
  return read().config;
}

export function setConfig(partial: Partial<EnhanceConfig>): EnhanceConfig {
  const s = read();
  if (typeof partial.maxBatchUsd === "number" && isFinite(partial.maxBatchUsd) && partial.maxBatchUsd >= 0) {
    s.config.maxBatchUsd = Math.min(partial.maxBatchUsd, 10000);
  }
  if (partial.bulkQuality && TIER_INFO[partial.bulkQuality]) s.config.bulkQuality = partial.bulkQuality;
  write(s);
  return s.config;
}
