import { createServerFn } from "@tanstack/react-start";
import { notFound } from "@tanstack/react-router";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireAdmin, requireManager, requireStaff } from "./admin-middleware";
import { bulkActions, canRunBulk, deleteConfirmed, highestRole, needsTypedConfirmation, categoryPictureErrors, publishBlockers, quoteLinesLocked, supplierAllowsImport, type Availability } from "./admin-rules";
import { ensureBrand, logActivity, matchingProductIds, one, productFilter, uniqueSlug, cleanSearch } from "./admin.server";
import { resolveImage } from "./catalogue.server";
import { dedupKey, isPackaging } from "./csv-import";
import { quoteStatuses, type QuoteStatus } from "./types";
import { slugify } from "./utils";

const statusSchema = z.enum(["New", "Under Review", "Quotation Prepared", "Quotation Sent", "Accepted", "Declined", "Completed"]);
const idSchema = z.object({ id: z.string().uuid() });

/* ---------- access ---------- */

export const getAdminStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase.from("user_roles").select("role").eq("user_id", context.userId);
    if (error) throw new Error("Your access could not be checked.");
    const role = highestRole((data ?? []).map((row) => row.role));
    const { data: profile } = await context.supabase.from("profiles").select("display_name").eq("id", context.userId).maybeSingle();
    return { role, isAdmin: role === "admin", displayName: profile?.display_name ?? "" };
  });

export const updateDisplayName = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .inputValidator((input) => z.object({ displayName: z.string().trim().min(1).max(100) }).parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("profiles").update({ display_name: data.displayName, updated_at: new Date().toISOString() }).eq("id", context.userId);
    if (error) throw new Error("Your display name could not be saved.");
    return { ok: true };
  });

// Only an already-authorised administrator can invite the business's approved account.
export const inviteBusinessAdmin = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((input) => z.object({ origin: z.string().url() }).parse(input))
  .handler(async ({ data, context }) => {
    const { getRequest } = await import("@tanstack/react-start/server");
    const requestOrigin = new URL(getRequest().url).origin;
    if (data.origin !== requestOrigin) throw new Error("Invalid invitation destination.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const email = "info@bentractrading.co.za";
    const result = await supabaseAdmin.auth.admin.inviteUserByEmail(email, { redirectTo: `${data.origin}/reset-password` });
    if (result.error || !result.data.user) throw new Error("The invitation could not be sent. The account may already exist; check the Users screen in Lovable Cloud.");
    const id = result.data.user.id;
    const { error } = await supabaseAdmin.from("user_roles").upsert({ user_id: id, role: "admin" }, { onConflict: "user_id,role" });
    if (error) throw new Error("The account was invited, but administrator access could not be assigned.");
    await logActivity(context.supabase, context.userId, "admin_invited", "profile", id);
    return { ok: true };
  });

/* ---------- dashboard ---------- */

export const getDashboard = createServerFn({ method: "GET" })
  .middleware([requireStaff])
  .handler(async ({ context }) => {
    const db = context.supabase;
    const head = { count: "exact" as const, head: true };
    // Customer requests, imports and the activity record are filtered by the database for roles that may not see them.
    const [products, published, archived, recycled, categories, quotes, enquiries, imports, recent, activity, ...byStatus] = await Promise.all([
      db.from("products").select("id", head).eq("is_archived", false).is("deleted_at", null),
      db.from("products").select("id", head).eq("is_archived", false).eq("is_published", true).is("deleted_at", null),
      db.from("products").select("id", head).eq("is_archived", true).is("deleted_at", null),
      db.from("products").select("id", head).not("deleted_at", "is", null),
      db.from("categories").select("id", head),
      db.from("quotes").select("id", head),
      db.from("contact_submissions").select("id", head),
      db.from("import_history").select("id", head),
      db.from("quotes").select("id, reference, full_name, organisation, status, created_at").order("created_at", { ascending: false }).limit(6),
      db.from("activity_logs").select("id, action, entity_type, created_at").order("created_at", { ascending: false }).limit(8),
      ...quoteStatuses.map((status) => db.from("quotes").select("id", head).eq("status", status)),
    ]);
    if (products.error || quotes.error) throw new Error("The dashboard could not be loaded.");
    return {
      counts: {
        products: products.count ?? 0,
        published: published.count ?? 0,
        archived: archived.count ?? 0,
        recycled: recycled.count ?? 0,
        categories: categories.count ?? 0,
        quotes: quotes.count ?? 0,
        enquiries: enquiries.count ?? 0,
        imports: imports.count ?? 0,
      },
      quotesByStatus: quoteStatuses.map((status, index) => ({ status, count: byStatus[index]?.count ?? 0 })),
      recentQuotes: recent.data ?? [],
      activity: activity.data ?? [],
    };
  });

/* ---------- products ---------- */

const productListSchema = z.object({
  q: z.string().trim().max(100).default(""),
  state: z.enum(["active", "published", "draft", "archived", "deleted"]).default("active"),
  page: z.number().int().min(1).max(10000).default(1),
});

type ProductListRow = {
  id: string; name: string; slug: string; code: string | null;
  is_published: boolean; is_featured: boolean; is_archived: boolean; is_demonstrative: boolean;
  is_verified: boolean;
  price: number | null; price_visible: boolean; updated_at: string; deleted_at: string | null;
  categories: { name: string } | null; brands: { name: string } | null;
  product_images: { storage_path: string; sort_order: number }[];
  // Empty for roles that may not see sourcing details.
  product_sourcing: ListSourcing | ListSourcing[] | null;
};
type ListSourcing = { selling_price: number | null; availability: string; suppliers: { name: string } | null };

export const listAdminProducts = createServerFn({ method: "GET" })
  .middleware([requireStaff])
  .inputValidator((input) => productListSchema.parse(input))
  .handler(async ({ data, context }) => {
    const pageSize = 20;
    const from = (data.page - 1) * pageSize;
    let query = context.supabase
      .from("products")
      .select(
        "id, name, slug, code, is_published, is_featured, is_archived, is_demonstrative, is_verified, price, price_visible, updated_at, deleted_at, categories(name), brands(name), product_images(storage_path, sort_order), product_sourcing(selling_price, availability, suppliers(name))",
        { count: "exact" },
      );
    const filter = productFilter(data);
    query = filter.deleted ? query.not("deleted_at", "is", null) : query.is("deleted_at", null);
    if (filter.archived !== null) query = query.eq("is_archived", filter.archived);
    if (filter.published !== null) query = query.eq("is_published", filter.published);
    if (filter.search) query = query.or(filter.search);
    const { data: rows, count, error } = await query
      .order(filter.deleted ? "deleted_at" : "updated_at", { ascending: false })
      .order("id")
      .range(from, from + pageSize - 1);
    if (error) throw new Error("Products could not be loaded.");
    const list = (rows ?? []) as unknown as ProductListRow[];
    const products = await Promise.all(
      list.map(async (row) => {
        const first = [...row.product_images].sort((a, b) => a.sort_order - b.sort_order)[0];
        const sourcing = one(row.product_sourcing);
        return {
          id: row.id,
          name: row.name,
          slug: row.slug,
          code: row.code,
          category: row.categories?.name ?? "",
          brand: row.brands?.name ?? "",
          isPublished: row.is_published,
          isFeatured: row.is_featured,
          isArchived: row.is_archived,
          isDemonstrative: row.is_demonstrative,
          isVerified: row.is_verified,
          hasImage: Boolean(first),
          price: sourcing?.selling_price ?? row.price,
          priceVisible: row.price_visible,
          supplier: sourcing?.suppliers?.name ?? "",
          availability: sourcing?.availability ?? "unknown",
          updatedAt: row.updated_at,
          deletedAt: row.deleted_at,
          image: first ? await resolveImage(first.storage_path) : null,
        };
      }),
    );
    return { products, total: count ?? 0, pageSize };
  });

export const getProductEditor = createServerFn({ method: "GET" })
  .middleware([requireStaff])
  .inputValidator((input) => z.object({ id: z.union([z.literal("new"), z.string().uuid()]) }).parse(input))
  .handler(async ({ data, context }) => {
    const db = context.supabase;
    const [categories, brands, suppliers] = await Promise.all([
      db.from("categories").select("id, name").order("sort_order"),
      db.from("brands").select("id, name").order("name"),
      // Returns nothing for roles that may not see suppliers.
      db.from("suppliers").select("id, name, is_active").order("name"),
    ]);
    const options = { categories: categories.data ?? [], brands: (brands.data ?? []).map((brand) => brand.name), suppliers: suppliers.data ?? [], role: context.role };
    if (data.id === "new") return { ...options, product: null };
    const { data: row, error } = await db
      .from("products")
      .select("*, brands(name), product_images(id, storage_path, alt_text, sort_order), product_specifications(label, value, sort_order)")
      .eq("id", data.id)
      .maybeSingle();
    if (error) throw new Error("The product could not be loaded.");
    if (!row) throw notFound();
    const { data: sourcing } = await db.from("product_sourcing").select("*").eq("product_id", data.id).maybeSingle();
    const full = row as unknown as typeof row & {
      brands: { name: string } | null;
      product_images: { id: string; storage_path: string; alt_text: string; sort_order: number }[];
      product_specifications: { label: string; value: string; sort_order: number }[];
    };
    const images = await Promise.all(
      [...full.product_images]
        .sort((a, b) => a.sort_order - b.sort_order)
        .map(async (image) => ({ id: image.id, alt: image.alt_text, url: await resolveImage(image.storage_path) })),
    );
    return {
      ...options,
      product: {
        id: full.id,
        name: full.name,
        slug: full.slug,
        code: full.code ?? "",
        categoryId: full.category_id,
        brandName: full.brands?.name ?? "",
        description: full.description,
        isPublished: full.is_published,
        isFeatured: full.is_featured,
        isDemonstrative: full.is_demonstrative,
        isVerified: full.is_verified,
        isArchived: full.is_archived,
        updatedAt: full.updated_at,
        deletedAt: full.deleted_at,
        price: sourcing?.selling_price ?? full.price,
        priceVisible: full.price_visible,
        subcategory: full.subcategory,
        packSize: full.pack_size,
        unitOfMeasure: full.unit_of_measure,
        modelNumber: full.model_number,
        seoTitle: full.seo_title,
        seoDescription: full.seo_description,
        sourcing: {
          supplierId: sourcing?.supplier_id ?? "",
          supplierCode: sourcing?.supplier_code ?? "",
          supplierUrl: sourcing?.supplier_url ?? "",
          costPrice: sourcing?.cost_price ?? null,
          markupPercent: sourcing?.markup_percent ?? null,
          availability: (sourcing?.availability ?? "unknown") as Availability,
          lastVerifiedOn: sourcing?.last_verified_on ?? "",
          notes: sourcing?.notes ?? "",
        },
        specifications: [...full.product_specifications]
          .sort((a, b) => a.sort_order - b.sort_order)
          .map(({ label, value }) => ({ label, value })),
        images,
      },
    };
  });

const productSchema = z.object({
  id: z.string().uuid().nullable(),
  expectedUpdatedAt: z.string().max(60).nullable().default(null),
  name: z.string().trim().max(200),
  slug: z.string().trim().max(200).default(""),
  code: z.string().trim().max(80).default(""),
  categoryId: z.string().uuid().nullable(),
  brandName: z.string().trim().max(120).default(""),
  description: z.string().trim().max(5000).default(""),
  isPublished: z.boolean(),
  isFeatured: z.boolean(),
  isDemonstrative: z.boolean(),
  isVerified: z.boolean(),
  price: z.number().min(0).max(99999999).nullable(),
  priceVisible: z.boolean(),
  subcategory: z.string().trim().max(120).default(""),
  packSize: z.string().trim().max(120).default(""),
  unitOfMeasure: z.string().trim().max(60).default(""),
  modelNumber: z.string().trim().max(120).default(""),
  seoTitle: z.string().trim().max(120).default(""),
  seoDescription: z.string().trim().max(300).default(""),
  sourcing: z.object({
    supplierId: z.string().uuid().nullable(),
    supplierCode: z.string().trim().max(120).default(""),
    supplierUrl: z.string().trim().max(500).default(""),
    costPrice: z.number().min(0).max(99999999).nullable(),
    markupPercent: z.number().min(0).max(10000).nullable(),
    availability: z.enum(["unknown", "available", "limited", "unavailable"]).default("unknown"),
    lastVerifiedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
    notes: z.string().trim().max(2000).default(""),
  }),
  specifications: z
    .array(z.object({ label: z.string().trim().min(1).max(120), value: z.string().trim().min(1).max(500) }))
    .max(40),
});

export type ProductFieldErrors = Partial<Record<"name" | "code" | "categoryId" | "isPublished" | "supplierCode" | "supplierUrl" | "form", string>>;
type SaveProductResult = { ok: true; id: string } | { ok: false; fieldErrors: ProductFieldErrors };

const auditedFields = ["name", "code", "category_id", "brand_id", "description", "is_published", "is_featured", "is_demonstrative", "is_verified", "price", "price_visible"] as const;
type AuditValue = string | number | boolean | null;

export const saveProduct = createServerFn({ method: "POST" })
  .middleware([requireManager])
  .inputValidator((input) => productSchema.parse(input))
  .handler(async ({ data, context }): Promise<SaveProductResult> => {
    const db = context.supabase;
    const fieldErrors: ProductFieldErrors = {};
    if (!data.name) fieldErrors.name = "Enter the product name.";
    if (!data.categoryId) fieldErrors.categoryId = "Choose a category.";
    else {
      const { data: category } = await db.from("categories").select("id").eq("id", data.categoryId).maybeSingle();
      if (!category) fieldErrors.categoryId = "This category no longer exists. Choose another.";
    }
    if (data.code) {
      let lookup = db.from("products").select("id, name, deleted_at").ilike("code", data.code.replace(/[\\%_]/g, "\\$&"));
      if (data.id) lookup = lookup.neq("id", data.id);
      const { data: clash, error } = await lookup.limit(1).maybeSingle();
      if (error) throw new Error("The product code could not be checked. Please try again.");
      if (clash) fieldErrors.code = `This code is already used by “${clash.name}”${clash.deleted_at ? " in the recycle bin" : ""}.`;
    }
    const source = data.sourcing;
    if (source.supplierUrl && !/^https?:\/\//i.test(source.supplierUrl)) fieldErrors.supplierUrl = "Enter the full link, starting with https://.";
    if (source.supplierId && source.supplierCode) {
      // The same supplier item may only be listed once, so one product is never imported twice under different names.
      let lookup = db.from("product_sourcing").select("product_id, products(name)").eq("supplier_id", source.supplierId).ilike("supplier_code", source.supplierCode.replace(/[\\%_]/g, "\\$&"));
      if (data.id) lookup = lookup.neq("product_id", data.id);
      const { data: clash } = await lookup.limit(1).maybeSingle();
      const clashName = one((clash as { products?: { name: string } | { name: string }[] | null } | null)?.products ?? null)?.name;
      if (clash) fieldErrors.supplierCode = `This supplier code is already linked to ${clashName ? `“${clashName}”` : "another product"}.`;
    }
    type Before = Record<(typeof auditedFields)[number], AuditValue> & { updated_at: string; deleted_at: string | null };
    let before: Before | null = null;
    if (data.id) {
      const { data: row, error } = await db.from("products").select("name, code, category_id, brand_id, description, is_published, is_featured, is_demonstrative, is_verified, price, price_visible, updated_at, deleted_at").eq("id", data.id).maybeSingle();
      if (error) throw new Error("The product could not be loaded. Please try again.");
      before = row;
      if (!before) fieldErrors.form = "This product no longer exists.";
      else if (before.deleted_at) fieldErrors.form = "This product is in the recycle bin. Restore it before editing.";
      else if (data.expectedUpdatedAt && before.updated_at !== data.expectedUpdatedAt) fieldErrors.form = "Someone else changed this product after you opened it. Reload the page to see their changes before saving yours.";
    }
    // Checked only when a product goes onto the website, so products already published can still be edited.
    if (data.isPublished && !before?.is_published && !fieldErrors.form) {
      let imageCount = 0;
      if (data.id) {
        const { count } = await db.from("product_images").select("id", { count: "exact", head: true }).eq("product_id", data.id);
        imageCount = count ?? 0;
      }
      const blockers = publishBlockers({ name: data.name, categoryId: data.categoryId, imageCount, isVerified: data.isVerified });
      if (blockers.length) fieldErrors.isPublished = `This product cannot be published yet: ${blockers.join(", ")}.`;
    }
    if (Object.keys(fieldErrors).length) return { ok: false, fieldErrors };

    const brandId = await ensureBrand(db, data.brandName, data.isVerified);
    const slug = await uniqueSlug(db, data.slug || data.name, data.id);
    const values = {
      name: data.name,
      slug,
      code: data.code || null,
      category_id: data.categoryId,
      brand_id: brandId,
      description: data.description,
      is_published: data.isPublished,
      is_featured: data.isFeatured,
      is_demonstrative: data.isDemonstrative,
      is_verified: data.isVerified,
      // The products table only ever holds a price that is shown publicly; the private selling price is saved with the sourcing details.
      price: data.priceVisible ? data.price : null,
      price_visible: data.price !== null && data.priceVisible,
      subcategory: data.subcategory,
      pack_size: data.packSize,
      unit_of_measure: data.unitOfMeasure,
      model_number: data.modelNumber,
      seo_title: data.seoTitle,
      seo_description: data.seoDescription,
      updated_at: new Date().toISOString(),
    };
    const fail = async (message: string): Promise<never> => {
      await logActivity(db, context.userId, "product_save_failed", "product", data.id, { code: data.code, name: data.name }, "failed");
      throw new Error(message);
    };
    let id = data.id;
    if (id && before) {
      // Matching the timestamp read above stops two people overwriting each other's changes.
      const { data: updated, error } = await db.from("products").update(values).eq("id", id).eq("updated_at", before.updated_at).select("id");
      if (error?.code === "23505") return { ok: false, fieldErrors: { code: "This code is already used by another product." } };
      if (error) return fail("The product could not be saved.");
      if (!updated?.length) return { ok: false, fieldErrors: { form: "Someone else changed this product while you were saving. Reload the page and try again." } };
    } else {
      const { data: created, error } = await db.from("products").insert(values).select("id").single();
      if (error?.code === "23505") return { ok: false, fieldErrors: { code: "This code is already used by another product." } };
      if (error) return fail("The product could not be created.");
      id = created.id;
    }
    const savedId: string = id;
    const { error: sourcingError } = await db.from("product_sourcing").upsert({
      product_id: savedId,
      supplier_id: source.supplierId,
      supplier_code: source.supplierCode,
      supplier_url: source.supplierUrl,
      cost_price: source.costPrice,
      markup_percent: source.markupPercent,
      selling_price: data.price,
      availability: source.availability,
      last_verified_on: source.lastVerifiedOn,
      notes: source.notes,
      updated_at: new Date().toISOString(),
    });
    if (sourcingError?.code === "23505") return { ok: false, fieldErrors: { supplierCode: "This supplier code is already linked to another product." } };
    if (sourcingError) return fail("The product was saved, but its supplier and price details were not.");
    await db.from("product_specifications").delete().eq("product_id", savedId);
    if (data.specifications.length) {
      const { error } = await db.from("product_specifications").insert(
        data.specifications.map((spec, index) => ({ product_id: savedId, label: spec.label, value: spec.value, sort_order: index })),
      );
      if (error) return fail("The product was saved, but its specifications were not.");
    }
    const changes: Record<string, { from: AuditValue; to: AuditValue }> = {};
    if (before) for (const field of auditedFields) if (before[field] !== values[field]) changes[field] = { from: before[field], to: values[field] };
    await logActivity(db, context.userId, before ? "product_updated" : "product_created", "product", savedId, { code: data.code, name: data.name, changes });
    return { ok: true, id: savedId };
  });

/* ---------- bulk changes, recycle bin ---------- */

const bulkSchema = z.object({
  action: z.enum(bulkActions),
  categoryId: z.string().uuid().nullable().default(null),
  ids: z.array(z.string().uuid()).max(100).default([]),
  filter: z.object({ q: z.string().trim().max(100).default(""), state: productListSchema.shape.state }).nullable().default(null),
  expectedCount: z.number().int().min(1).max(5000),
  confirmation: z.string().max(20).default(""),
});

type BulkSkipped = { code: string | null; name: string; reason: string };
type BulkResult = { ok: true; affected: number; skipped: BulkSkipped[]; missing: number } | { ok: false; message: string };

export const bulkProducts = createServerFn({ method: "POST" })
  .middleware([requireManager])
  .inputValidator((input) => bulkSchema.parse(input))
  .handler(async ({ data, context }): Promise<BulkResult> => {
    const db = context.supabase;
    const ids = data.filter ? await matchingProductIds(db, data.filter) : [...new Set(data.ids)];
    if (ids.length === 0) return { ok: false, message: "No products match this selection any more." };
    if (!canRunBulk(context.role, data.action, ids.length)) throw new Error("Forbidden: your role does not allow this.");
    if (needsTypedConfirmation(data.action, ids.length) && !deleteConfirmed(data.confirmation)) return { ok: false, message: "Type DELETE to confirm." };
    if (data.action === "set_category" && !data.categoryId) return { ok: false, message: "Choose a category." };
    // The number shown in the confirmation must be the number that is changed.
    if (ids.length !== data.expectedCount) return { ok: false, message: `The list changed while you were confirming: ${ids.length} products now match instead of ${data.expectedCount}. Nothing was changed; review the list and try again.` };

    const files: { product_id: string; storage_path: string }[] = [];
    if (data.action === "purge") {
      for (let index = 0; index < ids.length; index += 100) {
        const { data: images } = await db.from("product_images").select("product_id, storage_path").in("product_id", ids.slice(index, index + 100));
        files.push(...(images ?? []));
      }
    }
    const { data: result, error } = await db.rpc("admin_bulk_products", {
      _action: data.action,
      _ids: ids,
      ...(data.categoryId ? { _category_id: data.categoryId } : {}),
    });
    if (error) {
      console.error("bulk product change failed", error.message);
      await logActivity(db, context.userId, `products_${data.action}`, "product", null, { requested: ids.length, error: error.message.slice(0, 300) }, "failed");
      if (error.message.startsWith("Forbidden")) throw new Error(error.message);
      return { ok: false, message: "Nothing was changed because the operation could not be completed. Please try again." };
    }
    const summary = result as unknown as { affected: number; ids: string[]; skipped: BulkSkipped[]; missing: number };
    if (data.action === "purge" && summary.ids.length) {
      const purged = new Set(summary.ids);
      const paths = files.filter((file) => purged.has(file.product_id) && !file.storage_path.startsWith("/")).map((file) => file.storage_path);
      for (let index = 0; index < paths.length; index += 100) await db.storage.from("catalogue-media").remove(paths.slice(index, index + 100));
    }
    return { ok: true, affected: summary.affected, skipped: summary.skipped, missing: summary.missing };
  });

const imageTypes: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export const uploadProductImage = createServerFn({ method: "POST" })
  .middleware([requireManager])
  .inputValidator((input) => {
    if (!(input instanceof FormData)) throw new Error("Invalid upload");
    const file = input.get("file");
    const { productId } = z.object({ productId: z.string().uuid() }).parse({ productId: input.get("productId") });
    if (!(file instanceof File) || file.size === 0) throw new Error("Choose an image to upload.");
    return { productId, file };
  })
  .handler(async ({ data, context }) => {
    const extension = imageTypes[data.file.type];
    if (!extension || data.file.size > 5 * 1024 * 1024) throw new Error("Images must be JPG, PNG or WebP files up to 5 MB.");
    const db = context.supabase;
    const path = `products/${data.productId}/${crypto.randomUUID()}.${extension}`;
    const upload = await db.storage.from("catalogue-media").upload(path, data.file, { contentType: data.file.type });
    if (upload.error) throw new Error("The image could not be uploaded.");
    const { data: product } = await db.from("products").select("name").eq("id", data.productId).maybeSingle();
    const { count } = await db.from("product_images").select("id", { count: "exact", head: true }).eq("product_id", data.productId);
    const { error } = await db.from("product_images").insert({
      product_id: data.productId,
      storage_path: path,
      alt_text: product?.name ?? "",
      sort_order: count ?? 0,
    });
    if (error) {
      await db.storage.from("catalogue-media").remove([path]);
      throw new Error("The image could not be attached to the product.");
    }
    await logActivity(db, context.userId, "product_image_added", "product", data.productId);
    return { ok: true };
  });

export const deleteProductImage = createServerFn({ method: "POST" })
  .middleware([requireManager])
  .inputValidator((input) => idSchema.parse(input))
  .handler(async ({ data, context }) => {
    const db = context.supabase;
    const { data: image } = await db.from("product_images").select("id, product_id, storage_path").eq("id", data.id).maybeSingle();
    if (!image) return { ok: true };
    const { error } = await db.from("product_images").delete().eq("id", image.id);
    if (error) throw new Error("The image could not be removed.");
    if (!image.storage_path.startsWith("/")) await db.storage.from("catalogue-media").remove([image.storage_path]);
    await logActivity(db, context.userId, "product_image_removed", "product", image.product_id);
    return { ok: true };
  });

export const exportProducts = createServerFn({ method: "GET" })
  .middleware([requireStaff])
  .inputValidator((input) => z.object({ offset: z.number().int().min(0).default(0) }).parse(input))
  .handler(async ({ data, context }) => {
    type Row = {
      name: string; code: string | null; description: string; price: number | null;
      subcategory: string; pack_size: string; unit_of_measure: string; model_number: string;
      is_published: boolean; is_featured: boolean; is_archived: boolean;
      categories: { name: string } | null; brands: { name: string } | null;
      product_sourcing: ExportSourcing | ExportSourcing[] | null;
    };
    type ExportSourcing = { supplier_code: string; supplier_url: string; cost_price: number | null; markup_percent: number | null; selling_price: number | null; suppliers: { name: string } | null };
    const page = await context.supabase.from("products")
      .select("name, code, description, price, subcategory, pack_size, unit_of_measure, model_number, is_published, is_featured, is_archived, categories(name), brands(name), product_sourcing(supplier_code, supplier_url, cost_price, markup_percent, selling_price, suppliers(name))")
      .is("deleted_at", null)
      .order("name").order("id")
      .range(data.offset, data.offset + 499);
    if (page.error) throw new Error("The export could not be read. Please try again.");
    const rows = (page.data ?? []) as unknown as Row[];
    // The private columns stay empty for roles that may not see sourcing details.
    return rows.map((row) => ({ row, sourcing: one(row.product_sourcing) })).map(({ row, sourcing }) => ({
      Name: row.name,
      Code: row.code ?? "",
      Category: row.categories?.name ?? "",
      Subcategory: row.subcategory,
      Brand: row.brands?.name ?? "",
      Description: row.description,
      "Pack size": row.pack_size,
      Unit: row.unit_of_measure,
      Model: row.model_number,
      Supplier: sourcing?.suppliers?.name ?? "",
      "Supplier code": sourcing?.supplier_code ?? "",
      "Supplier URL": sourcing?.supplier_url ?? "",
      Cost: sourcing?.cost_price ?? "",
      "Markup %": sourcing?.markup_percent ?? "",
      Price: sourcing?.selling_price ?? row.price ?? "",
      Published: row.is_published ? "yes" : "no",
      Featured: row.is_featured ? "yes" : "no",
      Archived: row.is_archived ? "yes" : "no",
    }));
  });

/* ---------- suppliers (confidential) ---------- */

export const listSuppliers = createServerFn({ method: "GET" })
  .middleware([requireManager])
  .handler(async ({ context }) => {
    const db = context.supabase;
    const [{ data, error }, { data: links }] = await Promise.all([
      db.from("suppliers").select("id, name, website, contact_details, permission_status, permission_note, is_active, updated_at").order("name"),
      db.from("product_sourcing").select("supplier_id").not("supplier_id", "is", null).limit(10000),
    ]);
    if (error) throw new Error("Suppliers could not be loaded.");
    const counts = new Map<string, number>();
    for (const link of links ?? []) if (link.supplier_id) counts.set(link.supplier_id, (counts.get(link.supplier_id) ?? 0) + 1);
    return (data ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      website: row.website,
      contactDetails: row.contact_details,
      permissionConfirmed: row.permission_status === "confirmed",
      permissionNote: row.permission_note,
      isActive: row.is_active,
      updatedAt: row.updated_at,
      products: counts.get(row.id) ?? 0,
    }));
  });

const supplierSchema = z.object({
  id: z.string().uuid().nullable(),
  name: z.string().trim().max(160),
  website: z.string().trim().max(300).default(""),
  contactDetails: z.string().trim().max(1000).default(""),
  permissionConfirmed: z.boolean(),
  permissionNote: z.string().trim().max(1000).default(""),
  isActive: z.boolean(),
});
export type SupplierFieldErrors = Partial<Record<"name" | "website" | "permissionNote", string>>;

export const saveSupplier = createServerFn({ method: "POST" })
  .middleware([requireManager])
  .inputValidator((input) => supplierSchema.parse(input))
  .handler(async ({ data, context }): Promise<{ ok: true } | { ok: false; fieldErrors: SupplierFieldErrors }> => {
    const db = context.supabase;
    const fieldErrors: SupplierFieldErrors = {};
    if (!data.name) fieldErrors.name = "Enter the supplier's name.";
    if (data.website && !/^https?:\/\//i.test(data.website)) fieldErrors.website = "Enter the full address, starting with https://.";
    // A confirmation without a record of who gave it and when cannot be relied on later.
    if (data.permissionConfirmed && !data.permissionNote) fieldErrors.permissionNote = "Note who gave permission and when.";
    if (Object.keys(fieldErrors).length) return { ok: false, fieldErrors };
    const values = {
      name: data.name,
      website: data.website,
      contact_details: data.contactDetails,
      permission_status: data.permissionConfirmed ? "confirmed" : "not_confirmed",
      permission_note: data.permissionNote,
      is_active: data.isActive,
      updated_at: new Date().toISOString(),
    };
    const result = data.id
      ? await db.from("suppliers").update(values).eq("id", data.id).select("id").maybeSingle()
      : await db.from("suppliers").insert(values).select("id").maybeSingle();
    if (result.error?.code === "23505") return { ok: false, fieldErrors: { name: "A supplier with this name already exists." } };
    if (result.error || !result.data) throw new Error("The supplier could not be saved.");
    await logActivity(db, context.userId, data.id ? "supplier_updated" : "supplier_created", "supplier", result.data.id, { name: data.name, permission: values.permission_status, active: data.isActive });
    return { ok: true };
  });

/* ---------- CSV import ---------- */

const importSchema = z.object({
  filename: z.string().trim().min(1).max(200),
  totalRows: z.number().int().min(0).max(100000),
  mode: z.enum(["skip", "update"]),
  issues: z.array(z.object({ line: z.number().int(), message: z.string().max(300) })).max(5000),
  rows: z
    .array(
      z.object({
        line: z.number().int(),
        name: z.string().trim().min(1).max(200),
        code: z.string().trim().max(80),
        category: z.string().trim().max(160),
        brand: z.string().trim().max(120),
        description: z.string().trim().max(5000),
        subcategory: z.string().trim().max(120).default(""),
        packSize: z.string().trim().max(120).default(""),
        unit: z.string().trim().max(60).default(""),
        model: z.string().trim().max(120).default(""),
        supplier: z.string().trim().max(160).default(""),
        supplierCode: z.string().trim().max(120).default(""),
        supplierUrl: z.string().trim().max(500).default(""),
        cost: z.number().min(0).max(99999999).nullable().default(null),
        markup: z.number().min(0).max(10000).nullable().default(null),
        price: z.number().min(0).max(99999999).nullable(),
        published: z.boolean(),
        featured: z.boolean(),
      }),
    )
    .max(2000, "Import at most 2,000 products per file."),
});

const importCheckSchema = z.object({
  rows: z.array(z.object({ line: z.number().int(), name: z.string().trim().min(1).max(200), code: z.string().trim().max(80), category: z.string().trim().max(160), supplier: z.string().trim().max(160).default(""), supplierCode: z.string().trim().max(120).default(""), model: z.string().trim().max(120).default("") })).max(2000),
});

// Compares the file with the catalogue before anything is written, so the preview shows what an import would do.
export const checkImport = createServerFn({ method: "POST" })
  .middleware([requireManager])
  .inputValidator((input) => importCheckSchema.parse(input))
  .handler(async ({ data, context }) => {
    const db = context.supabase;
    const { data: categories } = await db.from("categories").select("name, slug");
    const known = new Set<string>();
    for (const category of categories ?? []) { known.add(category.name.toLowerCase()); known.add(category.slug); }
    const { data: supplierRows } = await db.from("suppliers").select("id, name, permission_status, is_active");
    const suppliers = new Map((supplierRows ?? []).map((supplier) => [supplier.name.toLowerCase(), supplier]));
    const supplierCodes = new Set<string>();
    for (let offset = 0; ; ) {
      const { data: page, error } = await db.from("product_sourcing").select("product_id, supplier_id, supplier_code").not("supplier_id", "is", null).neq("supplier_code", "").order("product_id").range(offset, offset + 999);
      if (error) throw new Error("The catalogue could not be checked. Please try again.");
      for (const link of page ?? []) supplierCodes.add(`${link.supplier_id}:${link.supplier_code.toLowerCase()}`);
      if (!page?.length) break;
      offset += page.length;
    }
    const existing = new Map<string, boolean>();
    const models = new Set<string>();
    for (let offset = 0; ; ) {
      const { data: page, error } = await db.from("products").select("id, code, slug, model_number, deleted_at").order("id").range(offset, offset + 999);
      if (error) throw new Error("The catalogue could not be checked. Please try again.");
      for (const product of page ?? []) {
        if (product.code) existing.set(`code:${product.code.trim().toLowerCase()}`, Boolean(product.deleted_at));
        existing.set(`slug:${product.slug}`, Boolean(product.deleted_at));
        if (product.model_number) models.add(product.model_number.trim().toLowerCase());
      }
      if (!page?.length) break;
      offset += page.length;
    }
    return data.rows.map((row) => {
      if (row.category && !known.has(row.category.toLowerCase()) && !known.has(slugify(row.category))) return { line: row.line, status: "bad_category" as const };
      if (row.supplier) {
        const supplier = suppliers.get(row.supplier.toLowerCase());
        if (!supplier) return { line: row.line, status: "unknown_supplier" as const };
        if (!supplierAllowsImport(supplier)) return { line: row.line, status: "supplier_not_permitted" as const };
      }
      const match = existing.get(dedupKey(row));
      const supplierId = row.supplier ? suppliers.get(row.supplier.toLowerCase())?.id : undefined;
      if (match === undefined && supplierId && row.supplierCode && supplierCodes.has(`${supplierId}:${row.supplierCode.toLowerCase()}`)) return { line: row.line, status: "duplicate_supplier_code" as const };
      if (match === undefined) return { line: row.line, status: row.model && models.has(row.model.toLowerCase()) ? ("duplicate_model" as const) : ("new" as const) };
      return { line: row.line, status: match ? ("recycled" as const) : ("existing" as const) };
    });
  });

export const importProducts = createServerFn({ method: "POST" })
  .middleware([requireManager])
  .inputValidator((input) => importSchema.parse(input))
  .handler(async ({ data, context }) => {
    const db = context.supabase;
    const issues = [...data.issues];
    const { data: categories } = await db.from("categories").select("id, name, slug");
    const categoryIds = new Map<string, string>();
    for (const category of categories ?? []) {
      categoryIds.set(category.name.toLowerCase(), category.id);
      categoryIds.set(category.slug, category.id);
    }
    const { data: supplierRows } = await db.from("suppliers").select("id, name, permission_status, is_active");
    const suppliers = new Map((supplierRows ?? []).map((supplier) => [supplier.name.toLowerCase(), supplier]));
    const byKey = new Map<string, string>();
    const seenSupplierCodes = new Set<string>();
    const brandIds = new Map<string, string | null>();
    let created = 0;
    let updated = 0;
    let skipped = 0;
    for (const row of data.rows) {
      let categoryId: string | null = null;
      if (row.category) {
        categoryId = categoryIds.get(row.category.toLowerCase()) ?? categoryIds.get(slugify(row.category)) ?? null;
        if (!categoryId) {
          issues.push({ line: row.line, message: `Category "${row.category}" does not exist; row not imported.` });
          continue;
        }
      }
      if (isPackaging(row.category, row.subcategory)) {
        issues.push({ line: row.line, message: "Packaging materials are not imported." });
        continue;
      }
      let supplierId: string | null = null;
      if (row.supplier) {
        const supplier = suppliers.get(row.supplier.toLowerCase());
        if (!supplier) {
          issues.push({ line: row.line, message: `Supplier "${row.supplier}" is not in the supplier list; add it under Suppliers first.` });
          continue;
        }
        if (!supplierAllowsImport(supplier)) {
          issues.push({ line: row.line, message: `Supplier "${row.supplier}" has no confirmed permission (or is inactive); row not imported.` });
          continue;
        }
        supplierId = supplier.id;
      }
      try {
        const brandKey = row.brand.toLowerCase();
        if (row.brand && !brandIds.has(brandKey)) brandIds.set(brandKey, await ensureBrand(db, row.brand, false));
        const values = {
          name: row.name,
          code: row.code || null,
          category_id: categoryId,
          brand_id: row.brand ? (brandIds.get(brandKey) ?? null) : null,
          description: row.description,
          subcategory: row.subcategory,
          pack_size: row.packSize,
          unit_of_measure: row.unit,
          model_number: row.model,
          is_featured: row.featured,
          updated_at: new Date().toISOString(),
        };
        const saveSourcing = async (productId: string) => {
          const { error } = await db.from("product_sourcing").upsert({
            product_id: productId,
            ...(supplierId ? { supplier_id: supplierId } : {}),
            ...(row.supplierCode ? { supplier_code: row.supplierCode } : {}),
            ...(row.supplierUrl ? { supplier_url: row.supplierUrl } : {}),
            ...(row.cost !== null ? { cost_price: row.cost } : {}),
            ...(row.markup !== null ? { markup_percent: row.markup } : {}),
            ...(row.price !== null ? { selling_price: row.price } : {}),
            updated_at: new Date().toISOString(),
          });
          if (error) issues.push({ line: row.line, message: error.code === "23505" ? "Saved, but this supplier code is already linked to another product, so the supplier details were not stored." : "Saved, but the supplier and price details were not stored." });
        };
        const draftNote = "Saved unpublished: add an authorised picture and mark the details verified before publishing.";
        const lookupKey = dedupKey(row);
        let existingId = byKey.get(lookupKey);
        if (!existingId) {
          let lookup = db.from("products").select("id, deleted_at");
          if (row.code) lookup = lookup.ilike("code", row.code.replace(/[\\%_]/g, "\\$&"));
          else lookup = lookup.eq("slug", slugify(row.name));
          const found = await lookup.limit(1).maybeSingle();
          if (found.error) throw new Error("Existing products could not be checked.");
          if (found.data?.deleted_at) {
            issues.push({ line: row.line, message: "This product is in the recycle bin; restore it there instead of importing it again." });
            continue;
          }
          existingId = found.data?.id;
          if (existingId) byKey.set(lookupKey, existingId);
        }
        if (existingId) {
          if (data.mode === "skip") {
            skipped += 1;
            issues.push({ line: row.line, message: "Already in the catalogue; skipped." });
            continue;
          }
          // An update never takes a product off the website, and only puts it on when it passes the publishing checks.
          let publish: boolean | null = null;
          if (row.published) {
            const [{ data: current }, { count }] = await Promise.all([
              db.from("products").select("is_published, is_verified, category_id").eq("id", existingId).maybeSingle(),
              db.from("product_images").select("id", { count: "exact", head: true }).eq("product_id", existingId),
            ]);
            const blocked = publishBlockers({ name: row.name, categoryId: categoryId ?? current?.category_id ?? null, imageCount: count ?? 0, isVerified: current?.is_verified ?? false }).length > 0;
            if (current?.is_published) publish = null;
            else if (blocked) issues.push({ line: row.line, message: draftNote });
            else publish = true;
          }
          // A price that is shown on the website must stay in step with the new selling price.
          const { data: shown } = row.price !== null ? await db.from("products").select("price_visible").eq("id", existingId).maybeSingle() : { data: null };
          const { error } = await db.from("products").update({ ...values, ...(publish ? { is_published: true } : {}), ...(shown?.price_visible ? { price: row.price } : {}) }).eq("id", existingId);
          if (error) throw new Error(error.message);
          await saveSourcing(existingId);
          updated += 1;
          continue;
        }
        if (supplierId && row.supplierCode) {
          // The same supplier item under a new name or code is still the same product.
          const supplierKey = `${supplierId}:${row.supplierCode.toLowerCase()}`;
          const { data: linked } = seenSupplierCodes.has(supplierKey) ? { data: { product_id: "" } } : await db.from("product_sourcing").select("product_id").eq("supplier_id", supplierId).ilike("supplier_code", row.supplierCode.replace(/[\\%_]/g, "\\$&")).limit(1).maybeSingle();
          if (linked) {
            issues.push({ line: row.line, message: "Possible duplicate: this supplier code is already linked to another product; not imported." });
            continue;
          }
          seenSupplierCodes.add(supplierKey);
        }
        if (row.model) {
          // The same manufacturer model from another supplier is the same product.
          const { data: twin } = await db.from("products").select("name").ilike("model_number", row.model.replace(/[\\%_]/g, "\\$&")).limit(1).maybeSingle();
          if (twin) {
            issues.push({ line: row.line, message: `Possible duplicate of “${twin.name}” (same model number); not imported.` });
            continue;
          }
        }
        const slug = await uniqueSlug(db, row.name, null);
        const { data: inserted, error } = await db
          .from("products")
          // Imported rows are the business's own data, so they are not labelled demonstrative; nothing is marked verified automatically.
          // New products have no picture yet, so they always start unpublished.
          .insert({ ...values, slug, is_published: false, is_demonstrative: false, is_verified: false })
          .select("id")
          .single();
        if (error) throw new Error(error.message);
        byKey.set(dedupKey(row), inserted.id);
        byKey.set(`slug:${slug}`, inserted.id);
        await saveSourcing(inserted.id);
        if (row.published) issues.push({ line: row.line, message: draftNote });
        created += 1;
      } catch (error) {
        console.error("import row failed", error);
        issues.push({ line: row.line, message: "This row could not be saved." });
      }
    }
    issues.sort((a, b) => a.line - b.line);
    const { error: historyError } = await db.from("import_history").insert({
      admin_id: context.userId,
      filename: data.filename,
      status: issues.length ? "completed_with_issues" : "completed",
      rows_total: data.totalRows,
      rows_imported: created + updated,
      error_report: issues,
    });
    if (historyError) console.error("import history failed", historyError.message);
    await logActivity(db, context.userId, "products_imported", "import", null, { filename: data.filename, created, updated, skipped });
    return { created, updated, skipped, issues };
  });

export const listImports = createServerFn({ method: "GET" })
  .middleware([requireManager])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("import_history")
      .select("id, filename, status, rows_total, rows_imported, error_report, created_at")
      .order("created_at", { ascending: false })
      .limit(30);
    if (error) throw new Error("Import history could not be loaded.");
    return (data ?? []).map((row) => ({
      ...row,
      error_report: (Array.isArray(row.error_report) ? row.error_report : []) as { line: number; message: string }[],
    }));
  });

/* ---------- quotations ---------- */

const quoteListSchema = z.object({
  q: z.string().trim().max(100).default(""),
  status: z.union([statusSchema, z.literal("")]).default(""),
  page: z.number().int().min(1).max(10000).default(1),
});

export const listQuotes = createServerFn({ method: "GET" })
  .middleware([requireManager])
  .inputValidator((input) => quoteListSchema.parse(input))
  .handler(async ({ data, context }) => {
    const pageSize = 20;
    const from = (data.page - 1) * pageSize;
    let query = context.supabase
      .from("quotes")
      .select("id, reference, full_name, organisation, email, province, status, created_at, attachment_path, quote_items(quantity)", { count: "exact" });
    if (data.status) query = query.eq("status", data.status);
    const q = cleanSearch(data.q);
    if (q) query = query.or(`reference.ilike.%${q}%,full_name.ilike.%${q}%,organisation.ilike.%${q}%,email.ilike.%${q}%`);
    const { data: rows, count, error } = await query
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, from + pageSize - 1);
    if (error) throw new Error("Quotation requests could not be loaded.");
    type Row = {
      id: string; reference: string; full_name: string; organisation: string; email: string; province: string;
      status: QuoteStatus; created_at: string; attachment_path: string | null; quote_items: { quantity: number }[];
    };
    return {
      quotes: ((rows ?? []) as unknown as Row[]).map((row) => ({
        id: row.id,
        reference: row.reference,
        fullName: row.full_name,
        organisation: row.organisation,
        email: row.email,
        province: row.province,
        status: row.status,
        createdAt: row.created_at,
        hasAttachment: Boolean(row.attachment_path),
        itemCount: row.quote_items.length,
      })),
      total: count ?? 0,
      pageSize,
    };
  });

export const getQuote = createServerFn({ method: "GET" })
  .middleware([requireManager])
  .inputValidator((input) => idSchema.parse(input))
  .handler(async ({ data, context }) => {
    const db = context.supabase;
    const [quote, items, history] = await Promise.all([
      db.from("quotes").select("*").eq("id", data.id).maybeSingle(),
      db.from("quote_items").select("id, product_id, product_name, product_code, quantity, unit_price").eq("quote_id", data.id).order("created_at").order("id"),
      db.from("quote_status_history").select("id, from_status, to_status, note, created_at").eq("quote_id", data.id).order("created_at", { ascending: false }),
    ]);
    if (quote.error) throw new Error("The quotation request could not be loaded.");
    if (!quote.data) throw notFound();
    const productIds = (items.data ?? []).map((item) => item.product_id).filter((id): id is string => Boolean(id));
    const prices = new Map<string, number>();
    if (productIds.length) {
      const { data: sourcing } = await db.from("product_sourcing").select("product_id, selling_price").in("product_id", productIds);
      for (const row of sourcing ?? []) if (row.selling_price !== null) prices.set(row.product_id, row.selling_price);
    }
    let attachmentUrl: string | null = null;
    if (quote.data.attachment_path) {
      const signed = await db.storage.from("quote-attachments").createSignedUrl(quote.data.attachment_path, 60 * 10);
      attachmentUrl = signed.data?.signedUrl ?? null;
    }
    const row = quote.data;
    return {
      id: row.id,
      reference: row.reference,
      fullName: row.full_name,
      organisation: row.organisation,
      email: row.email,
      phone: row.phone,
      deliveryAddress: row.delivery_address,
      province: row.province,
      requirements: row.additional_requirements,
      status: row.status,
      adminNotes: row.admin_notes,
      createdAt: row.created_at,
      hasAttachment: Boolean(row.attachment_path),
      attachmentUrl,
      items: (items.data ?? []).map((item) => ({
        id: item.id,
        name: item.product_name,
        code: item.product_code,
        quantity: item.quantity,
        unitPrice: item.unit_price,
        cataloguePrice: item.product_id ? (prices.get(item.product_id) ?? null) : null,
      })),
      history: history.data ?? [],
    };
  });

const quoteUpdateSchema = idSchema.extend({
  status: statusSchema,
  note: z.string().trim().max(1000).default(""),
  adminNotes: z.string().trim().max(5000).default(""),
  items: z.array(z.object({ id: z.string().uuid(), unitPrice: z.number().min(0).max(99999999).nullable() })).max(200),
});

export const updateQuote = createServerFn({ method: "POST" })
  .middleware([requireManager])
  .inputValidator((input) => quoteUpdateSchema.parse(input))
  .handler(async ({ data, context }) => {
    const db = context.supabase;
    const { data: current } = await db.from("quotes").select("status").eq("id", data.id).maybeSingle();
    if (!current) throw new Error("This quotation request no longer exists.");
    // Accepted and completed quotations keep their agreed prices; the database enforces the same rule.
    if (!quoteLinesLocked(current.status)) {
      for (const item of data.items) {
        const { error: itemError } = await db.from("quote_items").update({ unit_price: item.unitPrice }).eq("id", item.id).eq("quote_id", data.id);
        if (itemError) throw new Error("The approved prices could not be saved.");
      }
    }
    const { error } = await db
      .from("quotes")
      .update({ status: data.status, admin_notes: data.adminNotes, updated_at: new Date().toISOString() })
      .eq("id", data.id);
    if (error) throw new Error("The quotation request could not be saved.");
    if (current.status !== data.status || data.note) {
      const { error: historyError } = await db.from("quote_status_history").insert({
        quote_id: data.id,
        from_status: current.status,
        to_status: data.status,
        note: data.note,
        changed_by: context.userId,
      });
      if (historyError) console.error("status history failed", historyError.message);
    }
    await logActivity(db, context.userId, "quote_updated", "quote", data.id, { changes: { status: { from: current.status, to: data.status } } });
    return { ok: true };
  });

export const exportQuotes = createServerFn({ method: "GET" })
  .middleware([requireManager])
  .inputValidator((input) => z.object({ offset: z.number().int().min(0).default(0) }).parse(input))
  .handler(async ({ data, context }) => {
    type Row = {
      reference: string; created_at: string; status: string; full_name: string; organisation: string; email: string; phone: string;
      province: string; delivery_address: string; additional_requirements: string; admin_notes: string;
      quote_items: { product_name: string; quantity: number; unit_price: number | null }[];
    };
    const page = await context.supabase.from("quotes")
      .select("reference, created_at, status, full_name, organisation, email, phone, province, delivery_address, additional_requirements, admin_notes, quote_items(product_name, quantity, unit_price)")
      .order("created_at", { ascending: false }).order("id")
      .range(data.offset, data.offset + 499);
    if (page.error) throw new Error("The export could not be read. Please try again.");
    const rows = (page.data ?? []) as unknown as Row[];
    return rows.map((row) => ({
      Reference: row.reference,
      Received: row.created_at,
      Status: row.status,
      Name: row.full_name,
      Organisation: row.organisation,
      Email: row.email,
      Phone: row.phone,
      Province: row.province,
      "Delivery address": row.delivery_address,
      Items: row.quote_items.map((item) => `${item.product_name} x ${item.quantity}${item.unit_price !== null ? ` @ ${item.unit_price}` : ""}`).join("; "),
      "Additional requirements": row.additional_requirements,
      "Internal notes": row.admin_notes,
    }));
  });

/* ---------- enquiries ---------- */

export const listEnquiries = createServerFn({ method: "GET" })
  .middleware([requireManager])
  .inputValidator((input) => z.object({ page: z.number().int().min(1).max(10000).default(1) }).parse(input))
  .handler(async ({ data, context }) => {
    const pageSize = 20;
    const from = (data.page - 1) * pageSize;
    const { data: rows, count, error } = await context.supabase
      .from("contact_submissions")
      .select("id, name, organisation, email, phone, message, created_at", { count: "exact" })
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, from + pageSize - 1);
    if (error) throw new Error("Enquiries could not be loaded.");
    return { enquiries: rows ?? [], total: count ?? 0, pageSize };
  });

/* ---------- category pictures ---------- */

export const listCategoryPictures = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("categories")
      .select("id, name, is_published, image_path, image_source_url, image_credit, image_licence, updated_at")
      .order("sort_order");
    if (error) throw new Error("Categories could not be loaded.");
    return Promise.all(
      (data ?? []).map(async (row) => ({
        id: row.id,
        name: row.name,
        isPublished: row.is_published,
        image: await resolveImage(row.image_path),
        sourceUrl: row.image_source_url,
        credit: row.image_credit,
        licence: row.image_licence,
        updatedAt: row.updated_at,
      })),
    );
  });

export type CategoryPictureErrors = Partial<Record<"file" | "sourceUrl" | "licence", string>>;

export const replaceCategoryImage = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((input) => {
    if (!(input instanceof FormData)) throw new Error("Invalid upload");
    const file = input.get("file");
    const fields = z
      .object({ categoryId: z.string().uuid(), sourceUrl: z.string().max(500), credit: z.string().max(200), licence: z.string().max(300) })
      .parse({ categoryId: input.get("categoryId"), sourceUrl: input.get("sourceUrl") ?? "", credit: input.get("credit") ?? "", licence: input.get("licence") ?? "" });
    return { ...fields, file: file instanceof File ? file : null };
  })
  .handler(async ({ data, context }): Promise<{ ok: true } | { ok: false; fieldErrors: CategoryPictureErrors }> => {
    const fieldErrors = categoryPictureErrors({ sourceUrl: data.sourceUrl, licence: data.licence, fileType: data.file?.type ?? "", fileSize: data.file?.size ?? 0 });
    if (!data.file || Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
    const db = context.supabase;
    const { data: category } = await db.from("categories").select("id, image_path").eq("id", data.categoryId).maybeSingle();
    if (!category) throw new Error("This category no longer exists.");
    const path = `categories/${category.id}/${crypto.randomUUID()}.${imageTypes[data.file.type] ?? "jpg"}`;
    const upload = await db.storage.from("catalogue-media").upload(path, data.file, { contentType: data.file.type });
    if (upload.error) throw new Error("The picture could not be uploaded.");
    const { data: updated, error } = await db
      .from("categories")
      .update({ image_path: path, image_source_url: data.sourceUrl.trim(), image_credit: data.credit.trim(), image_licence: data.licence.trim() })
      .eq("id", category.id)
      .select("id");
    if (error || !updated || updated.length === 0) {
      await db.storage.from("catalogue-media").remove([path]);
      throw new Error("The picture could not be saved to the category.");
    }
    if (category.image_path && !category.image_path.startsWith("/")) await db.storage.from("catalogue-media").remove([category.image_path]);
    await logActivity(db, context.userId, "category_image_replaced", "category", category.id, { source: data.sourceUrl.trim() });
    return { ok: true };
  });
