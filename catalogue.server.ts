import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { Category, Product } from "./types";

export function publicDb() {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) throw new Error("Catalogue service is not configured");
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, storage: undefined },
  });
}

type ProductRow = Database["public"]["Tables"]["products"]["Row"] & {
  categories: { name: string; slug: string } | null;
  brands: { name: string; slug: string } | null;
  product_images: { id: string; storage_path: string; alt_text: string; sort_order: number }[];
  product_specifications?: { id: string; label: string; value: string; sort_order: number }[];
};

/** Lets browsers and the delivery network reuse public catalogue answers briefly; only applies to data requests, never to pages. */
export async function cachePublicResponse(seconds = 60) {
  const { getRequest, setResponseHeader } = await import("@tanstack/react-start/server");
  if (!new URL(getRequest().url).pathname.startsWith("/_serverFn")) return;
  setResponseHeader("Cache-Control", `public, max-age=${seconds}, stale-while-revalidate=${seconds * 5}`);
}

export async function resolveImage(path: string | null): Promise<string | null> {
  if (!path || path.startsWith("/")) return path;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.storage
    .from("catalogue-media")
    .createSignedUrl(path, 60 * 60);
  return error ? null : data.signedUrl;
}

export async function mapProduct(row: ProductRow): Promise<Product> {
  const sorted = [...row.product_images].sort((a, b) => a.sort_order - b.sort_order);
  const resolved = await Promise.all(sorted.map((image) => resolveImage(image.storage_path)));
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    code: row.code,
    description: row.description,
    category_id: row.category_id,
    category_name: row.categories?.name ?? "General supplies",
    category_slug: row.categories?.slug ?? "",
    brand_name: row.brands?.name ?? null,
    image: resolved[0] ?? null,
    image_alt: sorted[0]?.alt_text.trim() || row.name,
    images: resolved.filter((image): image is string => Boolean(image)),
    specifications: [...(row.product_specifications ?? [])]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map(({ id, label, value }) => ({ id, label, value })),
    is_demonstrative: row.is_demonstrative,
    is_verified: row.is_verified,
    is_featured: row.is_featured,
    is_published: row.is_published,
    is_archived: row.is_archived,
    price: row.price_visible ? row.price : null,
    price_visible: row.price_visible,
    subcategory: row.subcategory,
    pack_size: row.pack_size,
    unit_of_measure: row.unit_of_measure,
    model_number: row.model_number,
    seo_title: row.seo_title,
    seo_description: row.seo_description,
    updated_at: row.updated_at,
  };
}

export const productSelect = `
  id, category_id, brand_id, name, slug, code, description,
  is_demonstrative, is_verified, is_featured, is_published, is_archived,
  price, price_visible, updated_at, subcategory, pack_size, unit_of_measure, model_number, seo_title, seo_description,
  categories(name, slug), brands(name, slug),
  product_images(id, storage_path, alt_text, sort_order),
  product_specifications(id, label, value, sort_order)
`;

// Lists show one picture and no specifications, so they ask the database for far less than a product page does.
export const productListSelect = `
  id, category_id, brand_id, name, slug, code, description,
  is_demonstrative, is_verified, is_featured, is_published, is_archived,
  price, price_visible, updated_at, subcategory, pack_size, unit_of_measure, model_number, seo_title, seo_description,
  categories(name, slug), brands(name, slug),
  product_images(id, storage_path, alt_text, sort_order)
`;

// Pictures replaced in the admin area live in private storage, so their path is exchanged for a temporary link here.
export async function mapCategory(row: Database["public"]["Tables"]["categories"]["Row"]): Promise<Category> {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    image_path: await resolveImage(row.image_path),
    sort_order: row.sort_order,
    seo_title: row.seo_title,
    seo_description: row.seo_description,
  };
}
