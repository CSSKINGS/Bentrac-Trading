/** Rules and helpers for the About Us gallery, shared by the website and the admin area. */

export type GalleryPhoto = { id: string; src: string; width: number; height: number; caption: string; alt: string; featured: boolean };
export type TileShape = "feature-tall" | "feature-wide" | "tall" | "wide";

/** Featured photographs take a large tile; the tile follows the photograph's own shape so people are not cropped out. */
export function tileShape(width: number, height: number, featured: boolean): TileShape {
  const wide = width / height > 1.1;
  if (featured) return wide ? "feature-wide" : "feature-tall";
  return wide ? "wide" : "tall";
}

const LOCAL = /^(\/images\/gallery\/.+)\.webp$/;

/**
 * Photographs kept with the website have lighter AVIF and WebP copies at two widths, never larger than the original.
 * Photographs uploaded in the admin area are already resized and are shown as they are.
 */
export function gallerySources(src: string, width: number) {
  const base = LOCAL.exec(src)?.[1];
  if (!base) return null;
  const small = Math.min(640, width);
  const set = (type: "avif" | "webp") => (width > 640 ? `${base}-640.${type} ${small}w, ${base}-1280.${type} ${Math.min(1280, width)}w` : `${base}-640.${type} ${small}w`);
  return { avif: set("avif"), webp: set("webp"), fallback: `${base}-${width > 640 ? 1280 : 640}.webp`, thumb: `${base}-640.webp` };
}

export const GALLERY_MAX_BYTES = 8 * 1024 * 1024;
export const GALLERY_ALT_MAX = 200;
export const GALLERY_CAPTION_MAX = 120;

export type GalleryPhotoErrors = Partial<Record<"file" | "altText" | "caption", string>>;

/** Every gallery photograph needs a description for people who cannot see it; a new one also needs a picture file. */
export function galleryPhotoErrors(input: { fileRequired: boolean; fileType: string; fileSize: number; altText: string; caption: string }) {
  const errors: GalleryPhotoErrors = {};
  const hasFile = input.fileSize > 0 || input.fileType !== "";
  if (input.fileRequired && !hasFile) errors.file = "Choose a photograph to upload.";
  else if (hasFile && (!["image/jpeg", "image/png", "image/webp"].includes(input.fileType) || input.fileSize <= 0 || input.fileSize > GALLERY_MAX_BYTES)) errors.file = "Choose a JPG, PNG or WebP photograph up to 8 MB.";
  const alt = input.altText.trim();
  if (alt.length < 5) errors.altText = "Describe what the photograph shows, for visitors who use a screen reader.";
  else if (alt.length > GALLERY_ALT_MAX) errors.altText = `Keep the description under ${GALLERY_ALT_MAX} characters.`;
  if (input.caption.trim().length > GALLERY_CAPTION_MAX) errors.caption = `Keep the caption under ${GALLERY_CAPTION_MAX} characters.`;
  return errors;
}

/** Moves one photograph a step earlier or later; the ends stay where they are. */
export function moveInOrder(ids: string[], id: string, step: -1 | 1) {
  const from = ids.indexOf(id);
  const to = from + step;
  if (from < 0 || to < 0 || to >= ids.length) return ids;
  const next = [...ids];
  const [moved] = next.splice(from, 1);
  if (moved === undefined) return ids;
  next.splice(to, 0, moved);
  return next;
}
