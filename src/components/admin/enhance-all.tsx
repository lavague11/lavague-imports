"use client";

import { useEffect, useRef, useState } from "react";

// Bulk "Enhance all" for the photo-review queue. A confirm dialog shows the
// photo count, a chosen quality tier, and an ESTIMATED cost (historical average
// per photo once we have data, otherwise a pricing-table estimate), plus an
// editable max-budget cap. On start it enhances one at a time (each replaced in
// place, original kept), stops if the budget would be exceeded, and shows the
// ACTUAL total cost afterwards — summed from the real token usage the API
// reports. Nothing is charged until the admin hits Start.

type Tier = "eco" | "flare" | "sunburst";

export interface EnhanceJob {
  id: string;
  mediaUrl: string;
  name: string;
}

interface TierOpt { key: Tier; label: string; quality: string }

type Phase = "idle" | "confirming" | "running" | "done";

const FEEDBACK =
  "Upscale to at least 1024px, pure white background, sharp focus. FIRST straighten the product so it stands perfectly upright and vertical, centered, front face square to the camera, label horizontal — correct any tilt, lean or skew. Then smooth out any dents, bends, creases, scratches, glare or damage so it looks like a pristine retail sample. Keep the brand, Arabic and French text, colors, flavor and weight EXACTLY as they are — do not invent, translate or restyle any text or packaging.";

const money = (n: number) => `$${n.toFixed(n < 1 ? 4 : 2)}`;

export function EnhanceAllButton({ jobs }: { jobs: EnhanceJob[] }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [quality, setQuality] = useState<Tier>("flare");
  const [tiers, setTiers] = useState<TierOpt[]>([]);
  const [maxBudget, setMaxBudget] = useState<number>(25);
  const [perPhoto, setPerPhoto] = useState<number | null>(null);
  const [estSource, setEstSource] = useState<"history" | "estimate">("estimate");
  const [estSamples, setEstSamples] = useState(0);
  const [loadingEst, setLoadingEst] = useState(false);

  const [done, setDone] = useState(0);
  const [failed, setFailed] = useState(0);
  const [spent, setSpent] = useState(0);
  const [current, setCurrent] = useState("");
  const [stoppedReason, setStoppedReason] = useState<string>("");
  const stopRef = useRef(false);
  const configApplied = useRef(false);

  const total = jobs.length;

  // Load estimate + config for the current tier whenever the dialog opens or the
  // quality changes.
  useEffect(() => {
    if (phase !== "confirming") return;
    let cancelled = false;
    setLoadingEst(true);
    fetch(`/admin/photo-review/cost?tier=${quality}`)
      .then((r) => r.json())
      .then((d) => {
        if (cancelled || !d) return;
        setPerPhoto(typeof d.perPhotoUsd === "number" ? d.perPhotoUsd : null);
        setEstSource(d.source === "history" ? "history" : "estimate");
        setEstSamples(d.samples ?? 0);
        if (Array.isArray(d.tiers)) setTiers(d.tiers);
        // Apply saved config once (default quality + budget).
        if (!configApplied.current && d.config) {
          configApplied.current = true;
          if (d.config.bulkQuality) setQuality(d.config.bulkQuality);
          if (typeof d.config.maxBatchUsd === "number") setMaxBudget(d.config.maxBatchUsd);
        }
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoadingEst(false); });
    return () => { cancelled = true; };
  }, [phase, quality]);

  if (total === 0) return null;

  const estBatch = perPhoto != null ? perPhoto * total : null;
  const coverable = perPhoto && perPhoto > 0 ? Math.floor(maxBudget / perPhoto) : total;
  const budgetShort = estBatch != null && estBatch > maxBudget;

  async function enhanceOne(job: EnhanceJob): Promise<{ ok: boolean; costUsd: number }> {
    try {
      const imgRes = await fetch(job.mediaUrl);
      if (!imgRes.ok) return { ok: false, costUsd: 0 };
      const blob = await imgRes.blob();
      const fd = new FormData();
      fd.append("image", new File([blob], "product.png", { type: blob.type || "image/png" }));
      fd.append("tier", quality);
      fd.append("feedback", FEEDBACK);
      const res = await fetch("/admin/products/enhance", { method: "POST", body: fd });
      const data = await res.json().catch(() => null);
      if (!data?.image) return { ok: false, costUsd: typeof data?.costUsd === "number" ? data.costUsd : 0 };
      const save = await fetch("/admin/photo-review/save-enhanced", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pendingId: job.id, image: data.image }),
      });
      const sd = await save.json().catch(() => null);
      return { ok: Boolean(sd?.ok), costUsd: typeof data.costUsd === "number" ? data.costUsd : 0 };
    } catch {
      return { ok: false, costUsd: 0 };
    }
  }

  async function run() {
    // Persist the chosen quality + budget for next time (fire and forget).
    fetch("/admin/photo-review/cost", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ maxBatchUsd: maxBudget, bulkQuality: quality }),
    }).catch(() => {});

    stopRef.current = false;
    setDone(0); setFailed(0); setSpent(0); setStoppedReason("");
    setPhase("running");
    let ok = 0, bad = 0, usd = 0;
    const guess = perPhoto ?? 0;
    for (const job of jobs) {
      if (stopRef.current) { setStoppedReason("Stopped."); break; }
      // Budget guard: don't start a photo that would likely push us over.
      if (usd + guess > maxBudget) { setStoppedReason(`Budget cap ${money(maxBudget)} reached.`); break; }
      setCurrent(job.name);
      const r = await enhanceOne(job);
      usd += r.costUsd; setSpent(usd);
      if (r.ok) { ok += 1; setDone(ok); } else { bad += 1; setFailed(bad); }
    }
    setPhase("done");
    setTimeout(() => window.location.assign("/admin/photo-review?enhanced=1"), 2200);
  }

  const processed = done + failed;
  const pct = total ? Math.round((processed / total) * 100) : 0;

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
            <p className="mt-1.5 text-sm text-olive-700">
              Each photo is cleaned and upscaled with AI and <strong>replaced in place</strong> (the original is kept as a version you can revert to), one at a time.
            </p>

            <label className="mt-4 block text-xs font-medium text-olive-600">Quality</label>
            <div className="mt-1 flex gap-1.5">
              {(tiers.length ? tiers : [{ key: "flare", label: "Standard", quality: "medium" } as TierOpt]).map((t) => (
                <button
                  key={t.key}
                  onClick={() => setQuality(t.key)}
                  className={`flex-1 rounded-md border px-2 py-1.5 text-xs font-medium ${quality === t.key ? "border-indigo-500 bg-indigo-50 text-indigo-700" : "border-olive-200 text-olive-600 hover:bg-olive-50"}`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <p className="mt-1 text-[11px] text-olive-500">Lower quality costs less; all tiers keep the label text, brand and packaging exactly.</p>

            <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              {loadingEst || perPhoto == null ? (
                "Calculating estimate…"
              ) : (
                <>
                  Estimated: <strong>~{money(estBatch ?? 0)}</strong> for {total} photos
                  <span className="text-amber-700"> (~{money(perPhoto)} each)</span>.
                  <span className="mt-0.5 block text-[11px] text-amber-700">
                    {estSource === "history" ? `Based on your actual average over ${estSamples} past enhancement${estSamples === 1 ? "" : "s"}.` : "First-run estimate from OpenAI pricing — the actual cost is measured and shown after."}
                  </span>
                </>
              )}
            </div>

            <label className="mt-3 flex items-center justify-between gap-2 text-sm text-olive-700">
              <span className="font-medium">Max budget this run</span>
              <span className="flex items-center gap-1">
                <span className="text-olive-500">$</span>
                <input
                  type="number" min={0} step={1} value={maxBudget}
                  onChange={(e) => setMaxBudget(Math.max(0, Number(e.target.value) || 0))}
                  className="w-24 rounded-md border border-olive-300 px-2 py-1 text-right text-sm"
                />
              </span>
            </label>
            {budgetShort ? (
              <p className="mt-1 text-[11px] text-red-600">Budget covers about {coverable} of {total}; the rest are skipped this run. Raise the budget to do them all.</p>
            ) : null}

            <div className="mt-4 flex gap-2">
              <button onClick={run} disabled={loadingEst} className="flex-1 rounded-md bg-indigo-700 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-800 disabled:opacity-50">
                Start enhancing
              </button>
              <button onClick={() => setPhase("idle")} className="flex-1 rounded-md border border-olive-300 px-3 py-2 text-sm font-medium text-olive-600 hover:bg-olive-50">Cancel</button>
            </div>
          </div>
        </div>
      ) : null}

      {phase === "running" || phase === "done" ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
            <h3 className="font-display text-lg text-olive-900">{phase === "done" ? "Done" : "Enhancing photos…"}</h3>
            <p className="mt-1 text-sm text-olive-600">
              {phase === "done"
                ? `Enhanced ${done}${failed ? `, ${failed} failed` : ""} of ${total}. ${stoppedReason} Refreshing…`
                : `${Math.min(processed + 1, total)} of ${total} — ${current}`}
            </p>
            <div className="mt-3 h-3 w-full overflow-hidden rounded-full bg-indigo-100/80">
              <div
                className="h-full animate-pulse rounded-full bg-gradient-to-r from-indigo-400 via-indigo-600 to-fuchsia-500 transition-[width] duration-300 ease-out"
                style={{ width: `${pct}%`, boxShadow: "0 0 12px 2px rgba(99,102,241,0.85), 0 0 4px 1px rgba(217,70,239,0.7)" }}
              />
            </div>
            <div className="mt-1.5 flex items-center justify-between text-xs">
              <span className="tabular-nums text-olive-500">{pct}%</span>
              <span className="tabular-nums font-medium text-olive-700">
                {phase === "done" ? "Actual cost " : "Spent "} {money(spent)} <span className="font-normal text-olive-400">/ {money(maxBudget)} cap</span>
              </span>
            </div>
            {failed > 0 ? <p className="mt-1 text-[11px] text-red-600">{failed} failed (skipped).</p> : null}
            {phase === "running" ? (
              <button onClick={() => { stopRef.current = true; }} className="mt-4 w-full rounded-md border border-red-300 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50">
                Stop after this photo
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
