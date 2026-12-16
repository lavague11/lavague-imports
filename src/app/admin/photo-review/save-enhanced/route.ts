import { NextResponse } from "next/server";

import { requireAdmin } from "@/lib/auth";
import { requirePrisma } from "@/lib/db";

// Replace a pending review photo's image IN PLACE with its accepted enhanced
// version (produced client-side via the Add Product enhancer). This updates the
// SAME pending row — it never creates a second listing — so a product always has
// exactly one review card. JSON POST { pendingId, image (data URL or base64) }.
// Admin-only. Nothing goes live.

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    await requireAdmin();
  } catch {
    return NextResponse.json({ ok: false, error: "auth" }, { status: 401 });
  }

  let body: { pendingId?: string; image?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "bad-json" }, { status: 400 });
  }
  const { pendingId, image } = body;
  if (!pendingId || !image) return NextResponse.json({ ok: false, error: "missing-fields" }, { status: 400 });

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
    const pending = await prisma.pendingProductPhoto.findUnique({ where: { id: pendingId }, select: { id: true, mediaUrl: true, status: true } });
    if (!pending || pending.status !== "pending") return NextResponse.json({ ok: false, error: "not-pending" }, { status: 404 });

    const oldAssetId = pending.mediaUrl.startsWith("/media/") ? pending.mediaUrl.slice("/media/".length) : null;
    const asset = await prisma.mediaAsset.create({ data: { contentType: "image/png", data: Uint8Array.from(bytes) }, select: { id: true } });

    await prisma.pendingProductPhoto.update({
      where: { id: pendingId },
      data: { mediaUrl: `/media/${asset.id}`, confidence: "high", width: null, height: null, note: "AI-enhanced (gpt-image) — cleaned & upscaled in place." },
    });
    // Drop the pre-enhancement image; the row now points at the enhanced copy.
    if (oldAssetId) await prisma.mediaAsset.delete({ where: { id: oldAssetId } }).catch(() => {});

    return NextResponse.json({ ok: true, mediaUrl: `/media/${asset.id}` });
  } catch (err) {
    console.error("[photo-review] replace-in-place failed", err);
    return NextResponse.json({ ok: false, error: "save-failed" }, { status: 500 });
  }
}
