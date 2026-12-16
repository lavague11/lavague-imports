import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { requireAdmin } from "@/lib/auth";
import { requirePrisma } from "@/lib/db";
import { setActive, setProductsBrand } from "@/lib/admin/products";
import { buildProductWhere, parseProductParams } from "@/lib/admin/product-query";

// Bulk product actions (show / hide / set brand) for the Products table.
// A FULL-PAGE POST → 303 route handler, because Server Actions crash on the live
// Hostinger host ("This page couldn't load"). The BulkBar form posts here.
// Scope: the checked rows, or every product matching the current filter when
// "Select all N results" was chosen (allMatching=1 + filterQs).

export const runtime = "nodejs";

function redirectTo(path: string) {
  return new NextResponse(null, { status: 303, headers: { Location: path } });
}

function safeBack(raw: string): string {
  // Only allow returning to an in-app products URL.
  if (raw.startsWith("/admin/products")) return raw;
  return "/admin/products";
}

export async function POST(request: Request) {
  let user;
  try {
    user = await requireAdmin();
  } catch {
    return redirectTo("/admin/login");
  }

  const fd = await request.formData();
  const action = String(fd.get("action") ?? "");
  const back = safeBack(String(fd.get("back") ?? "/admin/products"));
  const prisma = requirePrisma();

  // Resolve the target slugs.
  let slugs: string[];
  if (fd.get("allMatching") === "1") {
    const params = Object.fromEntries(new URLSearchParams(String(fd.get("filterQs") ?? "")));
    const where = await buildProductWhere(prisma, parseProductParams(params));
    const all = await prisma.product.findMany({ where, select: { slug: true } });
    slugs = all.map((r) => r.slug);
  } else {
    slugs = fd.getAll("slug").filter((s): s is string => typeof s === "string");
  }

  if (!slugs.length) return redirectTo(back);

  try {
    if (action === "setBrand") {
      await setProductsBrand(slugs, String(fd.get("brand") ?? "").trim());
    } else if (action === "show" || action === "hide") {
      await setActive(slugs, action === "show", user.id);
    } else {
      return redirectTo(back);
    }
  } catch (err) {
    console.error("[products] bulk action failed", err);
    return redirectTo(`${back}${back.includes("?") ? "&" : "?"}bulkError=1`);
  }

  revalidatePath("/admin/products");
  revalidatePath("/shop");
  return redirectTo(back);
}
