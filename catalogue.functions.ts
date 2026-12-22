import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { cachePublicResponse, mapCategory, mapProduct, productListSelect, productSelect, publicDb, resolveImage } from "./catalogue.server";
import type { GalleryPhoto } from "./gallery";

const productFiltersSchema = z.object({
  q: z.string().trim().max(100).default(""),
  category: z.string().trim().max(100).default(""),
  brand: z.string().trim().max(100).default(""),
  sort: z.string().trim().max(30).default("featured"),
  page: z.number().int().min(1).max(10000).default(1),
});

/** Twelve fills rows of two, three and four cards evenly. */
const PAGE_SIZE = 12;

type Filters = z.infer<typeof productFiltersSchema>;

// One page of products at a time is read from the database; the whole catalogue is never sent to a visitor.
async function listProducts(filters: Filters) {
  const db = publicDb();
  const from = (filters.page - 1) * PAGE_SIZE;
  let select = productListSelect;
  if (filters.category) select = select.replace("categories(name, slug)", "categories!inner(name, slug)");
  if (filters.brand) select = select.replace("brands(name, slug)", "brands!inner(name, slug)");
  let query = db.from("products").select(select, { count: "exact" });
  if (filters.q) {
    const q = filters.q.replace(/[%,()*\\"']/g, " ").replace(/\s+/g, " ").trim();
    if (q) query = query.or(`name.ilike.%${q}%,description.ilike.%${q}%,code.ilike.%${q}%`);
  }
  if (filters.category) query = query.eq("categories.slug", filters.category);
  if (filters.brand) query = query.eq("brands.slug", filters.brand);
  if (filters.sort === "name-asc") query = query.order("name", { ascending: true });
  else if (filters.sort === "name-desc") query = query.order("name", { ascending: false });
  else if (filters.sort === "newest") query = query.order("created_at", { ascending: false });
  else query = query.order("is_featured", { ascending: false }).order("name", { ascending: true });
  const { data: rows, count, error } = await query
    .order("id")
    .order("sort_order", { referencedTable: "product_images" })
    .limit(1, { referencedTable: "product_images" })
    .range(from, from + PAGE_SIZE - 1);
  if (error) throw new Error("Products could not be loaded");
  return {
    products: await Promise.all((rows ?? []).map((row) => mapProduct(row as never))),
    total: count ?? 0,
    pageSize: PAGE_SIZE,
  };
}

export const getSiteSettings = createServerFn({ method: "GET" }).handler(async () => {
  const db = publicDb();
  const [{ data: content }, { data: categories }] = await Promise.all([
    db.from("site_content").select("key, content").in("key", ["contact", "footer", "seo", "business", "seo_pages"]),
    db.from("categories").select("*").order("sort_order"),
  ]);
  await cachePublicResponse();
  const records = Object.fromEntries((content ?? []).map((item) => [item.key, item.content]));
  return { content: records, categories: await Promise.all((categories ?? []).map(mapCategory)) };
});

export const getHomeData = createServerFn({ method: "GET" }).handler(async () => {
  const db = publicDb();
  const [home, categories, products, testimonials] = await Promise.all([
    db.from("site_content").select("content").eq("key", "home").single(),
    db.from("categories").select("*").order("sort_order"),
    db.from("products").select(productListSelect).eq("is_featured", true).order("created_at", { ascending: false }).order("sort_order", { referencedTable: "product_images" }).limit(1, { referencedTable: "product_images" }).limit(6),
    db.from("testimonials").select("id, customer_name, organisation, quote").limit(3),
  ]);
  await cachePublicResponse();
  return {
    content: (home.data?.content ?? {}) as Record<string, string>,
    categories: await Promise.all((categories.data ?? []).map(mapCategory)),
    products: await Promise.all((products.data ?? []).map((row) => mapProduct(row as never))),
    testimonials: testimonials.data ?? [],
  };
});

export const getCategories = createServerFn({ method: "GET" }).handler(async () => {
  const { data, error } = await publicDb().from("categories").select("*").order("sort_order");
  if (error) throw new Error("Categories could not be loaded");
  await cachePublicResponse();
  return Promise.all((data ?? []).map(mapCategory));
});

export const getProducts = createServerFn({ method: "GET" })
  .inputValidator((data) => productFiltersSchema.parse(data))
  .handler(async ({ data }) => {
    const [list, { data: brands }] = await Promise.all([
      listProducts(data),
      publicDb().from("brands").select("id, name, slug").order("name"),
    ]);
    await cachePublicResponse();
    return { ...list, brands: brands ?? [] };
  });

export const getCategoryPage = createServerFn({ method: "GET" })
  .inputValidator((data) => z.object({ slug: z.string().trim().min(1).max(100), page: z.number().int().min(1).max(10000).default(1) }).parse(data))
  .handler(async ({ data }) => {
    const { data: row } = await publicDb().from("categories").select("*").eq("slug", data.slug).maybeSingle();
    if (!row) return null;
    const [category, list] = await Promise.all([
      mapCategory(row),
      listProducts({ q: "", category: data.slug, brand: "", sort: "featured", page: data.page }),
    ]);
    await cachePublicResponse();
    return { category, ...list };
  });

export const getProduct = createServerFn({ method: "GET" })
  .inputValidator((data) => z.object({ slug: z.string().trim().min(1).max(160) }).parse(data))
  .handler(async ({ data }) => {
    const db = publicDb();
    const { data: row, error } = await db.from("products").select(productSelect).eq("slug", data.slug).single();
    if (error || !row) return null;
    const product = await mapProduct(row as never);
    let relatedQuery = db.from("products").select(productListSelect).neq("id", product.id).order("sort_order", { referencedTable: "product_images" }).limit(1, { referencedTable: "product_images" }).limit(4);
    if (product.category_id) relatedQuery = relatedQuery.eq("category_id", product.category_id);
    const { data: related } = await relatedQuery;
    await cachePublicResponse();
    return {
      product,
      related: await Promise.all((related ?? []).map((item) => mapProduct(item as never))),
    };
  });

export const getContentPage = createServerFn({ method: "GET" })
  .inputValidator((data) => z.object({ key: z.enum(["privacy", "terms"]) }).parse(data))
  .handler(async ({ data }) => {
    const { data: row } = await publicDb().from("site_content").select("content").eq("key", data.key).single();
    return (row?.content ?? { title: data.key, body: "Content is being prepared." }) as { title: string; body: string };
  });

/** The About Us gallery, in the order chosen in the admin area. The page still opens if the gallery cannot be read. */
export const getGallery = createServerFn({ method: "GET" }).handler(async (): Promise<GalleryPhoto[]> => {
  const { data, error } = await publicDb().from("gallery_photos").select("id, image_path, width, height, caption, alt_text, is_featured").order("sort_order").order("id").limit(200);
  if (error) {
    console.error("Gallery could not be loaded", error.message);
    return [];
  }
  await cachePublicResponse();
  const photos = await Promise.all(
    (data ?? []).map(async (row) => {
      const src = await resolveImage(row.image_path);
      return src ? { id: row.id, src, width: row.width, height: row.height, caption: row.caption, alt: row.alt_text, featured: row.is_featured } : null;
    }),
  );
  return photos.filter((photo): photo is GalleryPhoto => photo !== null);
});
