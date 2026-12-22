import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { deleteGalleryPhoto, listGalleryPhotos, reorderGalleryPhotos, saveGalleryPhoto } from "@/lib/gallery-admin.functions";
import { GALLERY_ALT_MAX, GALLERY_CAPTION_MAX, moveInOrder, type GalleryPhotoErrors } from "@/lib/gallery";
import { queryKeys } from "@/lib/query-keys";
import { AdminError, AdminNotFound, EmptyState, Flag, PageHeader } from "@/components/admin/ui";

const galleryAdminOptions = () => ({ queryKey: queryKeys.adminGallery, queryFn: () => listGalleryPhotos() });

export const Route = createFileRoute("/_authenticated/admin/gallery")({
  staticData: { sitemap: false },
  loader: ({ context }) => context.queryClient.ensureQueryData(galleryAdminOptions()),
  component: GalleryAdminPage,
  errorComponent: AdminError,
  notFoundComponent: AdminNotFound,
});

type Draft = { id: string | null; file: File | null; altText: string; caption: string; featured: boolean };
const emptyDraft: Draft = { id: null, file: null, altText: "", caption: "", featured: false };
const LONG_EDGE = 1600;

/** Resizes the chosen photograph in the browser and saves it as WebP, so large phone pictures never slow the website down. */
async function prepare(file: File): Promise<{ file: File; width: number; height: number }> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, LONG_EDGE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const encode = (type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.84));
  let blob = await encode("image/webp");
  // Browsers that cannot write WebP hand back a PNG; a JPEG is far lighter for photographs.
  if (!blob || blob.type !== "image/webp") blob = await encode("image/jpeg");
  if (!blob) throw new Error("unreadable");
  const extension = blob.type === "image/webp" ? "webp" : "jpg";
  return { file: new File([blob], `photograph.${extension}`, { type: blob.type }), width, height };
}

function GalleryAdminPage() {
  const queryClient = useQueryClient();
  const { data: photos } = useSuspenseQuery(galleryAdminOptions());
  const [draft, setDraft] = useState<Draft | null>(null);
  const [errors, setErrors] = useState<GalleryPhotoErrors>({});
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const save = useServerFn(saveGalleryPhoto);
  const reorder = useServerFn(reorderGalleryPhotos);
  const remove = useServerFn(deleteGalleryPhoto);
  const refresh = () => Promise.all([queryClient.invalidateQueries({ queryKey: queryKeys.adminGallery }), queryClient.invalidateQueries({ queryKey: queryKeys.gallery })]);

  const saving = useMutation({
    mutationFn: async (input: Draft) => {
      const body = new FormData();
      if (input.id) body.set("id", input.id);
      body.set("altText", input.altText);
      body.set("caption", input.caption);
      body.set("featured", String(input.featured));
      if (input.file) {
        let prepared;
        try { prepared = await prepare(input.file); } catch { return { ok: false as const, fieldErrors: { file: "This file could not be read as a photograph. Choose a JPG, PNG or WebP picture." } }; }
        body.set("file", prepared.file);
        body.set("width", String(prepared.width));
        body.set("height", String(prepared.height));
      }
      return save({ data: body });
    },
    onSuccess: async (result, input) => {
      if (!result.ok) { setErrors(result.fieldErrors); return; }
      toast.success(input.id ? "Photograph saved" : "Photograph added to the gallery");
      setDraft(null);
      await refresh();
    },
    onError: () => toast.error("The photograph could not be saved. Please try again."),
  });
  const ordering = useMutation({
    mutationFn: (ids: string[]) => reorder({ data: { ids } }),
    onSuccess: async () => { toast.success("Order saved"); await refresh(); },
    onError: () => toast.error("The new order could not be saved. Please try again."),
  });
  const deleting = useMutation({
    mutationFn: (id: string) => remove({ data: { id } }),
    onSuccess: async () => { toast.success("Photograph deleted"); setConfirmDelete(null); await refresh(); },
    onError: () => toast.error("The photograph could not be deleted. Please try again."),
  });

  const ids = photos.map((photo) => photo.id);
  const move = (id: string, step: -1 | 1) => { const next = moveInOrder(ids, id, step); if (next !== ids) ordering.mutate(next); };
  const open = (next: Draft) => { setErrors({}); setConfirmDelete(null); setDraft(next); };
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((current) => (current ? { ...current, [key]: value } : current));

  const form = (current: Draft, key: string) => (
    <form className="grid gap-4" noValidate onSubmit={(event) => { event.preventDefault(); setErrors({}); saving.mutate(current); }}>
      <div>
        <label className="admin-label" htmlFor={`file-${key}`}>{current.id ? "Replace the photograph (optional)" : "Photograph *"}</label>
        <input id={`file-${key}`} type="file" accept="image/jpeg,image/png,image/webp" className="block w-full text-sm" aria-invalid={Boolean(errors.file)} onChange={(event) => set("file", event.target.files?.[0] ?? null)} />
        <p className="mt-1 text-xs text-muted-foreground">JPG, PNG or WebP. It is resized and saved in a light format for you.</p>
        {errors.file && <p className="admin-error" role="alert">{errors.file}</p>}
      </div>
      <div>
        <label className="admin-label" htmlFor={`alt-${key}`}>Alternative text *</label>
        <input id={`alt-${key}`} className="admin-field" maxLength={GALLERY_ALT_MAX} value={current.altText} aria-invalid={Boolean(errors.altText)} onChange={(event) => set("altText", event.target.value)} />
        <p className="mt-1 text-xs text-muted-foreground">Describe what the photograph shows. Screen readers and search engines read this.</p>
        {errors.altText && <p className="admin-error" role="alert">{errors.altText}</p>}
      </div>
      <div>
        <label className="admin-label" htmlFor={`caption-${key}`}>Caption</label>
        <input id={`caption-${key}`} className="admin-field" maxLength={GALLERY_CAPTION_MAX} value={current.caption} aria-invalid={Boolean(errors.caption)} onChange={(event) => set("caption", event.target.value)} />
        {errors.caption && <p className="admin-error" role="alert">{errors.caption}</p>}
      </div>
      <label className="flex items-center gap-3 text-sm font-medium text-foreground">
        <input type="checkbox" className="size-4 accent-primary" checked={current.featured} onChange={(event) => set("featured", event.target.checked)} />
        Featured photograph (shown large)
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="admin-btn-primary" disabled={saving.isPending}>{saving.isPending ? "Saving…" : current.id ? "Save changes" : "Add photograph"}</button>
        <button type="button" className="admin-btn" onClick={() => setDraft(null)}>Cancel</button>
      </div>
    </form>
  );

  return (
    <>
      <PageHeader
        eyebrow="Website"
        title="About Us gallery"
        body="The photographs shown in the gallery on the About Us page. Use Bentrac's own photographs only. Featured photographs are shown large; the order here is the order on the website."
        actions={draft?.id === null ? undefined : <button type="button" className="admin-btn-primary" onClick={() => open(emptyDraft)}>Add photograph</button>}
      />
      {draft && draft.id === null && <section aria-label="Add photograph" className="admin-panel mt-6 max-w-2xl">{form(draft, "new")}</section>}
      {photos.length === 0 ? (
        <div className="mt-6"><EmptyState title="No photographs yet" body="Add the first photograph and it appears on the About Us page straight away." /></div>
      ) : (
        <ol className="mt-6 grid gap-4">
          {photos.map((photo, index) => {
            const editing = draft?.id === photo.id;
            return (
              <li key={photo.id} className="admin-panel">
                <div className="grid gap-4 sm:grid-cols-[8rem_minmax(0,1fr)_auto] sm:items-start">
                  <div className="aspect-[4/5] w-32 overflow-hidden bg-muted">{photo.thumb && <img src={photo.thumb} alt={photo.altText} loading="lazy" width={photo.width} height={photo.height} className="h-full w-full object-cover" />}</div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2"><h2 className="font-display text-base font-semibold text-primary">Photograph {index + 1}</h2>{photo.featured && <Flag tone="primary">Featured</Flag>}</div>
                    <dl className="mt-2 space-y-1 text-sm leading-6 text-muted-foreground">
                      <div><dt className="inline font-semibold">Caption: </dt><dd className="inline">{photo.caption || "None"}</dd></div>
                      <div><dt className="inline font-semibold">Alternative text: </dt><dd className="inline">{photo.altText}</dd></div>
                    </dl>
                  </div>
                  <div className="flex flex-wrap gap-2 sm:max-w-56 sm:justify-end">
                    <button type="button" className="admin-btn" disabled={index === 0 || ordering.isPending} onClick={() => move(photo.id, -1)}>Move up<span className="sr-only"> photograph {index + 1}</span></button>
                    <button type="button" className="admin-btn" disabled={index === photos.length - 1 || ordering.isPending} onClick={() => move(photo.id, 1)}>Move down<span className="sr-only"> photograph {index + 1}</span></button>
                    {!editing && <button type="button" className="admin-btn" onClick={() => open({ id: photo.id, file: null, altText: photo.altText, caption: photo.caption, featured: photo.featured })}>Edit<span className="sr-only"> photograph {index + 1}</span></button>}
                    {confirmDelete === photo.id ? (
                      <>
                        <button type="button" className="admin-btn-danger" disabled={deleting.isPending} onClick={() => deleting.mutate(photo.id)}>{deleting.isPending ? "Deleting…" : "Yes, delete it"}</button>
                        <button type="button" className="admin-btn" onClick={() => setConfirmDelete(null)}>Keep it</button>
                      </>
                    ) : (
                      <button type="button" className="admin-btn" onClick={() => { setDraft(null); setConfirmDelete(photo.id); }}>Delete<span className="sr-only"> photograph {index + 1}</span></button>
                    )}
                  </div>
                </div>
                {confirmDelete === photo.id && <p className="mt-3 text-sm text-destructive" role="alert">This removes the photograph from the About Us page. It cannot be undone.</p>}
                {editing && draft && <div className="mt-5 border-t border-border pt-5">{form(draft, photo.id)}</div>}
              </li>
            );
          })}
        </ol>
      )}
    </>
  );
}
