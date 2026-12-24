import { NextResponse } from "next/server";

import { requireAdmin } from "@/lib/auth";
import { estimatePerPhotoUsd, getConfig, setConfig, TIER_INFO, type EnhanceTier } from "@/lib/image-cost";

// Cost info + settings for bulk "Enhance all". Admin-only.
//  GET  ?tier=eco|flare|sunburst → { perPhotoUsd, source, samples, config }
//  POST { maxBatchUsd?, bulkQuality? } → saves and returns the config
// No enhancement runs here; this never spends money.

export const runtime = "nodejs";

function asTier(v: string | null): EnhanceTier {
  return v && v in TIER_INFO ? (v as EnhanceTier) : getConfig().bulkQuality;
}

export async function GET(request: Request) {
  try {
    await requireAdmin();
  } catch {
    return NextResponse.json({ error: "auth" }, { status: 401 });
  }
  const tier = asTier(new URL(request.url).searchParams.get("tier"));
  const est = estimatePerPhotoUsd(tier);
  return NextResponse.json({
    tier,
    perPhotoUsd: est.usd,
    source: est.source,
    samples: est.samples,
    config: getConfig(),
    tiers: Object.entries(TIER_INFO).map(([key, v]) => ({ key, label: v.label, quality: v.quality })),
  });
}

export async function POST(request: Request) {
  try {
    await requireAdmin();
  } catch {
    return NextResponse.json({ ok: false, error: "auth" }, { status: 401 });
  }
  let body: { maxBatchUsd?: number; bulkQuality?: EnhanceTier };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "bad-json" }, { status: 400 });
  }
  const config = setConfig({ maxBatchUsd: body.maxBatchUsd, bulkQuality: body.bulkQuality });
  return NextResponse.json({ ok: true, config });
}
