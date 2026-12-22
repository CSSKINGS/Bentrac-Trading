import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { listCategoryPictures, replaceCategoryImage, type CategoryPictureErrors } from "@/lib/admin.functions";
import { queryKeys } from "@/lib/query-keys";
import { AdminError, AdminNotFound, Flag, PageHeader } from "@/components/admin/ui";

const categoriesOptions = () => ({ queryKey: queryKeys.adminCategories, queryFn: () => listCategoryPictures() });

export const Route = createFileRoute("/_authenticated/admin/categories")({
  staticData: { sitemap: false },
  loader: ({ context }) => context.queryClient.ensureQueryData(categoriesOptions()),
  component: CategoryPicturesPage,
  errorComponent: AdminError,
  notFoundComponent: AdminNotFound,
});

type Category = Awaited<ReturnType<typeof listCategoryPictures>>[number];
type Draft = { categoryId: string; file: File | null; sourceUrl: string; credit: string; licence: string };

function CategoryPicturesPage() {
  const queryClient = useQueryClient();
  const { data: categories } = useSuspenseQuery(categoriesOptions());
  const [draft, setDraft] = useState<Draft | null>(null);
  const [errors, setErrors] = useState<CategoryPictureErrors>({});
  const replace = useServerFn(replaceCategoryImage);
  const mutation = useMutation({
    mutationFn: (input: Draft) => {
      const body = new FormData();
      body.set("categoryId", input.categoryId);
      if (input.file) body.set("file", input.file);
      body.set("sourceUrl", input.sourceUrl);
      body.set("credit", input.credit);
      body.set("licence", input.licence);
      return replace({ data: body });
    },
    onSuccess: async (result) => {
      if (!result.ok) { setErrors(result.fieldErrors); return; }
      toast.success("Category picture replaced");
      setDraft(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.adminCategories }),
        queryClient.invalidateQueries({ queryKey: queryKeys.categories }),
        queryClient.invalidateQueries({ queryKey: queryKeys.home }),
        queryClient.invalidateQueries({ queryKey: queryKeys.settings }),
      ]);
    },
    onError: () => toast.error("The picture could not be replaced. Please try again."),
  });
  const open = (category: Category) => { setErrors({}); setDraft({ categoryId: category.id, file: null, sourceUrl: "", credit: "", licence: "" }); };
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((current) => (current ? { ...current, [key]: value } : current));

  return (
    <>
      <PageHeader eyebrow="Website" title="Category pictures" body="The photograph shown for each product category. Use real photographs only, and record where each one came from and the licence or permission that lets Bentrac use it." />
      <ul className="mt-6 grid gap-5 md:grid-cols-2">
        {categories.map((category) => {
          const editing = draft?.categoryId === category.id;
          return (
            <li key={category.id} className="admin-panel">
              <div className="grid gap-4 sm:grid-cols-[11rem_minmax(0,1fr)]">
                <div className="aspect-[4/3] overflow-hidden bg-muted">
                  {category.image ? <img src={category.image} alt={`Current picture for ${category.name}`} loading="lazy" width={1472} height={1104} className="h-full w-full object-cover" /> : <p className="grid h-full place-items-center px-3 text-center text-xs text-muted-foreground">No picture yet</p>}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2"><h2 className="font-display text-lg font-semibold text-primary">{category.name}</h2>{!category.isPublished && <Flag>Hidden</Flag>}{!category.image && <Flag tone="red">Needs a picture</Flag>}</div>
                  <dl className="mt-2 space-y-1 text-xs leading-5 text-muted-foreground">
                    <div><dt className="inline font-semibold">Source: </dt><dd className="inline break-all">{category.sourceUrl ? <a href={category.sourceUrl} target="_blank" rel="noreferrer" className="text-primary hover:underline">{category.sourceUrl}</a> : "Not recorded"}</dd></div>
                    <div><dt className="inline font-semibold">Photographer: </dt><dd className="inline">{category.credit || "Not recorded"}</dd></div>
                    <div><dt className="inline font-semibold">Licence: </dt><dd className="inline">{category.licence || "Not recorded"}</dd></div>
                  </dl>
                  {!editing && <button type="button" className="admin-btn mt-4" onClick={() => open(category)}>Replace picture<span className="sr-only"> for {category.name}</span></button>}
                </div>
              </div>
              {editing && draft && (
                <form className="mt-5 grid gap-4 border-t border-border pt-5" noValidate onSubmit={(event) => { event.preventDefault(); setErrors({}); mutation.mutate(draft); }}>
                  <div><label className="admin-label" htmlFor={`file-${category.id}`}>New picture *</label><input id={`file-${category.id}`} type="file" accept="image/jpeg,image/png,image/webp" className="block w-full text-sm" aria-invalid={Boolean(errors.file)} onChange={(event) => set("file", event.target.files?.[0] ?? null)} /><p className="mt-1 text-xs text-muted-foreground">A wide photograph (4:3) in JPG, PNG or WebP, up to 5 MB.</p>{errors.file && <p className="admin-error" role="alert">{errors.file}</p>}</div>
                  <div><label className="admin-label" htmlFor={`source-${category.id}`}>Where it came from *</label><input id={`source-${category.id}`} className="admin-field" maxLength={500} placeholder="https://" value={draft.sourceUrl} aria-invalid={Boolean(errors.sourceUrl)} onChange={(event) => set("sourceUrl", event.target.value)} />{errors.sourceUrl && <p className="admin-error" role="alert">{errors.sourceUrl}</p>}</div>
                  <div><label className="admin-label" htmlFor={`credit-${category.id}`}>Photographer</label><input id={`credit-${category.id}`} className="admin-field" maxLength={200} value={draft.credit} onChange={(event) => set("credit", event.target.value)} /></div>
                  <div><label className="admin-label" htmlFor={`licence-${category.id}`}>Licence or permission *</label><input id={`licence-${category.id}`} className="admin-field" maxLength={300} placeholder="For example: Pexels Licence, or written permission from the supplier" value={draft.licence} aria-invalid={Boolean(errors.licence)} onChange={(event) => set("licence", event.target.value)} />{errors.licence && <p className="admin-error" role="alert">{errors.licence}</p>}</div>
                  <div className="flex gap-2"><button type="submit" className="admin-btn-primary" disabled={mutation.isPending}>{mutation.isPending ? "Saving…" : "Save picture"}</button><button type="button" className="admin-btn" onClick={() => setDraft(null)}>Cancel</button></div>
                </form>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
