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
    const pending = await prisma.pendingProductPhoto.findUnique({ where: { id: pendingId }, select: { id: true, mediaUrl: true, originalMediaUrl: true, status: true } });
    if (!pending || pending.status !== "pending") return NextResponse.json({ ok: false, error: "not-pending" }, { status: 404 });

    const asset = await prisma.mediaAsset.create({ data: { contentType: "image/png", data: Uint8Array.from(bytes) }, select: { id: true } });

    // Keep the TRUE original for recovery: the first time we enhance, the current
    // image IS the original; on re-enhance, keep the one already recorded and drop
    // the intermediate enhanced copy so assets never accumulate.
    const trueOriginal = pending.originalMediaUrl ?? pending.mediaUrl;
    const intermediate = pending.originalMediaUrl ? pending.mediaUrl : null;

    await prisma.pendingProductPhoto.update({
      where: { id: pendingId },
      data: { mediaUrl: `/media/${asset.id}`, originalMediaUrl: trueOriginal, confidence: "high", width: null, height: null, note: "AI-enhanced (gpt-image) — cleaned & upscaled in place. Original kept for recovery." },
    });
    if (intermediate && intermediate.startsWith("/media/")) {
      await prisma.mediaAsset.delete({ where: { id: intermediate.slice("/media/".length) } }).catch(() => {});
    }

    return NextResponse.json({ ok: true, mediaUrl: `/media/${asset.id}` });
  } catch (err) {
    console.error("[photo-review] replace-in-place failed", err);
    return NextResponse.json({ ok: false, error: "save-failed" }, { status: 500 });
  }
}
