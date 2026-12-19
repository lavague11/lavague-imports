"use client";

import { useState } from "react";

// A single pending review photo = ONE listing with Approve / Decline. The
// Enhance action runs the Add Product gpt-image enhancer on this photo, previews
// the result IN PLACE (enhanced image swapped in, with a small "before" inset),
// and on Keep REPLACES this same listing's image — it never creates a second
// card. Undo reverts; errors are shown. Nothing goes live here.

type Conf = "high" | "medium" | "low" | string;

const CONF_BADGE: Record<string, string> = {
  high: "bg-emerald-100 text-emerald-700",
  medium: "bg-amber-100 text-amber-800",
  low: "bg-red-100 text-red-700",
};

export interface PhotoTileProps {
  id: string;
  productName: string;
  mediaUrl: string;
  sourceUrl: string;
  confidence: Conf;
  width: number | null;
  height: number | null;
  note: string | null;
  sku: string | null;
  isEnhanced: boolean;
}

type Phase = "idle" | "loading" | "preview" | "saving" | "error";

export function PhotoTile(props: PhotoTileProps) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [enhanced, setEnhanced] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const busy = phase === "loading" || phase === "saving";

  async function runEnhance() {
    setPhase("loading");
    setError(null);
    try {
      const imgRes = await fetch(props.mediaUrl);
      if (!imgRes.ok) throw new Error(`Could not load the source image (${imgRes.status}).`);
      const blob = await imgRes.blob();
      const fd = new FormData();
      fd.append("image", new File([blob], "product.png", { type: blob.type || "image/png" }));
      fd.append("tier", "sunburst");
      fd.append("feedback", "Upscale to at least 1024px, pure white background, sharp focus. FIRST straighten the product so it stands perfectly upright and vertical, centered, front face square to the camera, label horizontal — correct any tilt, lean or skew. Then smooth out any dents, bends, creases, scratches, glare or damage so it looks like a pristine retail sample. Keep the brand, Arabic and French text, colors, flavor and weight EXACTLY as they are — do not invent, translate or restyle any text or packaging.");
      const res = await fetch("/admin/products/enhance", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({ error: "bad-response" }));
      if (data?.configured === false) throw new Error("OpenAI key is not configured in the vault.");
      if (!data?.image) throw new Error(data?.error === "too-large" ? "Image too large to enhance (max 20 MB)." : "Enhancement failed — try again.");
      setEnhanced(data.image as string);
      setPhase("preview");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Enhancement failed.");
      setPhase("error");
    }
  }

  async function keep() {
    if (!enhanced) return;
    setPhase("saving");
    setError(null);
    try {
      const res = await fetch("/admin/photo-review/save-enhanced", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pendingId: props.id, image: enhanced }),
      });
      const data = await res.json().catch(() => ({ ok: false, error: "bad-response" }));
      if (!data?.ok) throw new Error(data?.error || "Could not save.");
      window.location.assign("/admin/photo-review?enhanced=1");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed.");
      setPhase("error");
    }
  }

  const shownImage = phase === "preview" && enhanced ? enhanced : props.mediaUrl;

  return (
    <div className="flex flex-col overflow-hidden rounded-lg border border-olive-100 bg-white">
      <div className="relative flex h-44 items-center justify-center border-b border-olive-50 bg-olive-50/40 p-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={shownImage} alt={props.productName} className="max-h-40 max-w-full object-contain" />
        <span className="absolute left-1.5 top-1.5 rounded-full bg-black/55 px-1.5 py-0.5 text-[10px] font-medium text-white">
          {phase === "preview" ? "enhanced" : props.width ? `${props.width}×${props.height ?? "?"}` : "photo"}
        </span>
        {props.isEnhanced && phase !== "preview" ? (
          <span className="absolute right-1.5 top-1.5 rounded-full bg-indigo-600 px-1.5 py-0.5 text-[10px] font-medium text-white">✨</span>
        ) : null}
        {/* small "before" inset while previewing */}
        {phase === "preview" ? (
          <div className="absolute bottom-1.5 right-1.5 rounded border border-white bg-white shadow">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={props.mediaUrl} alt="before" className="h-12 w-12 object-contain" />
            <span className="block bg-black/55 text-center text-[8px] text-white">before</span>
          </div>
        ) : null}
        {busy ? (
          <div className="absolute inset-0 flex items-center justify-center gap-2 bg-white/75 text-xs font-medium text-indigo-700">
            <Spinner /> {phase === "loading" ? "Enhancing…" : "Saving…"}
          </div>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col gap-2 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-xs text-olive-500">SKU {props.sku ?? "—"}</span>
          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${CONF_BADGE[props.confidence] ?? "bg-olive-100 text-olive-600"}`}>{props.confidence}</span>
        </div>
        <a href={props.sourceUrl} target="_blank" rel="noreferrer" className="truncate text-[11px] text-olive-600 underline underline-offset-2 hover:text-olive-900">
          {safeHost(props.sourceUrl)} ↗
        </a>
        {props.note && phase !== "preview" ? <p className="line-clamp-2 text-[11px] text-amber-700" title={props.note}>{props.note}</p> : null}
        {phase === "error" ? <p className="text-[11px] text-red-700">{error} <button onClick={runEnhance} className="font-medium underline">Retry</button></p> : null}

        <div className="mt-auto flex flex-col gap-1.5 pt-1">
          {phase === "preview" ? (
            <div className="flex flex-col gap-1">
              <p className="text-center text-[10px] text-indigo-700">Enhanced preview — accept to replace, decline to keep the original.</p>
              <div className="flex gap-1.5">
                <button onClick={keep} className="flex-1 rounded-md bg-indigo-700 px-2 py-1.5 text-xs font-medium text-white hover:bg-indigo-800">Accept</button>
                <button onClick={() => { setPhase("idle"); setEnhanced(null); }} className="flex-1 rounded-md border border-olive-300 px-2 py-1.5 text-xs font-medium text-olive-600 hover:bg-olive-50">Decline</button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex gap-1.5">
                <form action="/admin/photo-review/apply" method="post" className="flex-1">
                  <input type="hidden" name="id" value={props.id} />
                  <input type="hidden" name="action" value="approve" />
                  <button disabled={busy} className="w-full rounded-md bg-emerald-700 px-2 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50">Approve</button>
                </form>
                <form action="/admin/photo-review/apply" method="post" className="flex-1">
                  <input type="hidden" name="id" value={props.id} />
                  <input type="hidden" name="action" value="reject" />
                  <button disabled={busy} className="w-full rounded-md border border-olive-300 px-2 py-1.5 text-xs font-medium text-olive-700 hover:bg-olive-50 disabled:opacity-50">Decline</button>
                </form>
              </div>
              {phase === "idle" ? (
                <button onClick={runEnhance} className="w-full rounded-md border border-indigo-300 bg-indigo-50 px-2 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100">
                  ✨ Enhance (AI clean-up)
                </button>
              ) : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Spinner() {
  return (
    <svg className="h-4 w-4 animate-spin text-indigo-600" viewBox="0 0 24 24" fill="none">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
    </svg>
  );
}

function safeHost(u: string): string {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return "uploaded";
  }
}
