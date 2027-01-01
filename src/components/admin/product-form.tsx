"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import { Camera, Check, ExternalLink, Lock, Plus, ScanBarcode, Scissors, Sparkles, Star, Trash2, Undo2, Wand2, X } from "lucide-react";

import { saveDraftAction, saveProduct } from "@/app/admin/actions";
import { BarcodeScanner } from "@/components/admin/barcode-scanner";
import { ProductTags, type ProductTagItem } from "@/components/admin/product-tags";
import { suggestCleanName } from "@/lib/clean-name";
import { idleFormState } from "@/lib/form";
import { UNIT_OPTIONS, formatUnitSize, parseUnitSize } from "@/lib/units";

const inputClass =
  "h-10 w-full rounded-lg border border-olive-200 px-3 text-sm focus:border-olive-500 focus:ring-2 focus:ring-olive-200 focus:outline-none";

// Light grey checkerboard so a transparent PNG reads as transparent, not white.
const CHECKER: React.CSSProperties = {
  backgroundImage:
    "linear-gradient(45deg,#e2e8f0 25%,transparent 25%),linear-gradient(-45deg,#e2e8f0 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#e2e8f0 75%),linear-gradient(-45deg,transparent 75%,#e2e8f0 75%)",
  backgroundSize: "16px 16px",
  backgroundPosition: "0 0,0 8px,8px -8px,-8px 0",
  backgroundColor: "#fff",
};

const ERRORS: Record<string, string> = {
  required: "Name and category are required.",
  create: "Couldn't create the product (duplicate slug, or DB offline?).",
};

interface Suggestion {
  name?: string;
  brand?: string;
  categorySlug?: string;
  origin?: string;
  unitSizeAmount?: string;
  unitSizeUnit?: string;
  piecesPerCase?: number | null;
  piecesPerCaseGuess?: number | null;
  suggestedSku?: string;
  ribbon?: string;
  description?: string;
  fragile?: boolean;
  confidence?: number;
}

type Source = "scanned" | "catalog" | "online" | "label" | "suggested" | "estimate";
const SOURCE_TAG: Record<Source, { label: string; cls: string }> = {
  scanned: { label: "scanned", cls: "bg-sky-100 text-sky-700" },
  catalog: { label: "in catalog", cls: "bg-emerald-100 text-emerald-700" },
  online: { label: "online", cls: "bg-violet-100 text-violet-700" },
  label: { label: "read from label", cls: "bg-olive-100 text-olive-700" },
  suggested: { label: "suggested", cls: "bg-amber-100 text-amber-800" },
  estimate: { label: "estimate", cls: "bg-amber-100 text-amber-800" },
};
const PREC: Record<Source, number> = { catalog: 4, online: 3, label: 2, scanned: 1, suggested: 1, estimate: 1 };

interface RowState { value: string; source: Source | null }
type RowKey = "name" | "brand" | "categorySlug" | "origin" | "size" | "piecesPerCase" | "barcode" | "sku";
type Rows = Record<RowKey, RowState>;

const emptyRows = (): Rows => ({
  name: { value: "", source: null },
  brand: { value: "", source: null },
  categorySlug: { value: "", source: null },
  origin: { value: "", source: null },
  size: { value: "", source: null },
  piecesPerCase: { value: "", source: null },
  barcode: { value: "", source: null },
  sku: { value: "", source: null },
});

function parseSize(size: string): { amount: string; unit: string } {
  const m = size.trim().match(/^([\d.]+)\s*([a-zA-Z]+)?/);
  if (!m) return { amount: "", unit: "" };
  const amount = m[1] ?? "";
  const raw = (m[2] ?? "").toLowerCase().replace(/s$/, "");
  const unit = UNIT_OPTIONS.some((u) => u.value === raw) ? raw : "";
  return { amount, unit };
}

export interface ProductFormVariant {
  sku: string;
  name: string;
  retailPriceCents: number | null;
  unitsPerCase: number | null;
}
export interface ProductFormData {
  slug: string;
  name: string;
  description: string;
  brand: string | null;
  images: string[];
  origin: string | null;
  ribbon: string | null;
  isFeatured: boolean;
  isActive: boolean;
  isFragile: boolean;
  availability: string;
  categorySlug: string;
  source: string | null;
  storeUrl: string;
  variants: ProductFormVariant[];
}

interface Photo { key: string; preview: string; url?: string; file?: File }
interface SizeRow { key: string; sku?: string; amount: string; unit: string; cases: string; price: string }
export interface FieldLock { locked: boolean; imported?: string; suggest?: string }
export type FieldLocks = Partial<Record<"name" | "description" | "brand" | "origin" | "ribbon" | "categorySlug" | "isFeatured" | "isFragile", FieldLock>>;
const FIELD_LABEL: Record<string, string> = { name: "Name", description: "Description", brand: "Brand", origin: "Country", ribbon: "Ribbon", categorySlug: "Category", isFeatured: "Featured", isFragile: "Fragile" };

function seedSizeRows(variants: ProductFormVariant[]): SizeRow[] {
  if (!variants.length) return [{ key: "n0", amount: "", unit: "", cases: "", price: "" }];
  return variants.map((v) => {
    const p = parseUnitSize(v.name);
    return {
      key: `v-${v.sku}`,
      sku: v.sku,
      amount: p.amount,
      unit: p.unit,
      cases: v.unitsPerCase != null ? String(v.unitsPerCase) : "",
      price: v.retailPriceCents != null ? (v.retailPriceCents / 100).toFixed(2) : "",
    };
  });
}

function EditSave() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="h-11 w-full rounded-lg bg-olive-900 px-6 text-sm font-medium text-white hover:bg-olive-800 disabled:opacity-60 sm:w-auto">
      {pending ? "Publishing…" : "Publish changes"}
    </button>
  );
}

/**
 * The single product form for New AND Edit (PRODUCTS_UI §3). Same photo-first
 * layout, fields and order in both modes. New posts to the create route; Edit
 * uses the saveProduct server action (unchanged save path). Images submit as
 * per-slot imageUrl<i>/imageFile<i> fields, which collectImagesFromForm handles
 * for both paths — so existing photos are preserved on edit.
 */
export function ProductForm({
  mode,
  product,
  categories,
  countries,
  brands = [],
  hasDraft = false,
  locks,
  errorCode,
  tags,
  typeOptions,
}: {
  mode: "new" | "edit";
  product?: ProductFormData;
  categories: { slug: string; name: string }[];
  countries: string[];
  brands?: string[];
  hasDraft?: boolean;
  locks?: FieldLocks;
  errorCode?: string | null;
  tags?: ProductTagItem[];
  typeOptions?: { id: string; name: string }[];
}) {
  const isEdit = mode === "edit";
  const router = useRouter();
  const errorMessage = errorCode ? (ERRORS[errorCode] ?? "Something went wrong.") : null;
  const [state, formAction] = useActionState(saveProduct, idleFormState);

  // §15 field actions (reset / accept / ignore) — fetch + refresh (no nested forms).
  const fieldAction = async (action: string, field: string) => {
    if (!product) return;
    try {
      await fetch(`/admin/products/${product.slug}/field`, { method: "POST", body: new URLSearchParams({ action, field }) });
      router.refresh();
    } catch {
      /* ignore */
    }
  };

  // §9 draft/publish state (edit only).
  const formRef = useRef<HTMLFormElement>(null);
  const [draftState, setDraftState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [unpublished, setUnpublished] = useState(hasDraft);
  const draftTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRef = useRef(false);

  // Publishing succeeded → nothing unpublished left.
  useEffect(() => {
    if (isEdit && state.status === "success") {
      setUnpublished(false);
      setDraftState("idle");
      pendingRef.current = false;
    }
  }, [isEdit, state.status]);

  // Warn before leaving while an autosave is still pending.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (pendingRef.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  const onFormChange = () => {
    if (!isEdit) return;
    pendingRef.current = true;
    setUnpublished(true);
    setDraftState("saving");
    if (draftTimer.current) clearTimeout(draftTimer.current);
    draftTimer.current = setTimeout(async () => {
      if (!formRef.current) return;
      try {
        await saveDraftAction(new FormData(formRef.current));
        pendingRef.current = false;
        setDraftState("saved");
      } catch {
        setDraftState("error");
      }
    }, 900);
  };

  const primarySku = product?.variants[0]?.sku ?? "";

  const [nameValue, setNameValue] = useState(product?.name ?? "");
  const [dupMatches, setDupMatches] = useState<{ slug: string; name: string; brand: string | null }[]>([]);
  const [suggestion, setSuggestion] = useState<string | null>(null);

  const brandRef = useRef<HTMLInputElement>(null);
  const categoryRef = useRef<HTMLSelectElement>(null);
  const originRef = useRef<HTMLInputElement>(null);
  const skuRef = useRef<HTMLInputElement>(null);
  const ribbonRef = useRef<HTMLInputElement>(null);
  const descRef = useRef<HTMLTextAreaElement>(null);
  const fragileRef = useRef<HTMLInputElement>(null);

  const [sizeRows, setSizeRows] = useState<SizeRow[]>(() => seedSizeRows(product?.variants ?? []));
  const setSize = (key: string, patch: Partial<SizeRow>) =>
    setSizeRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const addSize = () => setSizeRows((prev) => [...prev, { key: `n${Date.now()}`, amount: "", unit: "", cases: "", price: "" }]);
  const removeSize = (key: string) => setSizeRows((prev) => (prev.length <= 1 ? prev : prev.filter((r) => r.key !== key)));

  const addRef = useRef<HTMLInputElement>(null);
  const slotRefs = [useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null)];

  const [photos, setPhotos] = useState<Photo[]>(
    (product?.images ?? []).slice(0, 3).map((url, i) => ({ key: `init-${i}`, preview: url, url })),
  );
  // Full-size preview (lightbox) for a clicked photo thumbnail.
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [identifying, setIdentifying] = useState(false);
  const [showPopup, setShowPopup] = useState(false);
  const [rows, setRows] = useState<Rows>(emptyRows());
  const [extras, setExtras] = useState<{ description?: string; fragile?: boolean; ribbon?: string }>({});
  const [aiNote, setAiNote] = useState<string | null>(null);

  const [barcode, setBarcode] = useState("");
  const [scanning, setScanning] = useState(false);
  const [catalogHit, setCatalogHit] = useState<{ slug: string; name: string } | null>(null);
  const [lookupNote, setLookupNote] = useState<string | null>(null);

  // Enhancement runs independently of identify, so you can clean up / cut out a
  // photo WHILE the AI is still reading the label. `enhancing` tracks the mode
  // in flight (for the progress label); it never blocks identify and vice-versa.
  const [enhancing, setEnhancing] = useState<null | "clean" | "transparent">(null);
  const [enhanced, setEnhanced] = useState<{ url: string; tier: string; mode: "clean" | "transparent"; cost: number | null } | null>(null);
  const [enhanceNote, setEnhanceNote] = useState<string | null>(null);
  const [showFeedback, setShowFeedback] = useState(false);
  const [feedback, setFeedback] = useState("");
  // Stash the pre-enhance main photo so "Undo" can restore it without publishing
  // the original (enhanced replaces the main photo in place — no silent drops).
  const undoRef = useRef<Photo | null>(null);
  const [canUndo, setCanUndo] = useState(false);

  // The main photo — a new upload OR an already-stored image. Enhancement works
  // on either (existing URLs are fetched to bytes), so you can enhance the photo
  // of a product you just created right here on its page.
  const mainPhoto = photos[0] ?? null;

  // Keep the hidden per-slot file inputs in sync with the photo tiles, so the
  // form submits imageFile<i> for new files (in tile order).
  useEffect(() => {
    for (let i = 0; i < 3; i++) {
      const input = slotRefs[i].current;
      if (!input) continue;
      const file = photos[i]?.file;
      const dt = new DataTransfer();
      if (file) dt.items.add(file);
      input.files = dt.files;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photos]);

  // §12 — debounced "looks like this already exists" check while typing.
  useEffect(() => {
    const q = nameValue.trim();
    if (q.length < 3) {
      setDupMatches([]);
      return;
    }
    const t = setTimeout(async () => {
      try {
        const brand = brandRef.current?.value ?? "";
        const params = new URLSearchParams({ name: q, brand, exclude: product?.slug ?? "" });
        const res = await fetch(`/admin/products/find?${params.toString()}`);
        const data = await res.json();
        setDupMatches(Array.isArray(data.matches) ? data.matches : []);
      } catch {
        setDupMatches([]);
      }
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nameValue]);

  // §13 — suggest a clean Brand · Product · Size name from the current fields.
  const suggestClean = () => {
    const brand = brandRef.current?.value ?? "";
    const size = formatUnitSize(sizeRows[0]?.amount ?? "", sizeRows[0]?.unit ?? "");
    const clean = suggestCleanName(nameValue, brand, size);
    setSuggestion(clean && clean !== nameValue.trim() ? clean : null);
  };

  const applyToRows = useCallback((patch: { key: RowKey; value: string; source: Source }[]) => {
    setRows((prev) => {
      const next = { ...prev };
      for (const { key, value, source } of patch) {
        if (!value) continue;
        const cur = next[key];
        if (!cur.value || !cur.source || PREC[source] >= PREC[cur.source]) next[key] = { value, source };
      }
      return next;
    });
  }, []);

  const lookupBarcode = useCallback(
    async (codeRaw: string) => {
      const code = codeRaw.replace(/[^0-9]/g, "");
      if (code.length < 6) return;
      setBarcode(code);
      setCatalogHit(null);
      setLookupNote(null);
      applyToRows([{ key: "barcode", value: code, source: "scanned" }]);
      try {
        const res = await fetch(`/admin/products/lookup?barcode=${encodeURIComponent(code)}`);
        const data = await res.json();
        if (data?.catalog?.found) {
          setCatalogHit({ slug: data.catalog.slug, name: data.catalog.name });
          applyToRows([
            { key: "name", value: data.catalog.name ?? "", source: "catalog" },
            { key: "brand", value: data.catalog.brand ?? "", source: "catalog" },
          ]);
        } else if (data?.off?.found) {
          applyToRows([
            { key: "name", value: data.off.name ?? "", source: "online" },
            { key: "brand", value: data.off.brand ?? "", source: "online" },
            { key: "size", value: data.off.size ?? "", source: "online" },
            { key: "origin", value: data.off.origin ?? "", source: "online" },
          ]);
          setLookupNote("Found in Open Food Facts — prefilled below.");
        } else {
          setLookupNote("Barcode not in our catalog or Open Food Facts — add the details below.");
        }
        setShowPopup(true);
      } catch {
        setLookupNote("Couldn't reach the lookup service — enter the details manually.");
      }
    },
    [applyToRows],
  );

  const onBarcodeKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      void lookupBarcode((e.target as HTMLInputElement).value);
    }
  };

  const onAddPhotos = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (!files.length) return;
    setPhotos((prev) => {
      const next = [...prev];
      for (const f of files) {
        if (next.length >= 3) break;
        next.push({ key: `f-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, preview: URL.createObjectURL(f), file: f });
      }
      return next;
    });
    const first = files[0];
    if (first && photos.length === 0) void identify(first);
    e.target.value = "";
  };

  const removePhoto = (key: string) => setPhotos((prev) => prev.filter((p) => p.key !== key));
  const makeMain = (key: string) =>
    setPhotos((prev) => {
      const idx = prev.findIndex((p) => p.key === key);
      if (idx <= 0) return prev;
      const next = [...prev];
      const [picked] = next.splice(idx, 1);
      next.unshift(picked);
      return next;
    });

  const urlToFile = async (url: string, name: string): Promise<File | null> => {
    try {
      const blob = await (await fetch(url)).blob();
      return new File([blob], name, { type: blob.type || "image/png" });
    } catch {
      return null;
    }
  };

  // Bytes for the main photo: a freshly-uploaded File, or the stored URL fetched
  // to bytes — so enhancement works on existing photos too (edit / just-created).
  const mainPhotoFile = async (): Promise<File | null> => {
    if (!mainPhoto) return null;
    if (mainPhoto.file) return mainPhoto.file;
    return urlToFile(mainPhoto.preview, "product.png");
  };

  const runEnhance = async (opts: { tier: "flare" | "sunburst"; mode: "clean" | "transparent"; feedback?: string }) => {
    const file = await mainPhotoFile();
    if (!file) {
      setEnhanceNote(mainPhoto ? "Couldn't read that photo — try re-adding it." : "Add a photo first.");
      return;
    }
    setEnhancing(opts.mode);
    setEnhanceNote(null);
    try {
      const fd = new FormData();
      fd.append("image", file);
      fd.append("tier", opts.tier);
      fd.append("mode", opts.mode);
      if (opts.feedback) fd.append("feedback", opts.feedback);
      const res = await fetch("/admin/products/enhance", { method: "POST", body: fd });
      const data = await res.json();
      if (data.configured === false) setEnhanceNote("Photo enhance needs an OPENAI_API_KEY — add it under /developers to turn this on.");
      else if (data.image) setEnhanced({ url: data.image, tier: opts.tier, mode: opts.mode, cost: typeof data.costUsd === "number" ? data.costUsd : null });
      else setEnhanceNote(data.error === "too-large" ? "Photo is too large to enhance (max 20 MB)." : `Couldn't ${opts.mode === "transparent" ? "remove the background" : "enhance the photo"} — try again.`);
    } catch {
      setEnhanceNote("Couldn't reach the enhancer — try again.");
    } finally {
      setEnhancing(null);
    }
  };

  // Enhanced/cut-out result replaces the main photo IN PLACE (never drops another
  // photo, never publishes the ugly original). The previous main photo is stashed
  // for a one-tap Undo.
  const keepEnhanced = async () => {
    if (!enhanced) return;
    const file = await urlToFile(enhanced.url, enhanced.mode === "transparent" ? "transparent.png" : "enhanced.png");
    if (!file) {
      setEnhanceNote("Couldn't save the enhanced photo — try again.");
      return;
    }
    const transparent = enhanced.mode === "transparent";
    setPhotos((prev) => {
      const next = [...prev];
      undoRef.current = next[0] ?? null;
      next[0] = { key: `enh-${Date.now()}`, preview: enhanced.url, file };
      return next;
    });
    setCanUndo(true);
    setEnhanced(null);
    setEnhanceNote(transparent ? "Background removed — main photo updated." : "Enhanced photo saved as the main image.");
  };

  const undoEnhance = () => {
    const prev = undoRef.current;
    if (!prev) return;
    setPhotos((p) => {
      const next = [...p];
      next[0] = prev;
      return next;
    });
    undoRef.current = null;
    setCanUndo(false);
    setEnhanceNote("Reverted to the original photo.");
  };

  const identify = async (file: File) => {
    setIdentifying(true);
    setAiNote(null);
    try {
      const fd = new FormData();
      fd.append("image", file);
      if (barcode) fd.append("barcode", barcode);
      const res = await fetch("/admin/products/identify", { method: "POST", body: fd });
      const data = await res.json();
      if (data.configured === false) {
        setAiNote("Auto-fill from the photo needs an ANTHROPIC_API_KEY — fill the form in manually for now.");
        return;
      }
      const s: Suggestion | null = data.suggestion ?? null;
      if (!s) {
        setAiNote("Couldn't identify the item — fill it in manually.");
        return;
      }
      const size = [s.unitSizeAmount, s.unitSizeUnit].filter(Boolean).join(" ").trim();
      const patch: { key: RowKey; value: string; source: Source }[] = [
        { key: "name", value: s.name ?? "", source: "label" },
        { key: "brand", value: s.brand ?? "", source: "label" },
        { key: "categorySlug", value: s.categorySlug ?? "", source: "label" },
        { key: "origin", value: s.origin ?? "", source: "label" },
        { key: "size", value: size, source: "label" },
        { key: "sku", value: s.suggestedSku ?? "", source: "suggested" },
      ];
      if (s.piecesPerCase != null) patch.push({ key: "piecesPerCase", value: String(s.piecesPerCase), source: "label" });
      else if (s.piecesPerCaseGuess != null) patch.push({ key: "piecesPerCase", value: String(s.piecesPerCaseGuess), source: "estimate" });
      applyToRows(patch);
      setExtras({ description: s.description, fragile: s.fragile, ribbon: s.ribbon });
      setShowPopup(true);
    } catch {
      setAiNote("Couldn't reach the identifier — fill it in manually.");
    } finally {
      setIdentifying(false);
    }
  };

  const setRowValue = (key: RowKey, value: string) => setRows((prev) => ({ ...prev, [key]: { ...prev[key], value } }));

  const apply = () => {
    if (rows.name.value) setNameValue(rows.name.value);
    if (brandRef.current && rows.brand.value) brandRef.current.value = rows.brand.value;
    if (categoryRef.current && rows.categorySlug.value && categories.some((c) => c.slug === rows.categorySlug.value))
      categoryRef.current.value = rows.categorySlug.value;
    if (originRef.current && rows.origin.value) originRef.current.value = rows.origin.value;
    // Seed the first size row from the identified size / pieces-per-case.
    if (rows.size.value || rows.piecesPerCase.value) {
      const { amount, unit } = parseSize(rows.size.value);
      setSizeRows((prev) => {
        if (!prev.length) return prev;
        const next = [...prev];
        next[0] = {
          ...next[0],
          ...(rows.size.value ? { amount, ...(unit ? { unit } : {}) } : {}),
          ...(rows.piecesPerCase.value ? { cases: rows.piecesPerCase.value.replace(/[^0-9]/g, "") } : {}),
        };
        return next;
      });
    }
    if (skuRef.current && rows.sku.value) skuRef.current.value = rows.sku.value;
    setBarcode(rows.barcode.value);
    if (descRef.current && extras.description) descRef.current.value = extras.description;
    if (fragileRef.current && typeof extras.fragile === "boolean") fragileRef.current.checked = extras.fragile;
    if (ribbonRef.current && extras.ribbon) ribbonRef.current.value = extras.ribbon;
    setShowPopup(false);
  };

  const ROW_META: { key: RowKey; label: string }[] = [
    { key: "name", label: "Name" },
    { key: "brand", label: "Brand" },
    { key: "categorySlug", label: "Category" },
    { key: "origin", label: "Origin" },
    { key: "size", label: "Size" },
    { key: "piecesPerCase", label: "Pieces per case" },
    { key: "barcode", label: "Barcode" },
    { key: "sku", label: "Suggested SKU" },
  ];

  const formProps = isEdit
    ? { action: formAction }
    : { action: "/admin/products/create", method: "post" as const, encType: "multipart/form-data" as const };

  return (
    <form ref={formRef} onChange={onFormChange} {...formProps} className="space-y-5 rounded-xl border border-olive-100 bg-white p-6">
      <style>{`@keyframes lvScanSweep{0%{top:0%}50%{top:100%}100%{top:0%}}`}</style>
      {isEdit && product ? <input type="hidden" name="slug" value={product.slug} /> : null}

      {isEdit ? (
        <div className="flex flex-wrap items-center gap-2">
          {unpublished ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">Unpublished changes</span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">Published</span>
          )}
          <span className="text-xs text-olive-400">
            {draftState === "saving" ? "Saving…" : draftState === "saved" ? "Draft saved ✓" : draftState === "error" ? "Offline — will retry" : ""}
          </span>
        </div>
      ) : null}

      {isEdit && product && locks && Object.keys(locks).length ? (
        <div className="rounded-lg border border-olive-100 bg-olive-50/40 p-3">
          <p className="mb-2 inline-flex items-center gap-1 text-xs font-semibold tracking-wide text-olive-600 uppercase"><Lock className="h-3.5 w-3.5" /> Hand-edited · locked against imports</p>
          <div className="space-y-1.5">
            {Object.entries(locks).map(([field, l]) => (
              <div key={field} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="rounded bg-white px-1.5 py-0.5 text-xs font-medium text-olive-700">{FIELD_LABEL[field] ?? field}</span>
                {l.locked ? (
                  <button type="button" onClick={() => void fieldAction("reset", field)} className="text-xs text-olive-500 underline underline-offset-2 hover:text-olive-800">
                    Reset to imported{l.imported ? ` (“${l.imported}”)` : ""}
                  </button>
                ) : null}
                {l.suggest !== undefined ? (
                  <span className="inline-flex flex-wrap items-center gap-1.5 text-xs text-amber-700">
                    Import suggests: <span className="font-medium">“{l.suggest}”</span>
                    <button type="button" onClick={() => void fieldAction("accept", field)} className="font-medium text-emerald-700 underline underline-offset-2 hover:text-emerald-800">Accept</button>
                    <button type="button" onClick={() => void fieldAction("ignore", field)} className="text-olive-500 underline underline-offset-2 hover:text-olive-800">Ignore</button>
                  </span>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* Per-slot image fields (kept URL + synced file). collectImagesFromForm reads these in order. */}
      {[0, 1, 2].map((i) => (
        <div key={`slot-${i}`} className="hidden">
          <input type="hidden" name={`imageUrl${i}`} value={photos[i]?.url ?? ""} readOnly />
          <input ref={slotRefs[i]} type="file" name={`imageFile${i}`} accept="image/*" tabIndex={-1} />
        </div>
      ))}
      <input ref={addRef} type="file" accept="image/*" multiple onChange={onAddPhotos} className="hidden" />

      {/* Photos + scan — photo-first, driving auto-fill */}
      <div>
        <label className="mb-1 block text-sm font-medium text-olive-800">Photos</label>
        <p className="mb-2 text-xs text-olive-500">Add up to 3 photos — the first is the main photo. We&apos;ll try to identify the product and fill in the form.</p>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => addRef.current?.click()} disabled={photos.length >= 3} className="inline-flex items-center gap-2 rounded-lg border border-olive-200 bg-olive-50/50 px-4 py-2.5 text-sm font-medium text-olive-700 hover:bg-olive-50 disabled:opacity-50">
            <Camera className="h-5 w-5" /> Add or take photos
          </button>
          <button type="button" onClick={() => setScanning(true)} className="inline-flex items-center gap-2 rounded-lg border border-olive-200 bg-olive-50/50 px-4 py-2.5 text-sm font-medium text-olive-700 hover:bg-olive-50">
            <ScanBarcode className="h-5 w-5" /> Scan barcode
          </button>
          {identifying ? <span className="inline-flex items-center gap-1.5 text-sm text-olive-600"><Sparkles className="h-4 w-4 animate-pulse" /> Analyzing…</span> : null}
        </div>

        {photos.length ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {photos.map((p, i) => (
              <div key={p.key} className="relative h-24 w-24 overflow-hidden rounded-lg border border-olive-100 bg-olive-50">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.preview} alt="" onClick={() => setLightbox(p.preview)} title="Click to view full size" className="h-full w-full cursor-zoom-in object-cover" />
                {i === 0 ? <span className="absolute left-1 top-1 rounded bg-olive-900/85 px-1.5 py-0.5 text-[10px] font-medium text-white">Main</span> : (
                  <button type="button" onClick={() => makeMain(p.key)} title="Make main" className="absolute left-1 top-1 rounded bg-white/85 p-0.5 text-olive-600 hover:text-olive-900"><Star className="h-3.5 w-3.5" /></button>
                )}
                <button type="button" onClick={() => removePhoto(p.key)} aria-label="Remove photo" className="absolute right-1 top-1 rounded-full bg-white/85 p-0.5 text-olive-500 hover:text-red-700"><X className="h-3.5 w-3.5" /></button>
                {identifying && i === 0 ? <span className="pointer-events-none absolute inset-x-0 h-0.5 bg-gradient-to-r from-transparent via-emerald-400 to-transparent shadow-[0_0_8px_2px_rgba(16,185,129,0.6)]" style={{ animation: "lvScanSweep 1.5s ease-in-out infinite" }} /> : null}
              </div>
            ))}
          </div>
        ) : null}
        {lightbox ? (
          <div
            onClick={() => setLightbox(null)}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4"
            role="dialog"
            aria-modal="true"
          >
            <button type="button" onClick={() => setLightbox(null)} aria-label="Close preview" className="absolute right-4 top-4 rounded-full bg-white/90 p-1.5 text-olive-700 hover:text-olive-900">
              <X className="h-5 w-5" />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={lightbox} alt="Full-size preview" onClick={(e) => e.stopPropagation()} className="max-h-[90vh] max-w-[90vw] rounded-lg object-contain shadow-2xl" />
          </div>
        ) : null}
        {aiNote ? <p className="mt-2 text-xs text-olive-500">{aiNote}</p> : null}

        {mainPhoto ? (
          <div className="mt-3 rounded-lg border border-olive-100 bg-olive-50/40 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => void runEnhance({ tier: "flare", mode: "clean" })} disabled={enhancing !== null} className="inline-flex items-center gap-2 rounded-lg border border-olive-300 bg-white px-3 py-2 text-sm font-medium text-olive-800 hover:bg-olive-50 disabled:opacity-60">
                <Wand2 className="h-4 w-4" /> {enhancing === "clean" ? "Enhancing…" : "Enhance photo"}
              </button>
              <button type="button" onClick={() => void runEnhance({ tier: "sunburst", mode: "transparent" })} disabled={enhancing !== null} title="Cut the product out onto a transparent background — best for low-quality photos or PNGs with ugly backgrounds" className="inline-flex items-center gap-2 rounded-lg border border-sky-300 bg-sky-50 px-3 py-2 text-sm font-medium text-sky-700 hover:bg-sky-100 disabled:opacity-60">
                <Scissors className="h-4 w-4" /> {enhancing === "transparent" ? "Removing…" : "Remove background"}
              </button>
              {canUndo ? (
                <button type="button" onClick={undoEnhance} className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium text-olive-500 hover:text-olive-800">
                  <Undo2 className="h-3.5 w-3.5" /> Undo
                </button>
              ) : null}
            </div>
            <p className="mt-2 text-xs text-olive-500">Clean white studio background or a transparent cut-out — label straightened, dents &amp; blemishes smoothed, your branding, text, colors and weight kept exactly as-is. You can enhance while the item is still being identified.</p>
            {enhancing ? <EnhanceBar mode={enhancing} /> : null}
            {enhanceNote ? <p className="mt-2 text-xs text-olive-600">{enhanceNote}</p> : null}
          </div>
        ) : null}
      </div>

      {/* Barcode */}
      <div>
        <label htmlFor="barcode" className="mb-1 block text-sm font-medium text-olive-800">Barcode (EAN-13 / UPC)</label>
        <div className="flex gap-2">
          <input id="barcode" name="barcode" value={barcode} inputMode="numeric" autoComplete="off" onChange={(e) => setBarcode(e.target.value.replace(/[^0-9]/g, ""))} onKeyDown={onBarcodeKey} placeholder="Scan, or type and press Enter" className={inputClass} />
          <button type="button" onClick={() => void lookupBarcode(barcode)} className="h-10 shrink-0 rounded-lg border border-olive-200 px-4 text-sm font-medium text-olive-700 hover:bg-olive-50">Look up</button>
        </div>
        {catalogHit ? (
          <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs text-emerald-800">
            Already in catalog —
            <a href={`/admin/products/${catalogHit.slug}`} className="inline-flex items-center gap-1 font-medium underline">{catalogHit.name} <ExternalLink className="h-3 w-3" /></a>
          </p>
        ) : lookupNote ? <p className="mt-2 text-xs text-olive-500">{lookupNote}</p> : null}
      </div>

      {/* Name / Category / Brand / Country */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <div className="mb-1 flex items-center justify-between">
            <label htmlFor="name" className="block text-sm font-medium text-olive-800">Name *</label>
            <button type="button" onClick={suggestClean} className="text-xs font-medium text-olive-600 hover:text-olive-900 hover:underline">Suggest clean name</button>
          </div>
          <input id="name" name="name" required value={nameValue} onChange={(e) => { setNameValue(e.target.value); setSuggestion(null); }} className={inputClass} />
          {suggestion ? (
            <p className="mt-1 text-xs text-olive-600">
              Suggested: <span className="font-medium text-olive-800">{suggestion}</span>{" "}
              <button type="button" onClick={() => { setNameValue(suggestion); setSuggestion(null); }} className="font-medium text-emerald-700 underline underline-offset-2 hover:text-emerald-800">Use</button>{" · "}
              <button type="button" onClick={() => setSuggestion(null)} className="text-olive-400 hover:text-olive-700">Dismiss</button>
            </p>
          ) : null}
          {dupMatches.length ? (
            <p className="mt-1 text-xs text-amber-700">
              Looks like{" "}
              <a href={`/admin/products/${dupMatches[0].slug}`} target="_blank" rel="noreferrer" className="font-medium underline underline-offset-2">{dupMatches[0].name}</a>
              {dupMatches.length > 1 ? ` (and ${dupMatches.length - 1} more)` : ""} already exists — open it?
            </p>
          ) : null}
        </div>
        <div>
          <label htmlFor="categorySlug" className="mb-1 block text-sm font-medium text-olive-800">Category *</label>
          <select ref={categoryRef} id="categorySlug" name="categorySlug" required defaultValue={product?.categorySlug ?? ""} className={inputClass}>
            <option value="" disabled>Choose…</option>
            {categories.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="brand" className="mb-1 block text-sm font-medium text-olive-800">Brand</label>
          <input ref={brandRef} id="brand" name="brand" list="brand-options" defaultValue={product?.brand ?? ""} placeholder="No brand" className={inputClass} />
          <datalist id="brand-options">{brands.map((b) => <option key={b} value={b} />)}</datalist>
        </div>
        <div>
          <label htmlFor="origin" className="mb-1 block text-sm font-medium text-olive-800">Country of origin</label>
          <input ref={originRef} id="origin" name="origin" list="country-options" defaultValue={product?.origin ?? ""} placeholder="Type or choose…" className={inputClass} />
          <datalist id="country-options">{countries.map((c) => <option key={c} value={c} />)}</datalist>
        </div>
      </div>

      {/* SKU (primary) + Ribbon */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="sku" className="mb-1 block text-sm font-medium text-olive-800">SKU</label>
          {isEdit ? (
            <input id="sku" value={primarySku} readOnly className={`${inputClass} bg-olive-50 text-olive-500`} />
          ) : (
            <input ref={skuRef} id="sku" name="sku" placeholder="auto if blank" className={inputClass} />
          )}
        </div>
        <div>
          <label htmlFor="ribbon" className="mb-1 block text-sm font-medium text-olive-800">Ribbon / badge</label>
          <input ref={ribbonRef} id="ribbon" name="ribbon" defaultValue={product?.ribbon ?? ""} placeholder="e.g. Best Seller" className={inputClass} />
        </div>
      </div>

      {/* Options & case sizes — one table for every size (§7) */}
      <div>
        <div className="mb-1 flex items-center justify-between">
          <p className="text-sm font-medium text-olive-800">Options &amp; case sizes</p>
          <button type="button" onClick={addSize} className="inline-flex items-center gap-1 rounded-lg border border-olive-200 px-2.5 py-1 text-xs font-medium text-olive-700 hover:bg-olive-50">
            <Plus className="h-3.5 w-3.5" /> Add size
          </button>
        </div>
        <p className="mb-2 text-xs text-olive-500">Unit size is the weight/volume of one item (e.g. “70 g”). Units per case is how many ship in a wholesale case. Leave price blank for “On request”.</p>
        <div className="space-y-2">
          {sizeRows.map((r) => {
            const amountName = r.sku ? `sizeAmount__${r.sku}` : "newSizeAmount";
            const unitName = r.sku ? `sizeUnit__${r.sku}` : "newSizeUnit";
            const caseFieldName = r.sku ? `case__${r.sku}` : "newCase";
            const priceFieldName = r.sku ? `price__${r.sku}` : "newPrice";
            return (
              <div key={r.key} className="rounded-lg border border-olive-100 bg-olive-50/40 p-3">
                <div className="grid gap-3 sm:grid-cols-4">
                  <label className="block">
                    <span className="mb-1 block text-xs text-olive-600">Unit size</span>
                    <input name={amountName} value={r.amount} onChange={(e) => setSize(r.key, { amount: e.target.value })} inputMode="decimal" placeholder="e.g. 70" className="h-9 w-full rounded-lg border border-olive-200 px-3 text-sm" />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs text-olive-600">Unit</span>
                    <select name={unitName} value={r.unit} onChange={(e) => setSize(r.key, { unit: e.target.value })} className="h-9 w-full rounded-lg border border-olive-200 px-2 text-sm">
                      <option value="">— none —</option>
                      {UNIT_OPTIONS.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs text-olive-600">Units per case</span>
                    <input name={caseFieldName} value={r.cases} onChange={(e) => setSize(r.key, { cases: e.target.value })} inputMode="numeric" placeholder="—" className="h-9 w-full rounded-lg border border-olive-200 px-3 text-sm placeholder:text-olive-300" />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs text-olive-600">Price each (USD)</span>
                    <input name={priceFieldName} value={r.price} onChange={(e) => setSize(r.key, { price: e.target.value })} inputMode="decimal" placeholder="On request" className="h-9 w-full rounded-lg border border-olive-200 px-3 text-sm placeholder:text-olive-300" />
                  </label>
                </div>
                <div className="mt-2 flex items-center justify-between">
                  <span className="text-[11px] text-olive-400">{r.sku ?? "new size"}</span>
                  {!r.sku && sizeRows.length > 1 ? (
                    <button type="button" onClick={() => removeSize(r.key)} className="inline-flex items-center gap-1 text-[11px] text-olive-500 hover:text-red-700">
                      <Trash2 className="h-3.5 w-3.5" /> Remove
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Description */}
      <div>
        <label htmlFor="description" className="mb-1 block text-sm font-medium text-olive-800">Description</label>
        <textarea ref={descRef} id="description" name="description" rows={3} defaultValue={product?.description ?? ""} className={`${inputClass} h-auto py-2`} />
      </div>

      {/* Flags */}
      <div className="flex flex-wrap gap-6">
        {isEdit ? (
          <>
            <label className="flex items-center gap-2 text-sm text-olive-800"><input type="checkbox" name="isActive" defaultChecked={product?.isActive ?? true} className="h-4 w-4 accent-olive-800" /> Visible on store</label>
            <label className="flex items-center gap-2 text-sm text-olive-800"><input type="checkbox" name="isFeatured" defaultChecked={product?.isFeatured ?? false} className="h-4 w-4 accent-olive-800" /> Featured (home best-sellers)</label>
            <label className="flex items-center gap-2 text-sm text-olive-800">
              Availability
              <select name="availability" defaultValue={product?.availability ?? "AVAILABLE"} className="h-8 rounded-lg border border-olive-200 px-2 text-sm">
                <option value="AVAILABLE">Available</option>
                <option value="LIMITED">Limited</option>
                <option value="UNAVAILABLE">Unavailable</option>
              </select>
            </label>
          </>
        ) : null}
        <label className="flex items-center gap-2 text-sm text-olive-800"><input ref={fragileRef} type="checkbox" name="fragile" defaultChecked={product?.isFragile ?? false} className="h-4 w-4 accent-olive-800" /> Fragile (glass bottle / breakable)</label>
      </div>

      {/* Tags (PRODUCT_TAGS §1) — edit mode; saved immediately, independent of the form */}
      {isEdit && product ? <ProductTags slug={product.slug} tags={tags ?? []} typeOptions={typeOptions ?? []} /> : null}

      {errorMessage ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{errorMessage}</p> : null}
      {isEdit && state.status === "error" ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.message}</p> : null}
      {isEdit && state.status === "success" ? <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Published — the store now shows these changes.</p> : null}

      {/* Sticky action bar on mobile; inline on desktop */}
      <div className="sticky bottom-0 z-10 -mx-6 -mb-6 border-t border-olive-100 bg-white/95 px-6 py-3 backdrop-blur sm:static sm:mx-0 sm:mb-0 sm:border-0 sm:bg-transparent sm:px-0 sm:py-0 sm:backdrop-blur-none">
        {isEdit ? <EditSave /> : (
          <button type="submit" className="h-11 w-full rounded-lg bg-olive-900 px-6 text-sm font-medium text-white hover:bg-olive-800 sm:w-auto">Create product</button>
        )}
      </div>

      {/* Enhanced result pop-up */}
      {enhanced ? (
        <div className="fixed inset-0 z-[55] flex items-center justify-center bg-black/70 p-4 sm:p-8" onClick={() => { if (!enhancing) setEnhanced(null); }}>
          <div className="flex w-full max-w-3xl flex-col items-center" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 flex w-full items-center justify-between text-white/90">
              <span className="inline-flex items-center gap-2 text-sm font-medium">
                {enhanced.mode === "transparent" ? <><Scissors className="h-4 w-4" /> Transparent cut-out</> : <>Enhanced · {enhanced.tier === "sunburst" ? "high quality" : "quick clean-up"}</>}
                {enhanced.cost != null ? <span className="text-white/60">~${enhanced.cost.toFixed(4)}</span> : null}
              </span>
              <button type="button" onClick={() => setEnhanced(null)} disabled={enhancing !== null} aria-label="Close" className="text-white/70 hover:text-white disabled:opacity-40"><X className="h-6 w-6" /></button>
            </div>
            <div className="relative w-full overflow-hidden rounded-xl" style={enhanced.mode === "transparent" ? CHECKER : { background: "#fff" }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={enhanced.url} alt={enhanced.mode === "transparent" ? "Cut-out product" : "Enhanced product"} className="mx-auto max-h-[70vh] w-auto max-w-full object-contain" />
              {enhancing ? <div className="absolute inset-0 flex items-center justify-center bg-white/75 text-sm font-medium text-olive-800"><Sparkles className="mr-2 h-5 w-5 animate-pulse" /> {enhancing === "transparent" ? "Removing background…" : "Enhancing at high quality…"}</div> : null}
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
              <button type="button" onClick={() => void keepEnhanced()} disabled={enhancing !== null} className="inline-flex items-center gap-1.5 rounded-lg bg-olive-900 px-6 py-2.5 text-sm font-medium text-white hover:bg-olive-800 disabled:opacity-50"><Check className="h-4 w-4" /> Keep</button>
              <button type="button" onClick={() => setEnhanced(null)} disabled={enhancing !== null} className="rounded-lg border border-white/40 bg-white/10 px-6 py-2.5 text-sm font-medium text-white hover:bg-white/20 disabled:opacity-50">Cancel</button>
              {enhanced.mode === "clean" ? (
                <button type="button" onClick={() => setShowFeedback(true)} disabled={enhancing !== null} className="inline-flex items-center gap-1.5 rounded-lg border border-white/40 bg-white/10 px-6 py-2.5 text-sm font-medium text-white hover:bg-white/20 disabled:opacity-50"><Wand2 className="h-4 w-4" /> {enhancing ? "Working…" : "Make it better"}</button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {showFeedback ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4" onClick={() => setShowFeedback(false)}>
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-display text-lg text-olive-900">What&apos;s wrong with it?</h3>
            <p className="mt-1 text-xs text-olive-500">A quick note — we&apos;ll redo it at high quality from your original photo.</p>
            <textarea value={feedback} onChange={(e) => setFeedback(e.target.value)} rows={3} autoFocus placeholder="e.g. label is blurry, background still grey" className="mt-3 w-full rounded-lg border border-olive-200 px-3 py-2 text-sm focus:border-olive-500 focus:outline-none" />
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={() => { setShowFeedback(false); void runEnhance({ tier: "sunburst", mode: "clean", feedback: feedback.trim() }); }} disabled={!feedback.trim()} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-olive-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-olive-800 disabled:opacity-50"><Wand2 className="h-4 w-4" /> Make it better</button>
              <button type="button" onClick={() => setShowFeedback(false)} className="rounded-lg border border-olive-200 px-4 py-2.5 text-sm text-olive-700 hover:bg-olive-50">Cancel</button>
            </div>
          </div>
        </div>
      ) : null}

      {scanning ? <BarcodeScanner onClose={() => setScanning(false)} onDetected={(code) => { setScanning(false); void lookupBarcode(code); }} /> : null}

      {/* "Is this the item?" popup */}
      {showPopup ? (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 sm:p-8" onClick={() => setShowPopup(false)}>
          <div className="mt-2 w-full max-w-lg rounded-2xl bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-olive-100 px-4 py-3">
              <h3 className="inline-flex items-center gap-2 font-display text-lg text-olive-900"><Sparkles className="h-5 w-5 text-olive-700" /> Is this the item?</h3>
              <button type="button" onClick={() => setShowPopup(false)} aria-label="Close" className="text-olive-400 hover:text-olive-700"><X className="h-5 w-5" /></button>
            </div>
            <div className="max-h-[70vh] overflow-y-auto px-4 py-3">
              {photos[0] ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={photos[0].preview} alt="" className="mb-3 h-32 w-full rounded-lg border border-olive-100 bg-olive-50 object-contain" />
              ) : null}
              {catalogHit ? (
                <p className="mb-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs text-emerald-800">This barcode is already in the catalog — <a href={`/admin/products/${catalogHit.slug}`} className="font-medium underline">{catalogHit.name}</a>.</p>
              ) : null}
              <div className="space-y-2.5">
                {ROW_META.map(({ key, label }) => {
                  const row = rows[key];
                  const tag = row.source ? SOURCE_TAG[row.source] : null;
                  return (
                    <div key={key}>
                      <div className="mb-0.5 flex items-center gap-2">
                        <label className="text-xs font-medium text-olive-600">{label}</label>
                        {tag ? <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${tag.cls}`}>{tag.label}</span> : null}
                      </div>
                      {key === "categorySlug" ? (
                        <select value={row.value} onChange={(e) => setRowValue(key, e.target.value)} className={inputClass}><option value="">— choose —</option>{categories.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}</select>
                      ) : (
                        <input value={row.value} onChange={(e) => setRowValue(key, e.target.value)} inputMode={key === "barcode" || key === "piecesPerCase" ? "numeric" : undefined} placeholder="—" className={inputClass} />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="flex gap-2 border-t border-olive-100 px-4 py-3">
              <button type="button" onClick={apply} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-olive-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-olive-800"><Check className="h-4 w-4" /> Yes, fill it in</button>
              <button type="button" onClick={() => setShowPopup(false)} className="rounded-lg border border-olive-200 px-4 py-2.5 text-sm text-olive-700 hover:bg-olive-50">No</button>
            </div>
          </div>
        </div>
      ) : null}
    </form>
  );
}

// Glowing 0→95% bar shown while an enhance / background-removal runs (~20s, no
// progress events from the API). Independent of the identify scan, so both can
// animate at once.
function EnhanceBar({ mode }: { mode: "clean" | "transparent" }) {
  const [pct, setPct] = useState(3);
  useEffect(() => {
    const start = Date.now();
    const DURATION = 20000;
    const t = window.setInterval(() => {
      const elapsed = Date.now() - start;
      const p = 95 * (1 - Math.pow(1 - Math.min(elapsed / DURATION, 1), 2));
      setPct(Math.max(3, p));
    }, 120);
    return () => window.clearInterval(t);
  }, []);
  return (
    <div className="mt-2.5">
      <div className="mb-1 text-[11px] font-semibold tracking-wide text-indigo-700">
        {mode === "transparent" ? "Removing background" : "Enhancing"}… <span className="tabular-nums">{Math.round(pct)}%</span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-indigo-100/80">
        <div
          className="h-full animate-pulse rounded-full bg-gradient-to-r from-indigo-400 via-indigo-600 to-fuchsia-500 transition-[width] duration-150 ease-out"
          style={{ width: `${pct}%`, boxShadow: "0 0 12px 2px rgba(99,102,241,0.85), 0 0 4px 1px rgba(217,70,239,0.7)" }}
        />
      </div>
    </div>
  );
}
