"use client";

import { useRef, useState } from "react";

// Bulk "Enhance all" for the photo-review queue. Clicking opens a confirm dialog
// that shows how many photos will be enhanced and the ESTIMATED OpenAI cost, then
// enhances them one at a time (each ~20s), replacing each in place. An overall
// glowing progress bar tracks the run; Stop halts after the current photo.
// Each enhance is a paid OpenAI image edit — nothing runs until the admin confirms.

// Rough per-image cost of a high-quality gpt-image edit, in USD. This is an
// ESTIMATE for the confirm dialog only; adjust if your OpenAI pricing differs.
const EST_PER_IMAGE_USD = 0.19;

export interface EnhanceJob {
  id: string;
  mediaUrl: string;
  name: string;
}

type Phase = "idle" | "confirming" | "running" | "done";

const FEEDBACK =
  "Upscale to at least 1024px, pure white background, sharp focus. FIRST straighten the product so it stands perfectly upright and vertical, centered, front face square to the camera, label horizontal — correct any tilt, lean or skew. Then smooth out any dents, bends, creases, scratches, glare or damage so it looks like a pristine retail sample. Keep the brand, Arabic and French text, colors, flavor and weight EXACTLY as they are — do not invent, translate or restyle any text or packaging.";

export function EnhanceAllButton({ jobs }: { jobs: EnhanceJob[] }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [done, setDone] = useState(0);
  const [failed, setFailed] = useState(0);
  const [current, setCurrent] = useState<string>("");
  const stopRef = useRef(false);

  const total = jobs.length;
  const estCost = (total * EST_PER_IMAGE_USD).toFixed(2);

  if (total === 0) return null;

  async function enhanceOne(job: EnhanceJob): Promise<boolean> {
    try {
      const imgRes = await fetch(job.mediaUrl);
      if (!imgRes.ok) return false;
      const blob = await imgRes.blob();
      const fd = new FormData();
      fd.append("image", new File([blob], "product.png", { type: blob.type || "image/png" }));
      fd.append("tier", "sunburst");
      fd.append("feedback", FEEDBACK);
      const res = await fetch("/admin/products/enhance", { method: "POST", body: fd });
      const data = await res.json().catch(() => null);
      if (!data?.image) return false;
      const save = await fetch("/admin/photo-review/save-enhanced", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pendingId: job.id, image: data.image }),
      });
      const sd = await save.json().catch(() => null);
      return Boolean(sd?.ok);
    } catch {
      return false;
    }
  }

  async function run() {
    stopRef.current = false;
    setDone(0);
    setFailed(0);
    setPhase("running");
    let ok = 0;
    let bad = 0;
    for (const job of jobs) {
      if (stopRef.current) break;
      setCurrent(job.name);
      const good = await enhanceOne(job);
      if (good) { ok += 1; setDone(ok); } else { bad += 1; setFailed(bad); }
    }
    setPhase("done");
    // Give the user a moment to read the summary, then refresh to show results.
    setTimeout(() => window.location.assign("/admin/photo-review?enhanced=1"), 1600);
  }

  const processed = done + failed;
  const pct = phase === "running" || phase === "done" ? Math.round((processed / total) * 100) : 0;

  return (
    <>
      <button
        onClick={() => setPhase("confirming")}
        className="rounded-lg border border-indigo-300 bg-indigo-50 px-4 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-100"
      >
        ✨ Enhance all {total}
      </button>

      {phase === "confirming" ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setPhase("idle")}>
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-display text-lg text-olive-900">Enhance all {total} photos?</h3>
            <p className="mt-2 text-sm text-olive-700">
              Each photo is cleaned and upscaled with AI and <strong>replaced in place</strong> (the original is kept as a version you can revert to). They run one at a time, ~20 seconds each.
            </p>
            <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              Estimated cost: <strong>~${estCost}</strong> ({total} × ~${EST_PER_IMAGE_USD.toFixed(2)}/photo). This is an estimate — paid OpenAI image edits.
            </div>
            <p className="mt-2 text-xs text-olive-500">Total time ≈ {Math.max(1, Math.round((total * 20) / 60))} min. You can Stop at any point; finished photos are kept.</p>
            <div className="mt-4 flex gap-2">
              <button onClick={run} className="flex-1 rounded-md bg-indigo-700 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-800">Start enhancing</button>
              <button onClick={() => setPhase("idle")} className="flex-1 rounded-md border border-olive-300 px-3 py-2 text-sm font-medium text-olive-600 hover:bg-olive-50">Cancel</button>
            </div>
          </div>
        </div>
      ) : null}

      {phase === "running" || phase === "done" ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
            <h3 className="font-display text-lg text-olive-900">
              {phase === "done" ? "Done" : "Enhancing photos…"}
            </h3>
            <p className="mt-1 text-sm text-olive-600">
              {phase === "done"
                ? `Enhanced ${done}${failed ? `, ${failed} failed` : ""} of ${total}. Refreshing…`
                : `${processed + 1 > total ? total : processed + 1} of ${total} — ${current}`}
            </p>
            <div className="mt-3 h-3 w-full overflow-hidden rounded-full bg-indigo-100/80">
              <div
                className="h-full animate-pulse rounded-full bg-gradient-to-r from-indigo-400 via-indigo-600 to-fuchsia-500 transition-[width] duration-300 ease-out"
                style={{ width: `${pct}%`, boxShadow: "0 0 12px 2px rgba(99,102,241,0.85), 0 0 4px 1px rgba(217,70,239,0.7)" }}
              />
            </div>
            <div className="mt-1 flex items-center justify-between text-xs text-olive-500">
              <span className="tabular-nums">{pct}%</span>
              {failed > 0 ? <span className="text-red-600">{failed} failed</span> : <span>&nbsp;</span>}
            </div>
            {phase === "running" ? (
              <button
                onClick={() => { stopRef.current = true; }}
                className="mt-4 w-full rounded-md border border-red-300 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50"
              >
                Stop after this photo
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
