import { NextResponse } from "next/server";

import { requireAdmin } from "@/lib/auth";
import { requirePrisma } from "@/lib/db";

// Saves an ACCEPTED enhanced image (produced client-side via the Add Product
// enhancer /admin/products/enhance) as a new pending review photo under the same
// product. JSON POST { productId, sourceUrl, image (data URL or base64),
// fromMediaUrl }. Admin-only. Nothing goes live — it joins the review queue.

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    await requireAdmin();
  } catch {
    return NextResponse.json({ ok: false, error: "auth" }, { status: 401 });
  }

  let body: { productId?: string; sourceUrl?: string; image?: string; fromMediaUrl?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "bad-json" }, { status: 400 });
  }

  const { productId, sourceUrl, image, fromMediaUrl } = body;
  if (!productId || !image) return NextResponse.json({ ok: false, error: "missing-fields" }, { status: 400 });

  const b64 = image.includes(",") ? image.slice(image.indexOf(",") + 1) : image;
  let bytes: Buffer;
  try {
    bytes = Buffer.from(b64, "base64");
  } catch {
    return NextResponse.json({ ok: false, error: "bad-image" }, { status: 400 });
  }
  if (bytes.length < 100) return NextResponse.json({ ok: false, error: "empty-image" }, { status: 400 });

  const prisma = requirePrisma();
  try {
    const product = await prisma.product.findUnique({ where: { id: productId }, select: { id: true } });
    if (!product) return NextResponse.json({ ok: false, error: "no-product" }, { status: 404 });

    // Guard against stacking: an accepted enhancement REPLACES any prior pending
    // enhanced copy for this product, so re-running never piles up duplicates.
    const priorEnhanced = await prisma.pendingProductPhoto.findMany({
      where: { productId, status: "pending", note: { startsWith: "AI-enhanced" } },
      select: { id: true, mediaUrl: true },
    });
    for (const old of priorEnhanced) {
      await prisma.pendingProductPhoto.update({ where: { id: old.id }, data: { status: "rejected", reviewedAt: new Date() } });
      if (old.mediaUrl.startsWith("/media/")) {
        await prisma.mediaAsset.delete({ where: { id: old.mediaUrl.slice("/media/".length) } }).catch(() => {});
      }
    }

    const asset = await prisma.mediaAsset.create({
      data: { contentType: "image/png", data: Uint8Array.from(bytes) },
      select: { id: true },
    });
    await prisma.pendingProductPhoto.create({
      data: {
        productId,
        mediaUrl: `/media/${asset.id}`,
        sourceUrl: sourceUrl || fromMediaUrl || "ai-enhanced",
        confidence: "high",
        status: "pending",
        note: `AI-enhanced (gpt-image)${fromMediaUrl ? ` from ${fromMediaUrl}` : ""}. Verified against the original.`,
      },
    });
    return NextResponse.json({ ok: true, mediaUrl: `/media/${asset.id}` });
  } catch (err) {
    console.error("[photo-review] save-enhanced failed", err);
    return NextResponse.json({ ok: false, error: "save-failed" }, { status: 500 });
  }
}
