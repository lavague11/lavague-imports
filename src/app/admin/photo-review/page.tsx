import { redirect } from "next/navigation";

import { EnhanceAllButton } from "@/components/admin/enhance-all";
import { PhotoTile } from "@/components/admin/photo-tile";
import { getCurrentUser } from "@/lib/auth";
import { getPrisma } from "@/lib/db";

// Photo review (#8): sourced product photos awaiting approval. Nothing here is
// live on a product until approved. Photos are GROUPED BY PRODUCT so an original
// and its AI-enhanced copy sit in the same card, never as duplicate cards.
// HIGH-confidence items are the normal queue; MEDIUM/LOW are flagged.

export const dynamic = "force-dynamic";

const CONF_ORDER: Record<string, number> = { high: 0, medium: 1, low: 2 };

export default async function PhotoReviewPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/admin/login");
  if (user.role !== "ADMIN") redirect("/admin");
  const prisma = getPrisma();
  if (!prisma) return <p className="text-olive-700">Database not connected.</p>;

  const sp = await searchParams;
  const done = sp.done === "1";
  const enhanced = sp.enhanced === "1";
  const errorCode = typeof sp.error === "string" ? sp.error : null;

  const pending = await prisma.pendingProductPhoto.findMany({
    where: { status: "pending" },
    include: {
      product: {
        select: { id: true, slug: true, name: true, brand: true, variants: { orderBy: { position: "asc" }, take: 1, select: { sku: true } } },
      },
    },
    orderBy: [{ createdAt: "asc" }],
  });

  // Group by product; originals before enhanced, then by confidence.
  const groups = new Map<string, { name: string; brand: string | null; sku: string | null; photos: typeof pending }>();
  for (const p of pending) {
    const g = groups.get(p.productId) ?? { name: p.product.name, brand: p.product.brand, sku: p.product.variants[0]?.sku ?? null, photos: [] as typeof pending };
    g.photos.push(p);
    groups.set(p.productId, g);
  }
  for (const g of groups.values()) {
    g.photos.sort((a, b) => {
      const ea = a.note?.startsWith("AI-enhanced") ? 1 : 0;
      const eb = b.note?.startsWith("AI-enhanced") ? 1 : 0;
      if (ea !== eb) return ea - eb; // original first, enhanced after
      return (CONF_ORDER[a.confidence] ?? 9) - (CONF_ORDER[b.confidence] ?? 9);
    });
  }
  const groupList = [...groups.values()].sort((a, b) => a.name.localeCompare(b.name));

  const counts = {
    high: pending.filter((p) => p.confidence === "high").length,
    medium: pending.filter((p) => p.confidence === "medium").length,
    low: pending.filter((p) => p.confidence === "low").length,
    products: groups.size,
  };
  const [approvedCount, rejectedCount] = await Promise.all([
    prisma.pendingProductPhoto.count({ where: { status: "approved" } }),
    prisma.pendingProductPhoto.count({ where: { status: "rejected" } }),
  ]);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl text-olive-900">Photo review</h1>
          <p className="mt-1 text-sm text-olive-600">
            Sourced photos awaiting approval, grouped by product. Nothing goes live until you approve it. Use ✨ Enhance to clean up a low-res shot before approving.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <EnhanceAllButton
            jobs={pending
              .filter((p) => !p.note?.startsWith("AI-enhanced"))
              .map((p) => ({ id: p.id, mediaUrl: p.mediaUrl, name: p.product.name }))}
          />
          {counts.high > 0 ? (
            <form action="/admin/photo-review/apply" method="post">
              <input type="hidden" name="action" value="approveAllHigh" />
              <button className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800">
                Approve all {counts.high} high-confidence
              </button>
            </form>
          ) : null}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2 text-sm">
        <span className="rounded-full bg-olive-100 px-3 py-1 text-olive-700">{counts.products} products</span>
        <span className="rounded-full bg-emerald-100 px-3 py-1 text-emerald-800">{counts.high} high</span>
        <span className="rounded-full bg-amber-100 px-3 py-1 text-amber-800">{counts.medium} medium</span>
        <span className="rounded-full bg-red-100 px-3 py-1 text-red-700">{counts.low} low</span>
        <span className="rounded-full bg-olive-100 px-3 py-1 text-olive-700">{approvedCount} approved</span>
        <span className="rounded-full bg-olive-50 px-3 py-1 text-olive-500">{rejectedCount} rejected</span>
      </div>

      {done ? <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Updated.</p> : null}
      {enhanced ? <p className="mt-3 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm text-indigo-800">Enhanced copy saved under its product — approve the one you want.</p> : null}
      {errorCode ? (
        <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {errorCode === "no-openai" ? "OpenAI key not configured in the vault." : errorCode === "enhance-failed" ? "Enhancement failed — try again." : "Something went wrong."}
        </p>
      ) : null}

      {groupList.length === 0 ? (
        <div className="mt-6 rounded-xl border border-olive-100 bg-white p-10 text-center text-olive-600">Nothing waiting for review.</div>
      ) : (
        <div className="mt-5 flex flex-col gap-5">
          {groupList.map((g) => (
            <section key={g.name} className="rounded-xl border border-olive-100 bg-olive-50/30 p-3">
              <div className="mb-2 flex items-baseline justify-between gap-2 px-1">
                <h2 className="text-sm font-semibold text-olive-900">
                  {g.name}
                  {g.brand ? <span className="ml-2 font-normal text-olive-500">{g.brand}</span> : null}
                </h2>
                <span className="text-xs text-olive-500">{g.photos.length} photo{g.photos.length > 1 ? "s" : ""}{g.sku ? ` · ${g.sku}` : ""}</span>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {g.photos.map((p) => (
                  <PhotoTile
                    key={p.id}
                    id={p.id}
                    productName={p.product.name}
                    mediaUrl={p.mediaUrl}
                    originalMediaUrl={p.originalMediaUrl}
                    sourceUrl={p.sourceUrl}
                    confidence={p.confidence}
                    width={p.width}
                    height={p.height}
                    note={p.note}
                    sku={g.sku}
                    isEnhanced={Boolean(p.note?.startsWith("AI-enhanced"))}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
