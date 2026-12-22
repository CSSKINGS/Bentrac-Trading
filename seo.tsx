import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { getSeoSettings, saveBusinessDetails, saveCategorySeo, savePageSeo, type BusinessErrors } from "@/lib/seo-admin.functions";
import { queryKeys } from "@/lib/query-keys";
import { seoPages, type BusinessDetails } from "@/lib/site";
import { AdminError, AdminNotFound, PageHeader } from "@/components/admin/ui";
import { SearchPreview } from "@/components/admin/search-preview";

const seoOptions = () => ({ queryKey: queryKeys.adminSeo, queryFn: () => getSeoSettings() });

export const Route = createFileRoute("/_authenticated/admin/seo")({
  staticData: { sitemap: false },
  loader: ({ context }) => context.queryClient.ensureQueryData(seoOptions()),
  component: SeoPage,
  errorComponent: AdminError,
  notFoundComponent: AdminNotFound,
});

type Settings = Awaited<ReturnType<typeof getSeoSettings>>;
type BusinessForm = Omit<BusinessDetails, "serviceAreas" | "serviceRegions"> & { serviceAreas: string; serviceRegions: string };
const lines = (value: string) => value.split("\n").map((item) => item.trim()).filter(Boolean);

function SeoPage() {
  const { data } = useSuspenseQuery(seoOptions());
  return (
    <>
      <PageHeader eyebrow="Website" title="Search & business details" body="The details Google and visitors see about Bentrac: contact details, opening hours, delivery areas, and the title and description of each page. Leave a field empty rather than guessing; empty details are simply not shown." />
      <Checks checks={data.checks} />
      <BusinessSection business={data.business} />
      <PagesSection pages={data.pages} />
      <CategoriesSection categories={data.categories} />
    </>
  );
}

function useRefresh() {
  const queryClient = useQueryClient();
  return () => Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.adminSeo }),
    queryClient.invalidateQueries({ queryKey: queryKeys.settings }),
    queryClient.invalidateQueries({ queryKey: queryKeys.categories }),
    queryClient.invalidateQueries({ queryKey: ["category"] }),
  ]);
}

function Checks({ checks }: { checks: Settings["checks"] }) {
  const items: [string, number, string][] = [
    ["Products on the website", checks.liveProducts, ""],
    ["Without a description", checks.withoutDescription, "Add a description so the product can be found in searches."],
    ["Without a picture", checks.withoutPicture, "Products without a picture rarely appear in image results."],
    ["Hidden from search engines", checks.hiddenFromSearch, "Products whose details are not marked as verified are kept out of search results."],
    ["Pictures without a description", checks.picturesWithoutDescription, "The product name is used instead."],
  ];
  return (
    <section className="admin-panel mt-6" aria-labelledby="seo-checks">
      <h2 id="seo-checks" className="font-display text-lg font-semibold text-primary">Checks</h2>
      <dl className="mt-4 grid gap-px border border-border bg-border sm:grid-cols-2 lg:grid-cols-5">
        {items.map(([label, value, hint]) => <div key={label} className="bg-background p-4"><dt className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">{label}</dt><dd className={`mt-2 font-display text-2xl font-semibold ${hint && value > 0 ? "text-destructive" : "text-primary"}`}>{value}</dd>{hint && value > 0 && <p className="mt-1 text-xs leading-5 text-muted-foreground">{hint}</p>}</div>)}
      </dl>
      {checks.duplicateNames.length > 0 && <div className="mt-4"><p className="text-sm font-semibold text-destructive">{checks.duplicateNames.length} products share a name, so they share a search title:</p><ul className="mt-2 list-disc pl-5 text-sm text-muted-foreground">{checks.duplicateNames.map((item) => <li key={item.id}>{item.name}</li>)}</ul></div>}
    </section>
  );
}

function BusinessSection({ business }: { business: BusinessDetails }) {
  const refresh = useRefresh();
  const [form, setForm] = useState<BusinessForm>({ ...business, serviceAreas: business.serviceAreas.join("\n"), serviceRegions: business.serviceRegions.join("\n") });
  const [errors, setErrors] = useState<BusinessErrors>({});
  const save = useServerFn(saveBusinessDetails);
  const mutation = useMutation({
    mutationFn: () => save({ data: { ...form, serviceAreas: lines(form.serviceAreas), serviceRegions: lines(form.serviceRegions) } }),
    onSuccess: async (result) => {
      if (!result.ok) { setErrors(result.fieldErrors); toast.error("Some details need attention."); return; }
      setErrors({});
      toast.success("Business details saved");
      await refresh();
    },
    onError: () => toast.error("The details could not be saved. Check the name, email, town and province, then try again."),
  });
  const set = <K extends keyof BusinessForm>(key: K, value: BusinessForm[K]) => setForm((current) => ({ ...current, [key]: value }));
  const field = (key: Exclude<keyof BusinessForm, "receivesVisitors">, label: string, hint?: string, type = "text") => (
    <div>
      <label className="admin-label" htmlFor={`b-${key}`}>{label}</label>
      <input id={`b-${key}`} type={type} className="admin-field" value={form[key]} aria-invalid={Boolean(errors[key as keyof BusinessErrors])} onChange={(event) => set(key, event.target.value)} />
      {hint && <p className="mt-1 text-xs leading-5 text-muted-foreground">{hint}</p>}
      {errors[key as keyof BusinessErrors] && <p className="admin-error" role="alert">{errors[key as keyof BusinessErrors]}</p>}
    </div>
  );
  return (
    <form className="admin-panel mt-6" aria-labelledby="business-heading" onSubmit={(event) => { event.preventDefault(); mutation.mutate(); }}>
      <h2 id="business-heading" className="font-display text-lg font-semibold text-primary">Business details</h2>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">Use exactly the same name, address and phone number as on your Google Business Profile.</p>
      <div className="mt-5 grid gap-5 sm:grid-cols-2">
        {field("name", "Business name")}
        {field("email", "Email address", undefined, "email")}
        {field("phone", "Phone number", "Shown as a tap-to-call link.", "tel")}
        {field("whatsapp", "WhatsApp number", "With the country code, for example 27645176948.", "tel")}
        {field("locality", "Town")}
        {field("region", "Province")}
        <div className="sm:col-span-2">
          <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-1 h-4 w-4 accent-primary" checked={form.receivesVisitors} onChange={(event) => set("receivesVisitors", event.target.checked)} /><span><span className="font-semibold">Customers can visit our premises</span><span className="block text-xs leading-5 text-muted-foreground">When ticked, the street address, a map and a Get Directions link appear on the Contact page. When not ticked, only the town is shown.</span></span></label>
        </div>
        {field("streetAddress", "Street address", "Only shown when customers can visit.")}
        {field("postalCode", "Postal code")}
        <div className="sm:col-span-2"><label className="admin-label" htmlFor="b-hours">Opening hours</label><textarea id="b-hours" className="admin-field !h-24 py-2" placeholder={"One line per entry, for example:\nMonday to Friday 08:00–17:00"} value={form.hours} onChange={(event) => set("hours", event.target.value)} /></div>
        <div><label className="admin-label" htmlFor="b-areas">Towns you deliver to</label><textarea id="b-areas" className="admin-field !h-48 py-2" value={form.serviceAreas} onChange={(event) => set("serviceAreas", event.target.value)} /><p className="mt-1 text-xs leading-5 text-muted-foreground">One per line. List only places you really deliver to.</p></div>
        <div><label className="admin-label" htmlFor="b-regions">Wider regions</label><textarea id="b-regions" className="admin-field !h-48 py-2" value={form.serviceRegions} onChange={(event) => set("serviceRegions", event.target.value)} /><p className="mt-1 text-xs leading-5 text-muted-foreground">Districts and provinces, one per line.</p></div>
      </div>
      <h3 className="mt-8 font-display text-base font-semibold text-primary">Google and Bing</h3>
      <div className="mt-4 grid gap-5 sm:grid-cols-2">
        {field("googleBusinessUrl", "Google Business Profile link", undefined, "url")}
        {field("googleReviewUrl", "Google review link", "The link customers use to leave a review.", "url")}
        {field("mapsUrl", "Google Maps link", "Optional. Used for Get Directions instead of the address.", "url")}
        {field("googleVerification", "Google Search Console code", "Only the code from the HTML tag option.")}
        {field("bingVerification", "Bing Webmaster Tools code", "Only the code from the meta tag option.")}
      </div>
      <button type="submit" className="admin-btn-primary mt-6" disabled={mutation.isPending}>{mutation.isPending ? "Saving…" : "Save business details"}</button>
    </form>
  );
}

function PagesSection({ pages }: { pages: Settings["pages"] }) {
  const refresh = useRefresh();
  const [open, setOpen] = useState<string | null>(null);
  const [draft, setDraft] = useState({ title: "", description: "", noindex: false });
  const save = useServerFn(savePageSeo);
  const mutation = useMutation({
    mutationFn: (path: string) => save({ data: { path, ...draft } }),
    onSuccess: async () => { toast.success("Page details saved"); setOpen(null); await refresh(); },
    onError: () => toast.error("The page details could not be saved."),
  });
  return (
    <section className="admin-panel mt-6" aria-labelledby="pages-heading">
      <h2 id="pages-heading" className="font-display text-lg font-semibold text-primary">Page titles and descriptions</h2>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">How each page may appear in Google. Leave a field empty to use the wording already written for it.</p>
      <ul className="mt-5 divide-y divide-border border-y border-border">
        {seoPages.map((page) => {
          const saved = pages[page.path];
          const editing = open === page.path;
          const title = editing ? draft.title || page.title : saved?.title || page.title;
          const description = editing ? draft.description || page.description : saved?.description || page.description;
          return (
            <li key={page.path} className="py-5">
              <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="text-sm font-semibold">{page.name} <span className="font-normal text-muted-foreground">{page.path}</span>{saved?.noindex && <span className="ml-2 text-xs font-semibold text-destructive">Hidden from search engines</span>}</h3>{!editing && <button type="button" className="admin-btn" onClick={() => { setDraft({ title: saved?.title ?? "", description: saved?.description ?? "", noindex: saved?.noindex ?? false }); setOpen(page.path); }}>Edit {page.name}</button>}</div>
              <div className="mt-3 grid gap-5 lg:grid-cols-2">
                <SearchPreview title={title} description={description} path={page.path} />
                {editing && (
                  <form className="grid content-start gap-4" onSubmit={(event) => { event.preventDefault(); mutation.mutate(page.path); }}>
                    <div><label className="admin-label" htmlFor={`pg-title-${page.name}`}>Search title</label><input id={`pg-title-${page.name}`} className="admin-field" maxLength={120} placeholder={page.title} value={draft.title} onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))} /></div>
                    <div><label className="admin-label" htmlFor={`pg-desc-${page.name}`}>Search description</label><textarea id={`pg-desc-${page.name}`} className="admin-field !h-24 py-2" maxLength={300} placeholder={page.description} value={draft.description} onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))} /></div>
                    <label className="flex items-center gap-3 text-sm"><input type="checkbox" className="h-4 w-4 accent-primary" checked={draft.noindex} onChange={(event) => setDraft((current) => ({ ...current, noindex: event.target.checked }))} />Hide this page from search engines</label>
                    <div className="flex gap-2"><button type="submit" className="admin-btn-primary" disabled={mutation.isPending}>Save page</button><button type="button" className="admin-btn" onClick={() => setOpen(null)}>Cancel</button></div>
                  </form>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function CategoriesSection({ categories }: { categories: Settings["categories"] }) {
  const refresh = useRefresh();
  const [open, setOpen] = useState<string | null>(null);
  const [draft, setDraft] = useState({ seoTitle: "", seoDescription: "" });
  const save = useServerFn(saveCategorySeo);
  const mutation = useMutation({
    mutationFn: (id: string) => save({ data: { id, ...draft } }),
    onSuccess: async () => { toast.success("Category details saved"); setOpen(null); await refresh(); },
    onError: () => toast.error("The category could not be saved."),
  });
  return (
    <section className="admin-panel mt-6" aria-labelledby="categories-heading">
      <h2 id="categories-heading" className="font-display text-lg font-semibold text-primary">Category titles and descriptions</h2>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">Each category has its own page. Product titles and descriptions are edited on each product.</p>
      <ul className="mt-5 divide-y divide-border border-y border-border">
        {categories.filter((category) => category.isPublished).map((category) => {
          const editing = open === category.id;
          const fallbackTitle = `${category.name} Suppliers in Bushbuckridge, Mpumalanga | Bentrac Trading`;
          const fallbackDescription = `${category.description} Request a personalised quotation from Bentrac Trading Enterprise in Bushbuckridge, delivering across South Africa.`;
          const title = (editing ? draft.seoTitle : category.seoTitle) || fallbackTitle;
          const description = (editing ? draft.seoDescription : category.seoDescription) || fallbackDescription;
          return (
            <li key={category.id} className="py-5">
              <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="text-sm font-semibold">{category.name}</h3>{!editing && <button type="button" className="admin-btn" onClick={() => { setDraft({ seoTitle: category.seoTitle, seoDescription: category.seoDescription }); setOpen(category.id); }}>Edit {category.name}</button>}</div>
              <div className="mt-3 grid gap-5 lg:grid-cols-2">
                <SearchPreview title={title} description={description} path={`/categories/${category.slug}`} />
                {editing && (
                  <form className="grid content-start gap-4" onSubmit={(event) => { event.preventDefault(); mutation.mutate(category.id); }}>
                    <div><label className="admin-label" htmlFor={`cat-title-${category.slug}`}>Search title</label><input id={`cat-title-${category.slug}`} className="admin-field" maxLength={120} placeholder={fallbackTitle} value={draft.seoTitle} onChange={(event) => setDraft((current) => ({ ...current, seoTitle: event.target.value }))} /></div>
                    <div><label className="admin-label" htmlFor={`cat-desc-${category.slug}`}>Search description</label><textarea id={`cat-desc-${category.slug}`} className="admin-field !h-24 py-2" maxLength={300} placeholder={fallbackDescription} value={draft.seoDescription} onChange={(event) => setDraft((current) => ({ ...current, seoDescription: event.target.value }))} /></div>
                    <div className="flex gap-2"><button type="submit" className="admin-btn-primary" disabled={mutation.isPending}>Save category</button><button type="button" className="admin-btn" onClick={() => setOpen(null)}>Cancel</button></div>
                  </form>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
