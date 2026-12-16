import { NextResponse } from "next/server";

import OpenAI, { toFile } from "openai";

import { requireAdmin } from "@/lib/auth";
import { requirePrisma } from "@/lib/db";
import { getKey } from "@/lib/vault";

// Enhance a pending review photo (#8) by reusing the SAME gpt-image clean-up the
// Add Product screen uses (src/app/admin/products/enhance). Reads the pending
// photo's stored bytes, runs the image edit, stores the result as a NEW
// MediaAsset, and adds an ENHANCED sibling PendingProductPhoto so the admin can
// compare it against the original before approving either. Nothing goes live.
//
// Full-page POST → 303 (Hostinger-safe). Admin-only.

export const runtime = "nodejs";
export const maxDuration = 120;

// Same base prompt as the Add Product enhancer; the extra line pins resolution,
// background and the no-change rule the user asked for.
const PROMPT =
  "Professional e-commerce product photo, clean pure-white studio background, soft even lighting, sharp focus, product centered and filling the frame. Upscale to high resolution. Do NOT change the product itself: keep the label, text, logo, brand, colors, flavor, weight and shape exactly as they are. Do not add or remove any packaging element.";

function redirectTo(path: string) {
  return new NextResponse(null, { status: 303, headers: { Location: path } });
}

export async function POST(request: Request) {
  try {
    await requireAdmin();
  } catch {
    return redirectTo("/admin/login");
  }

  const apiKey = getKey("OPENAI_API_KEY") || process.env.OPENAI_API_KEY;
  if (!apiKey) return redirectTo("/admin/photo-review?error=no-openai");

  const form = await request.formData();
  const id = String(form.get("id") ?? "");
  if (!id) return redirectTo("/admin/photo-review?error=1");

  const prisma = requirePrisma();

  try {
    const pending = await prisma.pendingProductPhoto.findUnique({
      where: { id },
      select: { id: true, productId: true, mediaUrl: true, sourceUrl: true, note: true, status: true },
    });
    if (!pending || pending.status !== "pending" || !pending.mediaUrl.startsWith("/media/")) {
      return redirectTo("/admin/photo-review?error=1");
    }

    const assetId = pending.mediaUrl.slice("/media/".length);
    const asset = await prisma.mediaAsset.findUnique({ where: { id: assetId }, select: { data: true, contentType: true } });
    if (!asset) return redirectTo("/admin/photo-review?error=1");

    const client = new OpenAI({ apiKey });
    const image = await toFile(Buffer.from(asset.data), "product.png", { type: asset.contentType || "image/png" });
    const result = await client.images.edit({ model: "gpt-image-2.6-sunburst", image, prompt: PROMPT, quality: "high" });
    const b64 = result.data?.[0]?.b64_json;
    if (!b64) return redirectTo("/admin/photo-review?error=enhance-failed");

    const bytes = Buffer.from(b64, "base64");
    const newAsset = await prisma.mediaAsset.create({
      data: { contentType: "image/png", data: Uint8Array.from(bytes) },
      select: { id: true },
    });
    await prisma.pendingProductPhoto.create({
      data: {
        productId: pending.productId,
        mediaUrl: `/media/${newAsset.id}`,
        sourceUrl: pending.sourceUrl,
        confidence: "high",
        status: "pending",
        note: `AI-enhanced (gpt-image) from ${pending.mediaUrl}. Verify against the original before approving.`,
      },
    });
  } catch (err) {
    console.error("[photo-review] enhance failed", err);
    return redirectTo("/admin/photo-review?error=enhance-failed");
  }

  return redirectTo("/admin/photo-review?enhanced=1");
}
