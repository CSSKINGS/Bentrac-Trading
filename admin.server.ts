import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import { slugify } from "./utils";

export type Db = SupabaseClient<Database>;

export function cleanSearch(value: string) {
  return value.replace(/[%,()*\\"']/g, " ").replace(/\s+/g, " ").trim();
}

/** A linked record arrives as one object or a list of one, depending on how the tables are related. */
export function one<T>(value: T | T[] | null | undefined): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
}

export async function logActivity(
  db: Db,
  actorId: string,
  action: string,
  entityType: string,
  entityId: string | null,
  metadata: { [key: string]: Json | undefined } = {},
  status: "success" | "failed" = "success",
) {
  const { error } = await db.from("activity_logs").insert({
    actor_id: actorId,
    action,
    entity_type: entityType,
    entity_id: entityId,
    metadata,
    status,
  });
  if (error) console.error("activity log failed", error.message);
}

export async function ensureBrand(db: Db, name: string, verified: boolean): Promise<string | null> {
  const trimmed = name.trim();
  const slug = slugify(trimmed);
  if (!trimmed || !slug) return null;
  const { data: existing } = await db.from("brands").select("id, is_verified").eq("slug", slug).maybeSingle();
  if (existing) {
    if (verified && !existing.is_verified) await db.from("brands").update({ is_verified: true }).eq("id", existing.id);
    return existing.id;
  }
  const { data, error } = await db
    .from("brands")
    .insert({ name: trimmed, slug, is_verified: verified })
    .select("id")
    .single();
  if (error) throw new Error(`Brand "${trimmed}" could not be saved.`);
  return data.id;
}

export async function uniqueSlug(db: Db, base: string, excludeId: string | null) {
  const root = slugify(base) || "product";
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const candidate = attempt === 0 ? root : `${root}-${attempt + 1}`;
    const { data } = await db.from("products").select("id").eq("slug", candidate).maybeSingle();
    if (!data || data.id === excludeId) return candidate;
  }
  return `${root}-${crypto.randomUUID().slice(0, 8)}`;
}


export type ProductState = "active" | "published" | "draft" | "archived" | "deleted";

/** The one definition of what each product tab and search term matches, shared by the list and by "all matching" bulk changes. */
export function productFilter(input: { q: string; state: ProductState }) {
  const q = cleanSearch(input.q);
  return {
    deleted: input.state === "deleted",
    archived: input.state === "deleted" ? null : input.state === "archived",
    published: input.state === "published" ? true : input.state === "draft" ? false : null,
    search: q ? `name.ilike.%${q}%,code.ilike.%${q}%,slug.ilike.%${q}%` : null,
  };
}

export async function matchingProductIds(db: Db, input: { q: string; state: ProductState }) {
  const filter = productFilter(input);
  const ids: string[] = [];
  for (let offset = 0; offset < 5000; ) {
    let query = db.from("products").select("id");
    query = filter.deleted ? query.not("deleted_at", "is", null) : query.is("deleted_at", null);
    if (filter.archived !== null) query = query.eq("is_archived", filter.archived);
    if (filter.published !== null) query = query.eq("is_published", filter.published);
    if (filter.search) query = query.or(filter.search);
    const { data, error } = await query.order("id").range(offset, offset + 999);
    if (error) throw new Error("The matching products could not be read. Please try again.");
    if (!data?.length) break;
    ids.push(...data.map((row) => row.id));
    offset += data.length;
  }
  return ids;
}
