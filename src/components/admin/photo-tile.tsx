"use client";

import { useEffect, useState, type CSSProperties } from "react";

// A single pending review photo. Enhance runs the gpt-image enhancer and shows a
// side-by-side BEFORE / AFTER preview with a glowing 0→100 bar (~20s). When a
// photo has been enhanced, its ORIGINAL is kept and shown as a selectable
// version: you can view it, re-enhance FROM it, or revert to it. Accept replaces
// the listing's image. Nothing goes live here.

type Conf = "high" | "medium" | "low" | string;

const CONF_BADGE: Record<string, string> = {
  high: "bg-emerald-100 text-emerald-700",
  medium: "bg-amber-100 text-amber-800",
  low: "bg-red-100 text-red-700",
};

// Light grey checkerboard so a transparent PNG reads as transparent, not white.
const CHECKER: CSSProperties = {
  backgroundImage:
    "linear-gradient(45deg,#e2e8f0 25%,transparent 25%),linear-gradient(-45deg,#e2e8f0 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#e2e8f0 75%),linear-gradient(-45deg,transparent 75%,#e2e8f0 75%)",
  backgroundSize: "12px 12px",
  backgroundPosition: "0 0,0 6px,6px -6px,-6px 0",
  backgroundColor: "#fff",
};

export interface PhotoTileProps {
  id: string;
  productName: string;
  mediaUrl: string;
  originalMediaUrl: string | null;
  sourceUrl: string;
  confidence: Conf;
  width: number | null;
  height: number | null;
  note: string | null;
  sku: string | null;
  isEnhanced: boolean;
}

type Phase = "idle" | "loading" | "preview" | "saving" | "error";
type OpMode = "clean" | "transparent";

export function PhotoTile(props: PhotoTileProps) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [enhanced, setEnhanced] = useState<string | null>(null);
  const [cost, setCost] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Which stored version is selected for viewing / enhancing.
  const [view, setView] = useState<"current" | "original">("current");
  const [enhanceSource, setEnhanceSource] = useState<string>(props.mediaUrl);
  // Which operation produced the current preview (changes labels + how we show it).
  const [opMode, setOpMode] = useState<OpMode>("clean");

  const hasVersions = Boolean(props.originalMediaUrl);
  const selectedUrl = view === "original" && props.originalMediaUrl ? props.originalMediaUrl : props.mediaUrl;

  async function runEnhance(sourceUrl: string, mode: OpMode = "clean") {
    setPhase("loading");
    setError(null);
    setEnhanceSource(sourceUrl);
    setOpMode(mode);
    try {
      const imgRes = await fetch(sourceUrl);
      if (!imgRes.ok) throw new Error(`Could not load the source image (${imgRes.status}).`);
      const blob = await imgRes.blob();
      const fd = new FormData();
      fd.append("image", new File([blob], "product.png", { type: blob.type || "image/png" }));
      fd.append("tier", "sunburst");
      fd.append("mode", mode);
      if (mode === "clean") {
        fd.append("feedback", "Upscale to at least 1024px, pure white background, sharp focus. FIRST straighten the product so it stands perfectly upright and vertical, centered, front face square to the camera, label horizontal — correct any tilt, lean or skew. Then smooth out any dents, bends, creases, scratches, glare or damage so it looks like a pristine retail sample. Keep the brand, Arabic and French text, colors, flavor and weight EXACTLY as they are — do not invent, translate or restyle any text or packaging.");
      }
      const res = await fetch("/admin/products/enhance", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({ error: "bad-response" }));
      if (data?.configured === false) throw new Error("OpenAI key is not configured in the vault.");
      if (!data?.image) throw new Error(data?.error === "too-large" ? "Image too large to enhance (max 20 MB)." : `${mode === "transparent" ? "Background removal" : "Enhancement"} failed — try again.`);
      setEnhanced(data.image as string);
      setCost(typeof data.costUsd === "number" ? data.costUsd : null);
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

  async function revert() {
    setPhase("saving");
    setError(null);
    try {
      const res = await fetch("/admin/photo-review/restore-original", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pendingId: props.id }),
      });
      const data = await res.json().catch(() => ({ ok: false, error: "bad-response" }));
      if (!data?.ok) throw new Error(data?.error || "Could not revert.");
      window.location.assign("/admin/photo-review?done=1");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Revert failed.");
      setPhase("error");
    }
  }

  const isPreview = phase === "preview" && !!enhanced;

  return (
    <div className="flex flex-col overflow-hidden rounded-lg border border-olive-100 bg-white">
      <div className="relative flex h-44 items-center justify-center border-b border-olive-50 bg-olive-50/40 p-2">
        {isPreview ? (
          <div className="flex h-full w-full items-stretch gap-1.5">
            <figure className="relative flex flex-1 items-center justify-center rounded border border-olive-100 bg-white p-1">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={enhanceSource} alt="before" className="max-h-full max-w-full object-contain opacity-90" />
              <figcaption className="absolute bottom-0 left-0 right-0 bg-black/55 text-center text-[9px] font-medium text-white">before</figcaption>
            </figure>
            <figure className="relative flex flex-1 items-center justify-center rounded border-2 border-indigo-300 p-1" style={opMode === "transparent" ? CHECKER : { background: "#fff" }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={enhanced!} alt="after" className="max-h-full max-w-full object-contain" />
              <figcaption className="absolute bottom-0 left-0 right-0 bg-indigo-700/80 text-center text-[9px] font-medium text-white">{opMode === "transparent" ? "transparent ✂️" : "after ✨"}</figcaption>
            </figure>
          </div>
        ) : (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={selectedUrl} alt={props.productName} className="max-h-40 max-w-full object-contain" />
            <span className="absolute left-1.5 top-1.5 rounded-full bg-black/55 px-1.5 py-0.5 text-[10px] font-medium text-white">
              {view === "original" ? "original" : props.width ? `${props.width}×${props.height ?? "?"}` : "photo"}
            </span>
            {props.isEnhanced && view === "current" ? (
              <span className="absolute right-1.5 top-1.5 rounded-full bg-indigo-600 px-1.5 py-0.5 text-[10px] font-medium text-white">✨</span>
            ) : null}
          </>
        )}

        {phase === "loading" ? <EnhanceProgress /> : null}
        {phase === "saving" ? (
          <div className="absolute inset-0 flex items-center justify-center gap-2 bg-white/80 text-xs font-medium text-indigo-700">
            <Spinner /> Saving…
          </div>
        ) : null}
      </div>

      {/* Version strip: only when an original is kept alongside the enhanced copy. */}
      {hasVersions && !isPreview && phase !== "loading" ? (
        <div className="flex items-center gap-1.5 border-b border-olive-50 bg-white px-2 py-1.5">
          <span className="mr-0.5 text-[10px] font-medium uppercase tracking-wide text-olive-400">Versions</span>
          <button
            onClick={() => setView("original")}
            className={`relative h-10 w-10 shrink-0 overflow-hidden rounded border ${view === "original" ? "border-indigo-500 ring-2 ring-indigo-200" : "border-olive-200"}`}
            title="Original"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={props.originalMediaUrl!} alt="original" className="h-full w-full object-contain" />
          </button>
          <button
            onClick={() => setView("current")}
            className={`relative h-10 w-10 shrink-0 overflow-hidden rounded border ${view === "current" ? "border-indigo-500 ring-2 ring-indigo-200" : "border-olive-200"}`}
            title="Enhanced"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={props.mediaUrl} alt="enhanced" className="h-full w-full object-contain" />
            <span className="absolute bottom-0 right-0 bg-indigo-600 px-0.5 text-[8px] text-white">✨</span>
          </button>
        </div>
      ) : null}

      <div className="flex flex-1 flex-col gap-2 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-xs text-olive-500">SKU {props.sku ?? "—"}</span>
          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${CONF_BADGE[props.confidence] ?? "bg-olive-100 text-olive-600"}`}>{props.confidence}</span>
        </div>
        <a href={props.sourceUrl} target="_blank" rel="noreferrer" className="truncate text-[11px] text-olive-600 underline underline-offset-2 hover:text-olive-900">
          {safeHost(props.sourceUrl)} ↗
        </a>
        {props.note && !isPreview ? <p className="line-clamp-2 text-[11px] text-amber-700" title={props.note}>{props.note}</p> : null}
        {phase === "error" ? <p className="text-[11px] text-red-700">{error} <button onClick={() => runEnhance(selectedUrl, opMode)} className="font-medium underline">Retry</button></p> : null}

        <div className="mt-auto flex flex-col gap-1.5 pt-1">
          {isPreview ? (
            <div className="flex flex-col gap-1">
              <p className="text-center text-[10px] text-indigo-700">
                {opMode === "transparent"
                  ? "Transparent cut-out — accept to replace, decline to keep the current photo."
                  : "Enhanced preview — accept to replace, decline to keep the original."}
                {cost != null ? <span className="ml-1 text-olive-500">Cost ~${cost.toFixed(4)}</span> : null}
              </p>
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
                  <button disabled={phase === "loading" || phase === "saving"} className="w-full rounded-md bg-emerald-700 px-2 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50">Approve</button>
                </form>
                <form action="/admin/photo-review/apply" method="post" className="flex-1">
                  <input type="hidden" name="id" value={props.id} />
                  <input type="hidden" name="action" value="reject" />
                  <button disabled={phase === "loading" || phase === "saving"} className="w-full rounded-md border border-olive-300 px-2 py-1.5 text-xs font-medium text-olive-700 hover:bg-olive-50 disabled:opacity-50">Decline</button>
                </form>
              </div>
              {phase === "idle" || phase === "error" ? (
                <>
                  <button onClick={() => runEnhance(selectedUrl, "clean")} className="w-full rounded-md border border-indigo-300 bg-indigo-50 px-2 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100">
                    ✨ {view === "original" ? "Re-enhance from original" : hasVersions ? "Enhance again" : "Enhance (AI clean-up)"}
                  </button>
                  <button onClick={() => runEnhance(selectedUrl, "transparent")} className="w-full rounded-md border border-sky-300 bg-sky-50 px-2 py-1.5 text-xs font-medium text-sky-700 hover:bg-sky-100" title="Cut the product out onto a transparent background — best for low-quality photos or PNGs with ugly backgrounds">
                    ✂️ Remove background (transparent)
                  </button>
                </>
              ) : null}
              {hasVersions && (phase === "idle" || phase === "error") ? (
                <button onClick={revert} className="w-full rounded-md border border-olive-200 px-2 py-1 text-[11px] font-medium text-olive-500 hover:bg-olive-50">
                  ↩ Revert to original
                </button>
              ) : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// Glowing 0→100 progress bar shown while the enhancer runs. The OpenAI edit
// takes ~20s and gives no progress events, so we ease toward 95% over 20s; the
// bar is replaced by the finished image the moment the result arrives.
function EnhanceProgress() {
  const [pct, setPct] = useState(2);
  useEffect(() => {
    const start = Date.now();
    const DURATION = 20000;
    const t = window.setInterval(() => {
      const elapsed = Date.now() - start;
      const p = 95 * (1 - Math.pow(1 - Math.min(elapsed / DURATION, 1), 2));
      setPct(Math.max(2, p));
    }, 120);
    return () => window.clearInterval(t);
  }, []);
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-white/90 px-5">
      <div className="text-xs font-semibold tracking-wide text-indigo-700">
        Enhancing… <span className="tabular-nums">{Math.round(pct)}%</span>
      </div>
      <div className="h-2.5 w-full max-w-[88%] overflow-hidden rounded-full bg-indigo-100/80">
        <div
          className="h-full animate-pulse rounded-full bg-gradient-to-r from-indigo-400 via-indigo-600 to-fuchsia-500 transition-[width] duration-150 ease-out"
          style={{ width: `${pct}%`, boxShadow: "0 0 12px 2px rgba(99,102,241,0.85), 0 0 4px 1px rgba(217,70,239,0.7)" }}
        />
      </div>
      <div className="text-[10px] text-olive-500">Cleaning up the photo — this takes about 20 seconds</div>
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
