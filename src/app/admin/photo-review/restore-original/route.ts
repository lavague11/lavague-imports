import { NextResponse } from "next/server";

import { requireAdmin } from "@/lib/auth";
import { requirePrisma } from "@/lib/db";

// Revert a pending review photo back to its kept original, undoing an AI enhance.
// Sets mediaUrl back to originalMediaUrl, clears originalMediaUrl and the
// "AI-enhanced" note, and drops the now-unused enhanced asset. JSON POST
// { pendingId }. Admin-only. Nothing goes live.

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    await requireAdmin();
  } catch {
    return NextResponse.json({ ok: false, error: "auth" }, { status: 401 });
  }

  let body: { pendingId?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "bad-json" }, { status: 400 });
  }
  const { pendingId } = body;
  if (!pendingId) return NextResponse.json({ ok: false, error: "missing-fields" }, { status: 400 });

  const prisma = requirePrisma();
  try {
    const pending = await prisma.pendingProductPhoto.findUnique({
      where: { id: pendingId },
      select: { id: true, mediaUrl: true, originalMediaUrl: true, status: true },
    });
    if (!pending || pending.status !== "pending") return NextResponse.json({ ok: false, error: "not-pending" }, { status: 404 });
    if (!pending.originalMediaUrl) return NextResponse.json({ ok: false, error: "no-original" }, { status: 400 });

    const enhanced = pending.mediaUrl;
    await prisma.pendingProductPhoto.update({
      where: { id: pendingId },
      data: { mediaUrl: pending.originalMediaUrl, originalMediaUrl: null, note: null },
    });
    // Drop the enhanced asset we just replaced, so assets never accumulate.
    if (enhanced && enhanced.startsWith("/media/")) {
      await prisma.mediaAsset.delete({ where: { id: enhanced.slice("/media/".length) } }).catch(() => {});
    }
    return NextResponse.json({ ok: true, mediaUrl: pending.originalMediaUrl });
  } catch (err) {
    console.error("[photo-review] restore-original failed", err);
    return NextResponse.json({ ok: false, error: "restore-failed" }, { status: 500 });
  }
}
