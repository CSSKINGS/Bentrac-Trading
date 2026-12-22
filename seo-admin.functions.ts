import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireAdmin } from "./admin-middleware";
import { logActivity } from "./admin.server";
import { isWebLink, parseBusiness, seoPages, type PageSeo } from "./site";

const pagePaths = seoPages.map((page) => page.path) as [string, ...string[]];

function savedPages(value: unknown): Record<string, PageSeo> {
  if (!value || typeof value !== "object") return {};
  const out: Record<string, PageSeo> = {};
  for (const [path, entry] of Object.entries(value as Record<string, unknown>)) {
    if (!entry || typeof entry !== "object") continue;
    const raw = entry as Record<string, unknown>;
    out[path] = {
      title: typeof raw["title"] === "string" ? raw["title"] : "",
      description: typeof raw["description"] === "string" ? raw["description"] : "",
      noindex: raw["noindex"] === true,
    };
  }
  return out;
}

export const getSeoSettings = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .handler(async ({ context }) => {
    const db = context.supabase;
    const live = () => db.from("products").select("id", { count: "exact", head: true }).eq("is_published", true).eq("is_archived", false).is("deleted_at", null);
    const [content, categories, total, noDescription, unverified, names, images] = await Promise.all([
      db.from("site_content").select("key, content").in("key", ["business", "seo_pages"]),
      db.from("categories").select("id, name, slug, description, seo_title, seo_description, is_published").order("sort_order"),
      live(),
      live().eq("description", ""),
      live().eq("is_verified", false),
      db.from("products").select("id, name").eq("is_published", true).eq("is_archived", false).is("deleted_at", null).order("name").limit(5000),
      db.from("product_images").select("product_id, alt_text, products!inner(is_published, is_archived, deleted_at)").eq("products.is_published", true).eq("products.is_archived", false).is("products.deleted_at", null).limit(5000),
    ]);
    if (content.error || categories.error) throw new Error("The search settings could not be loaded.");
    const records = Object.fromEntries((content.data ?? []).map((row) => [row.key, row.content]));
    // Two products with the same name would get the same search title.
    const seen = new Map<string, number>();
    for (const row of names.data ?? []) { const key = row.name.trim().toLowerCase(); seen.set(key, (seen.get(key) ?? 0) + 1); }
    const duplicateNames = (names.data ?? []).filter((row) => (seen.get(row.name.trim().toLowerCase()) ?? 0) > 1).map((row) => ({ id: row.id, name: row.name })).slice(0, 30);
    const withPicture = new Set((images.data ?? []).map((row) => row.product_id));
    return {
      business: parseBusiness(records["business"]),
      pages: savedPages(records["seo_pages"]),
      categories: (categories.data ?? []).map((row) => ({ id: row.id, name: row.name, slug: row.slug, description: row.description, seoTitle: row.seo_title, seoDescription: row.seo_description, isPublished: row.is_published })),
      checks: {
        liveProducts: total.count ?? 0,
        withoutDescription: noDescription.count ?? 0,
        hiddenFromSearch: unverified.count ?? 0,
        withoutPicture: Math.max(0, (total.count ?? 0) - withPicture.size),
        picturesWithoutDescription: (images.data ?? []).filter((row) => !row.alt_text.trim()).length,
        duplicateNames,
      },
    };
  });

const line = (max: number) => z.string().trim().max(max).default("");
const businessSchema = z.object({
  name: z.string().trim().min(1).max(120),
  phone: line(30),
  whatsapp: line(20),
  email: z.string().trim().email().max(255),
  streetAddress: line(200),
  locality: z.string().trim().min(1).max(120),
  region: z.string().trim().min(1).max(120),
  postalCode: line(12),
  receivesVisitors: z.boolean(),
  hours: line(600),
  serviceAreas: z.array(z.string().trim().min(1).max(80)).max(60),
  serviceRegions: z.array(z.string().trim().min(1).max(80)).max(20),
  mapsUrl: line(500),
  googleBusinessUrl: line(500),
  googleReviewUrl: line(500),
  googleVerification: line(200),
  bingVerification: line(200),
});

export type BusinessErrors = Partial<Record<"phone" | "whatsapp" | "mapsUrl" | "googleBusinessUrl" | "googleReviewUrl" | "googleVerification" | "bingVerification", string>>;

export const saveBusinessDetails = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((input) => businessSchema.parse(input))
  .handler(async ({ data, context }): Promise<{ ok: true } | { ok: false; fieldErrors: BusinessErrors }> => {
    const fieldErrors: BusinessErrors = {};
    if (data.phone && data.phone.replace(/\D/g, "").length < 9) fieldErrors.phone = "Enter the full phone number.";
    if (data.whatsapp && !/^27\d{9}$/.test(data.whatsapp.replace(/\D/g, ""))) fieldErrors.whatsapp = "Enter the number with the country code and no leading 0, for example 27645176948.";
    for (const key of ["mapsUrl", "googleBusinessUrl", "googleReviewUrl"] as const) if (!isWebLink(data[key])) fieldErrors[key] = "Enter the full link, starting with https://.";
    for (const key of ["googleVerification", "bingVerification"] as const) if (/[<>"\s]/.test(data[key])) fieldErrors[key] = "Paste only the code, not the whole tag.";
    if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
    const content = { ...data, whatsapp: data.whatsapp.replace(/\D/g, "") };
    const { error } = await context.supabase.from("site_content").upsert({ key: "business", content, is_published: true, updated_by: context.userId }, { onConflict: "key" });
    if (error) throw new Error("The business details could not be saved.");
    await logActivity(context.supabase, context.userId, "business_details_updated", "site_content", null, {});
    return { ok: true };
  });

export const savePageSeo = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((input) => z.object({ path: z.enum(pagePaths), title: line(120), description: line(300), noindex: z.boolean().default(false) }).parse(input))
  .handler(async ({ data, context }) => {
    const db = context.supabase;
    const { data: row } = await db.from("site_content").select("content").eq("key", "seo_pages").maybeSingle();
    const pages = savedPages(row?.content);
    if (!data.title && !data.description && !data.noindex) delete pages[data.path];
    else pages[data.path] = { title: data.title, description: data.description, noindex: data.noindex };
    const { error } = await db.from("site_content").upsert({ key: "seo_pages", content: pages, is_published: true, updated_by: context.userId }, { onConflict: "key" });
    if (error) throw new Error("The page details could not be saved.");
    await logActivity(db, context.userId, "page_seo_updated", "site_content", null, { path: data.path });
    return { ok: true as const };
  });

export const saveCategorySeo = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((input) => z.object({ id: z.string().uuid(), seoTitle: line(120), seoDescription: line(300) }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: updated, error } = await context.supabase.from("categories").update({ seo_title: data.seoTitle, seo_description: data.seoDescription }).eq("id", data.id).select("id");
    if (error || !updated || updated.length === 0) throw new Error("The category could not be saved.");
    await logActivity(context.supabase, context.userId, "category_seo_updated", "category", data.id, {});
    return { ok: true as const };
  });
