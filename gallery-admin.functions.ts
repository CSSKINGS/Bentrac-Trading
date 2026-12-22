import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireManager } from "./admin-middleware";
import { logActivity } from "./admin.server";
import { resolveImage } from "./catalogue.server";
import { GALLERY_ALT_MAX, GALLERY_CAPTION_MAX, galleryPhotoErrors, gallerySources, type GalleryPhotoErrors } from "./gallery";

const extensions: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const isStored = (path: string) => !path.startsWith("/");

export const listGalleryPhotos = createServerFn({ method: "GET" })
  .middleware([requireManager])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase.from("gallery_photos").select("*").order("sort_order").order("id");
    if (error) throw new Error("The gallery could not be loaded.");
    return Promise.all(
      (data ?? []).map(async (row) => {
        const src = (await resolveImage(row.image_path)) ?? "";
        return { id: row.id, thumb: gallerySources(src, row.width)?.thumb ?? src, width: row.width, height: row.height, caption: row.caption, altText: row.alt_text, featured: row.is_featured };
      }),
    );
  });

/** Adds a photograph, or changes one: its words, whether it is featured and, when a file is sent, the picture itself. */
export const saveGalleryPhoto = createServerFn({ method: "POST" })
  .middleware([requireManager])
  .inputValidator((input) => {
    if (!(input instanceof FormData)) throw new Error("Invalid upload");
    const file = input.get("file");
    const fields = z
      .object({
        id: z.string().uuid().nullable(),
        altText: z.string().max(GALLERY_ALT_MAX + 200),
        caption: z.string().max(GALLERY_CAPTION_MAX + 200),
        featured: z.enum(["true", "false"]),
        width: z.coerce.number().int().min(0).max(20000),
        height: z.coerce.number().int().min(0).max(20000),
      })
      .parse({ id: input.get("id") || null, altText: input.get("altText") ?? "", caption: input.get("caption") ?? "", featured: input.get("featured") ?? "false", width: input.get("width") ?? 0, height: input.get("height") ?? 0 });
    return { ...fields, file: file instanceof File && file.size > 0 ? file : null };
  })
  .handler(async ({ data, context }): Promise<{ ok: true } | { ok: false; fieldErrors: GalleryPhotoErrors }> => {
    const fieldErrors = galleryPhotoErrors({ fileRequired: !data.id, fileType: data.file?.type ?? "", fileSize: data.file?.size ?? 0, altText: data.altText, caption: data.caption });
    if (data.file && (data.width < 1 || data.height < 1)) fieldErrors.file = "This photograph could not be read. Please choose another file.";
    if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
    const db = context.supabase;
    const words = { alt_text: data.altText.trim(), caption: data.caption.trim(), is_featured: data.featured === "true", updated_at: new Date().toISOString() };

    let existingPath: string | null = null;
    if (data.id) {
      const { data: existing } = await db.from("gallery_photos").select("id, image_path").eq("id", data.id).maybeSingle();
      if (!existing) throw new Error("This photograph no longer exists.");
      existingPath = existing.image_path;
    }

    let newPath: string | null = null;
    if (data.file) {
      newPath = `gallery/${crypto.randomUUID()}.${extensions[data.file.type] ?? "jpg"}`;
      const upload = await db.storage.from("catalogue-media").upload(newPath, data.file, { contentType: data.file.type });
      if (upload.error) throw new Error("The photograph could not be uploaded.");
    }
    const picture = newPath ? { image_path: newPath, width: data.width, height: data.height } : null;

    let savedId: string | null = null;
    if (data.id) {
      const { data: updated, error } = await db.from("gallery_photos").update({ ...words, ...(picture ?? {}) }).eq("id", data.id).select("id");
      if (!error) savedId = updated?.[0]?.id ?? null;
    } else if (picture) {
      const { data: last } = await db.from("gallery_photos").select("sort_order").order("sort_order", { ascending: false }).limit(1);
      const { data: inserted, error } = await db.from("gallery_photos").insert({ ...words, ...picture, sort_order: (last?.[0]?.sort_order ?? 0) + 1 }).select("id");
      if (!error) savedId = inserted?.[0]?.id ?? null;
    }
    if (!savedId) {
      if (newPath) await db.storage.from("catalogue-media").remove([newPath]);
      throw new Error("The photograph could not be saved.");
    }
    if (newPath && existingPath && isStored(existingPath)) await db.storage.from("catalogue-media").remove([existingPath]);
    await logActivity(db, context.userId, data.id ? (newPath ? "gallery_photo_replaced" : "gallery_photo_updated") : "gallery_photo_added", "gallery_photo", savedId, { caption: words.caption, alt_text: words.alt_text, featured: words.is_featured });
    return { ok: true };
  });

export const reorderGalleryPhotos = createServerFn({ method: "POST" })
  .middleware([requireManager])
  .inputValidator((input) => z.object({ ids: z.array(z.string().uuid()).min(1).max(500) }).parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.rpc("admin_reorder_gallery", { _ids: data.ids });
    if (error) throw new Error("The new order could not be saved.");
    await logActivity(context.supabase, context.userId, "gallery_reordered", "gallery_photo", null, { count: data.ids.length });
    return { ok: true };
  });

export const deleteGalleryPhoto = createServerFn({ method: "POST" })
  .middleware([requireManager])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const db = context.supabase;
    const { data: removed, error } = await db.from("gallery_photos").delete().eq("id", data.id).select("id, image_path, caption, alt_text");
    const row = removed?.[0];
    if (error || !row) throw new Error("The photograph could not be deleted.");
    if (isStored(row.image_path)) await db.storage.from("catalogue-media").remove([row.image_path]);
    await logActivity(db, context.userId, "gallery_photo_deleted", "gallery_photo", row.id, { caption: row.caption, alt_text: row.alt_text });
    return { ok: true };
  });
