"use client";

import { useState } from "react";

// A single pending review photo with its Approve / Reject actions and the
// AI Enhance flow. Enhance REUSES the Add Product enhancer (/admin/products/
// enhance): it fetches this photo's stored bytes, sends them through gpt-image,
// shows the original and enhanced side by side with real loading / error state,
// and only saves (as a new pending photo under the SAME product) when you
// Accept. Retry re-runs; Reject discards without saving. Nothing goes live here.

type Conf = "high" | "medium" | "low" | string;

const CONF_BADGE: Record<string, string> = {
  high: "bg-emerald-100 text-emerald-700",
  medium: "bg-amber-100 text-amber-800",
  low: "bg-red-100 text-red-700",
};

export interface PhotoTileProps {
  id: string;
  productId: string;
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
      fd.append(
        "feedback",
        "Upscale to at least 1024px, pure white background, sharp focus. Keep the label, brand, Arabic and French text, colors, flavor and weight EXACTLY as they are. Do not invent or alter any packaging.",
      );
      const res = await fetch("/admin/products/enhance", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({ error: "bad-response" }));
      if (data?.configured === false) throw new Error("OpenAI key is not configured in the vault (Settings → API keys).");
      if (!data?.image) throw new Error(data?.error === "too-large" ? "Image is too large to enhance (max 20 MB)." : "Enhancement failed — the model returned no image. Try again.");
      setEnhanced(data.image as string);
      setPhase("preview");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Enhancement failed.");
      setPhase("error");
    }
  }

  async function accept() {
    if (!enhanced) return;
    setPhase("saving");
    setError(null);
    try {
      const res = await fetch("/admin/photo-review/save-enhanced", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId: props.productId, sourceUrl: props.sourceUrl, image: enhanced, fromMediaUrl: props.mediaUrl }),
      });
      const data = await res.json().catch(() => ({ ok: false, error: "bad-response" }));
      if (!data?.ok) throw new Error(data?.error || "Could not save the enhanced image.");
      window.location.assign("/admin/photo-review?enhanced=1");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed.");
      setPhase("error");
    }
  }

  return (
    <div className="flex flex-col overflow-hidden rounded-lg border border-olive-100 bg-white">
      <div className="relative flex h-44 items-center justify-center border-b border-olive-50 bg-olive-50/40 p-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={props.mediaUrl} alt={props.productName} className="max-h-40 max-w-full object-contain" />
        <span className="absolute left-1.5 top-1.5 rounded-full bg-black/55 px-1.5 py-0.5 text-[10px] font-medium text-white">
          {props.width ? `${props.width}×${props.height ?? "?"}` : "orig"}
        </span>
        {props.isEnhanced ? (
          <span className="absolute right-1.5 top-1.5 rounded-full bg-indigo-600 px-1.5 py-0.5 text-[10px] font-medium text-white">✨ enhanced</span>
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
        {props.note ? <p className="line-clamp-2 text-[11px] text-amber-700" title={props.note}>{props.note}</p> : null}

        {/* Enhance preview / states */}
        {phase === "loading" || phase === "saving" ? (
          <div className="flex items-center gap-2 rounded-md bg-indigo-50 px-2 py-2 text-xs text-indigo-700">
            <Spinner /> {phase === "loading" ? "Enhancing with gpt-image…" : "Saving…"}
          </div>
        ) : null}
        {phase === "error" ? (
          <div className="rounded-md bg-red-50 px-2 py-2 text-[11px] text-red-700">
            {error}
            <button onClick={runEnhance} className="mt-1 block font-medium text-red-800 underline">Retry</button>
          </div>
        ) : null}
        {phase === "preview" && enhanced ? (
          <div className="rounded-md border border-indigo-200 bg-indigo-50/50 p-2">
            <div className="grid grid-cols-2 gap-1.5">
              <figure className="m-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={props.mediaUrl} alt="original" className="h-24 w-full rounded border border-olive-100 bg-white object-contain" />
                <figcaption className="mt-0.5 text-center text-[10px] text-olive-500">Original</figcaption>
              </figure>
              <figure className="m-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={enhanced} alt="enhanced" className="h-24 w-full rounded border border-indigo-300 bg-white object-contain" />
                <figcaption className="mt-0.5 text-center text-[10px] font-medium text-indigo-700">Enhanced</figcaption>
              </figure>
            </div>
            <div className="mt-2 flex gap-1.5">
              <button onClick={accept} className="flex-1 rounded-md bg-emerald-700 px-2 py-1 text-xs font-medium text-white hover:bg-emerald-800">Accept</button>
              <button onClick={runEnhance} className="rounded-md border border-indigo-300 px-2 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100">Retry</button>
              <button onClick={() => { setPhase("idle"); setEnhanced(null); }} className="rounded-md border border-olive-300 px-2 py-1 text-xs font-medium text-olive-600 hover:bg-olive-50">Reject</button>
            </div>
          </div>
        ) : null}

        {/* Primary actions */}
        <div className="mt-auto flex flex-col gap-1.5 pt-1">
          <div className="flex gap-1.5">
            <form action="/admin/photo-review/apply" method="post" className="flex-1">
              <input type="hidden" name="id" value={props.id} />
              <input type="hidden" name="action" value="approve" />
              <button className="w-full rounded-md bg-emerald-700 px-2 py-1.5 text-xs font-medium text-white hover:bg-emerald-800">Approve</button>
            </form>
            <form action="/admin/photo-review/apply" method="post" className="flex-1">
              <input type="hidden" name="id" value={props.id} />
              <input type="hidden" name="action" value="reject" />
              <button className="w-full rounded-md border border-olive-300 px-2 py-1.5 text-xs font-medium text-olive-700 hover:bg-olive-50">Reject</button>
            </form>
          </div>
          {phase === "idle" ? (
            <button onClick={runEnhance} className="w-full rounded-md border border-indigo-300 bg-indigo-50 px-2 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100" title="Clean up & upscale with gpt-image, keeping the label/text/colors; preview before saving">
              ✨ Enhance (AI clean-up)
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function Spinner() {
  return (
    <svg className="h-3.5 w-3.5 animate-spin text-indigo-600" viewBox="0 0 24 24" fill="none">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
    </svg>
  );
}

function safeHost(u: string): string {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return "source";
  }
}
