import { NextResponse } from "next/server";

import OpenAI, { toFile } from "openai";

import { requireAdmin } from "@/lib/auth";
import { costFromUsage, recordCost, TIER_INFO, type EnhanceTier, type ImageUsage } from "@/lib/image-cost";
import { getKey } from "@/lib/vault";

export const runtime = "nodejs";
export const maxDuration = 120; // image edits can take a while at high quality

// Three-tier product-photo clean-up with OpenAI's image models. Admin-only.
//  - tier "eco"      → gpt-image-2.6-flare, quality low    (cheapest, for bulk)
//  - tier "flare"    → gpt-image-2.6-flare, quality medium (quick clean-up)
//  - tier "sunburst" → gpt-image-2.6-sunburst, quality high (uses the user's feedback)
// mode "clean" (default) puts the product on a clean white studio background;
// mode "transparent" cuts the product out onto a fully transparent PNG (for
// low-quality photos/PNGs with ugly backgrounds).
// Always edits the ORIGINAL photo the client sends; the client keeps the original
// file and only swaps it in on "Keep". Returns the result as a base64 data URL,
// plus the REAL token usage and computed cost (also recorded for future estimates).

const BASE_PROMPT =
  "Professional e-commerce product photo on a clean pure-white studio background, soft even lighting, sharp focus. FIRST, straighten the product: rotate it so it stands perfectly upright and vertical, centered, front face squarely to the camera, with the label horizontal and centered — correct any tilt, lean, rotation, perspective or skew so nothing looks crooked. Then present it as a pristine, undamaged retail sample: flatten and align the label and smooth away any dents, bends, creases, wrinkles, scratches, peeling, glare or packaging damage. Keep the brand, label artwork, every word of text (including Arabic and French), the logo, colors, flavor and net weight EXACTLY as they are — do not add, remove, translate or restyle any text or design element, and do not change the product, its size or packaging type.";

const TRANSPARENT_PROMPT =
  "Cut this product out onto a FULLY TRANSPARENT background. Remove the entire original background completely — every surface, backdrop, shadow, reflection and surrounding object — leaving only the product itself with clean, precise, anti-aliased edges and no white or colored halo. FIRST, straighten the product: rotate it so it stands perfectly upright and vertical, centered, front face squarely to the camera, with the label horizontal — correct any tilt, lean, rotation, perspective or skew. Then present it as a pristine, undamaged retail sample: smooth away any dents, bends, creases, scratches, peeling, glare or packaging damage. Keep the brand, label artwork, every word of text (including Arabic and French), the logo, colors, flavor and net weight EXACTLY as they are — do not add, remove, translate or restyle any text or design element, and do not change the product, its size or packaging type. Output a transparent PNG showing only the product.";

export async function POST(request: Request) {
  try {
    await requireAdmin();
  } catch {
    return NextResponse.json({ error: "auth" }, { status: 401 });
  }

  const apiKey = getKey("OPENAI_API_KEY") || process.env.OPENAI_API_KEY;
  if (!apiKey) return NextResponse.json({ configured: false });

  const fd = await request.formData();
  const file = fd.get("image");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "no-image" }, { status: 400 });
  }
  if (file.size > 20 * 1024 * 1024) {
    return NextResponse.json({ configured: true, error: "too-large" });
  }

  const tierRaw = String(fd.get("tier") ?? "flare");
  const tier: EnhanceTier = tierRaw === "sunburst" ? "sunburst" : tierRaw === "eco" ? "eco" : "flare";
  const feedback = String(fd.get("feedback") ?? "").trim().slice(0, 600);
  const mode = String(fd.get("mode") ?? "clean") === "transparent" ? "transparent" : "clean";

  const { model, quality } = TIER_INFO[tier];
  const prompt =
    mode === "transparent"
      ? TRANSPARENT_PROMPT
      : tier === "sunburst" && feedback
        ? `${BASE_PROMPT} Fix this specifically: ${feedback}`
        : BASE_PROMPT;

  try {
    const client = new OpenAI({ apiKey });
    const image = await toFile(Buffer.from(await file.arrayBuffer()), "product.png", {
      type: file.type || "image/png",
    });
    const result = await client.images.edit({
      model,
      image,
      prompt,
      quality,
      // Transparent cut-out needs a PNG with a real alpha channel.
      ...(mode === "transparent" ? { background: "transparent" as const, output_format: "png" as const } : {}),
    });
    const b64 = result.data?.[0]?.b64_json;
    if (!b64) return NextResponse.json({ configured: true, error: "failed" });
    const usage = (result as unknown as { usage?: ImageUsage }).usage ?? null;
    const costUsd = costFromUsage(usage);
    try { recordCost(tier, usage, costUsd); } catch { /* cost logging is best-effort */ }
    return NextResponse.json({ configured: true, image: `data:image/png;base64,${b64}`, tier, quality, mode, usage, costUsd });
  } catch (error) {
    console.error("[products] enhance failed", error);
    return NextResponse.json({ configured: true, error: "failed" });
  }
}
