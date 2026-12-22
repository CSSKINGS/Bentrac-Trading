import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { bulkProducts, exportProducts, getProductEditor, listAdminProducts } from "@/lib/admin.functions";
import { availabilityLabels, can, canRunBulk, deleteConfirmed, DELETE_WORD, needsTypedConfirmation, recoveryDaysLeft, type Availability, type BulkAction } from "@/lib/admin-rules";
import { queryKeys } from "@/lib/query-keys";
import { AdminError, AdminNotFound, EmptyState, Flag, PageHeader, Pager, downloadCsv, formatDate, formatMoney } from "@/components/admin/ui";

const states = ["active", "published", "draft", "archived", "deleted"] as const;
type State = (typeof states)[number];
const stateLabels: Record<State, string> = { active: "All active", published: "Published", draft: "Unpublished", archived: "Archived", deleted: "Recycle bin" };

const searchSchema = z.object({
  q: z.string().default("").catch(""),
  state: z.string().default("active").catch("active"),
  page: z.number().default(1).catch(1),
});

function toFilters(search: { q: string; state: string; page: number }) {
  const state = (states as readonly string[]).includes(search.state) ? (search.state as State) : "active";
  return { q: search.q.slice(0, 100), state, page: Math.max(1, Math.floor(search.page)) };
}

const productsOptions = (filters: ReturnType<typeof toFilters>) => ({
  queryKey: queryKeys.adminProducts(filters),
  queryFn: () => listAdminProducts({ data: filters }),
});

export const Route = createFileRoute("/_authenticated/admin/products/")({
  staticData: { sitemap: false },
  validateSearch: searchSchema,
  loaderDeps: ({ search }) => toFilters(search),
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(productsOptions(deps)),
  component: ProductsPage,
  errorComponent: AdminError,
  notFoundComponent: AdminNotFound,
});

const actionText: Record<BulkAction, { button: string; verb: string; done: string }> = {
  publish: { button: "Publish", verb: "Publish", done: "published" },
  unpublish: { button: "Unpublish", verb: "Unpublish", done: "unpublished" },
  archive: { button: "Archive", verb: "Archive", done: "archived" },
  unarchive: { button: "Restore from archive", verb: "Restore", done: "restored from the archive" },
  set_category: { button: "Change category", verb: "Move", done: "moved" },
  delete: { button: "Delete", verb: "Delete", done: "moved to the recycle bin" },
  restore: { button: "Restore", verb: "Restore", done: "restored" },
  purge: { button: "Delete permanently", verb: "Permanently delete", done: "permanently deleted" },
};
const actionsFor: Record<State, BulkAction[]> = {
  active: ["publish", "unpublish", "set_category", "archive", "delete"],
  published: ["unpublish", "set_category", "archive", "delete"],
  draft: ["publish", "set_category", "archive", "delete"],
  archived: ["unarchive", "delete"],
  deleted: ["restore", "purge"],
};

type Pending = { action: BulkAction; count: number; allMatching: boolean; ids: string[] };
type Skipped = { code: string | null; name: string; reason: string };

function ProductsPage() {
  const filters = toFilters(Route.useSearch());
  const { role } = Route.useRouteContext();
  const navigate = Route.useNavigate();
  const queryClient = useQueryClient();
  const { data } = useSuspenseQuery(productsOptions(filters));
  const canEdit = can(role, "editProducts");
  const { data: editorOptions } = useQuery({ queryKey: queryKeys.adminProduct("new"), queryFn: () => getProductEditor({ data: { id: "new" } }), enabled: canEdit });
  const [term, setTerm] = useState(filters.q);
  const [selected, setSelected] = useState<string[]>([]);
  const [allMatching, setAllMatching] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [typed, setTyped] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [skipped, setSkipped] = useState<Skipped[]>([]);
  const runBulk = useServerFn(bulkProducts);
  const runExport = useServerFn(exportProducts);

  // A selection only ever refers to the list that is on screen.
  const listKey = `${filters.state}|${filters.q}|${filters.page}`;
  useEffect(() => { setSelected([]); setAllMatching(false); }, [listKey]);

  const pageIds = data.products.map((product) => product.id);
  const allOnPage = pageIds.length > 0 && pageIds.every((id) => selected.includes(id));
  const count = allMatching ? data.total : selected.length;
  const closeDialog = () => { setPending(null); setTyped(""); setCategoryId(""); };

  const bulkMutation = useMutation({
    mutationFn: (input: Pending) => runBulk({
      data: {
        action: input.action,
        categoryId: input.action === "set_category" ? categoryId || null : null,
        ids: input.allMatching ? [] : input.ids,
        filter: input.allMatching ? { q: filters.q, state: filters.state } : null,
        expectedCount: input.count,
        confirmation: typed,
      },
    }),
    onSuccess: async (result, input) => {
      if (!result.ok) { toast.error(result.message); return; }
      const text = actionText[input.action];
      if (result.affected > 0) toast.success(`${result.affected} ${result.affected === 1 ? "product" : "products"} ${text.done}.`);
      else toast.error("No products were changed. See the reasons below the list.");
      setSkipped(result.skipped);
      setSelected([]);
      setAllMatching(false);
      closeDialog();
      await queryClient.invalidateQueries();
    },
    onError: (error) => toast.error(error.message.startsWith("Forbidden") ? "Your role does not allow this." : "Nothing was changed. Please try again."),
  });
  const exportMutation = useMutation({
    mutationFn: async () => {
      const rows: Awaited<ReturnType<typeof runExport>> = [];
      while (true) {
        const page = await runExport({ data: { offset: rows.length } });
        if (page.length === 0) return rows;
        rows.push(...page);
      }
    },
    onSuccess: (rows) => downloadCsv(`bentrac-products-${new Date().toISOString().slice(0, 10)}.csv`, rows),
    onError: () => toast.error("The export could not be created. Please try again."),
  });

  const available = actionsFor[filters.state].filter((action) => canRunBulk(role, action, count));
  const mustType = pending ? needsTypedConfirmation(pending.action, pending.count) : false;
  const confirmDisabled = bulkMutation.isPending || (mustType && !deleteConfirmed(typed)) || (pending?.action === "set_category" && !categoryId);

  return (
    <>
      <PageHeader
        eyebrow="Catalogue"
        title="Products"
        body="Create, edit, publish and archive the products shown on the website."
        actions={<><button type="button" className="admin-btn" disabled={exportMutation.isPending} onClick={() => exportMutation.mutate()}>{exportMutation.isPending ? "Exporting…" : "Export CSV"}</button>{canEdit && <Link to="/admin/products/$productId" params={{ productId: "new" }} className="admin-btn-primary">Add product</Link>}</>}
      />
      <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap gap-1" role="tablist" aria-label="Product filter">
          {states.map((state) => (
            <button key={state} type="button" role="tab" aria-selected={filters.state === state} onClick={() => void navigate({ to: ".", search: (prev) => ({ ...prev, state, page: 1 }) })} className={`px-3 py-2 text-sm font-semibold ${filters.state === state ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:text-primary"}`}>{stateLabels[state]}</button>
          ))}
        </div>
        <form className="flex w-full gap-2 sm:w-auto" onSubmit={(event) => { event.preventDefault(); void navigate({ to: ".", search: (prev) => ({ ...prev, q: term.trim(), page: 1 }) }); }}>
          <label className="sr-only" htmlFor="product-search">Search products</label>
          <input id="product-search" className="admin-field sm:w-64" placeholder="Search name or code" value={term} onChange={(event) => setTerm(event.target.value)} />
          <button type="submit" className="admin-btn">Search</button>
        </form>
      </div>
      {filters.state === "deleted" && <p className="mt-4 border-l-2 border-primary bg-background px-4 py-3 text-sm text-muted-foreground">Deleted products are hidden from customers and can be restored for 30 days. Quotations that contain them keep their details.</p>}

      {canEdit && selected.length > 0 && (
        <div className="mt-5 border border-primary/30 bg-background p-4" role="region" aria-label="Bulk actions">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <p className="font-semibold">{count} {count === 1 ? "product" : "products"} selected</p>
            {allOnPage && data.total > pageIds.length && !allMatching && <button type="button" className="font-semibold text-primary hover:underline" onClick={() => setAllMatching(true)}>Select all {data.total} that match</button>}
            <button type="button" className="text-muted-foreground hover:text-primary" onClick={() => { setSelected([]); setAllMatching(false); }}>Clear selection</button>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {available.map((action) => <button key={action} type="button" className={action === "delete" || action === "purge" ? "admin-btn-danger" : "admin-btn"} onClick={() => setPending({ action, count, allMatching, ids: selected })}>{actionText[action].button}</button>)}
            {available.length === 0 && <p className="text-sm text-muted-foreground">Your role cannot change this many products at once.</p>}
          </div>
        </div>
      )}

      {data.products.length === 0 ? (
        <EmptyState title="No products here" body={filters.q ? "No products match that search." : filters.state === "deleted" ? "The recycle bin is empty." : "Add a product or import a CSV file to fill this list."} action={canEdit && filters.state !== "deleted" ? <Link to="/admin/products/$productId" params={{ productId: "new" }} className="admin-btn-primary">Add product</Link> : undefined} />
      ) : (
        <div className="mt-5 overflow-x-auto border border-border bg-background">
          <table className="w-full min-w-[820px] border-collapse">
            <thead className="border-b border-border bg-muted"><tr>
              {canEdit && <th className="admin-th w-10"><input type="checkbox" aria-label="Select all products on this page" className="h-4 w-4 accent-primary" checked={allOnPage} onChange={(event) => { setAllMatching(false); setSelected(event.target.checked ? pageIds : []); }} /></th>}
              <th className="admin-th">Product</th><th className="admin-th">Category</th><th className="admin-th">Status</th><th className="admin-th">{can(role, "suppliers") ? "Supplier · price" : "Price"}</th><th className="admin-th">{filters.state === "deleted" ? "Deleted" : "Updated"}</th>
            </tr></thead>
            <tbody className="divide-y divide-border">
              {data.products.map((product) => (
                <tr key={product.id}>
                  {canEdit && <td className="admin-td"><input type="checkbox" aria-label={`Select ${product.name}`} className="h-4 w-4 accent-primary" checked={selected.includes(product.id)} onChange={(event) => { setAllMatching(false); setSelected((current) => (event.target.checked ? [...current, product.id] : current.filter((id) => id !== product.id))); }} /></td>}
                  <td className="admin-td">
                    <Link to="/admin/products/$productId" params={{ productId: product.id }} className="flex items-center gap-3 hover:text-primary">
                      <span className="h-11 w-11 shrink-0 bg-muted">{product.image && <img src={product.image} alt="" className="h-full w-full object-contain" />}</span>
                      <span className="min-w-0"><span className="block font-semibold">{product.name}</span><span className="block text-xs text-muted-foreground">{[product.code, product.brand].filter(Boolean).join(" · ") || "No code"}</span></span>
                    </Link>
                  </td>
                  <td className="admin-td text-muted-foreground">{product.category || "—"}</td>
                  <td className="admin-td"><div className="flex flex-wrap gap-1">{product.isArchived ? <Flag>Archived</Flag> : product.isPublished ? <Flag tone="success">Published</Flag> : <Flag>Unpublished</Flag>}{!product.hasImage && <Flag tone="red">No picture</Flag>}{!product.isVerified && <Flag tone="red">Not verified</Flag>}{product.isFeatured && <Flag tone="primary">Featured</Flag>}{product.availability !== "unknown" && <Flag>{availabilityLabels[product.availability as Availability] ?? product.availability}</Flag>}</div></td>
                  <td className="admin-td whitespace-nowrap text-muted-foreground">{product.supplier && <span className="block text-xs">{product.supplier}</span>}{product.price === null ? "—" : <>{formatMoney(product.price)}<span className="block text-xs">{product.priceVisible ? "Shown publicly" : "Private"}</span></>}</td>
                  <td className="admin-td whitespace-nowrap text-xs text-muted-foreground">{product.deletedAt ? <>{formatDate(product.deletedAt, false)}<span className="block">{recoveryDaysLeft(product.deletedAt)} days left to restore</span></> : formatDate(product.updatedAt, false)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {skipped.length > 0 && (
        <section className="admin-panel mt-5" aria-label="Products that were not changed">
          <div className="flex items-center justify-between gap-4"><h2 className="font-display text-base font-semibold text-primary">{skipped.length} {skipped.length === 1 ? "product was" : "products were"} not changed</h2><button type="button" className="text-sm text-muted-foreground hover:text-primary" onClick={() => setSkipped([])}>Dismiss</button></div>
          <ul className="mt-3 max-h-56 space-y-1 overflow-y-auto text-sm">{skipped.map((item, index) => <li key={`${item.code}-${index}`}><span className="font-semibold">{item.name}</span>{item.code && <span className="text-muted-foreground"> ({item.code})</span>}: <span className="text-muted-foreground">{item.reason}</span></li>)}</ul>
        </section>
      )}
      <Pager page={filters.page} total={data.total} pageSize={data.pageSize} onPage={(page) => void navigate({ to: ".", search: (prev) => ({ ...prev, page }) })} />

      {pending && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-ink/60 p-4" onKeyDown={(event) => { if (event.key === "Escape") closeDialog(); }}>
          <div role="dialog" aria-modal="true" aria-labelledby="bulk-title" className="w-full max-w-md border border-border bg-background p-6 shadow-editorial">
            <h2 id="bulk-title" className="font-display text-xl font-semibold text-primary">{actionText[pending.action].verb} {pending.count} {pending.count === 1 ? "product" : "products"}?</h2>
            <p className="mt-3 text-sm leading-6 text-muted-foreground">
              {pending.action === "delete" && "They move to the recycle bin, disappear from the website and can be restored for 30 days. Quotations that contain them are not changed."}
              {pending.action === "purge" && "This cannot be undone. Products that appear in customer quotations are kept and will be skipped."}
              {pending.action === "publish" && "Products without a picture, a category or verified details are skipped."}
              {pending.action === "unpublish" && "They stay in the catalogue but are hidden from the website."}
              {pending.action === "archive" && "Archived products are hidden from the website and can be restored at any time."}
              {(pending.action === "unarchive" || pending.action === "restore") && "They return to the catalogue with the publishing setting they had before."}
              {pending.action === "set_category" && "Choose the category these products should move to."}
            </p>
            {pending.action === "set_category" && (
              <div className="mt-4"><label className="admin-label" htmlFor="bulk-category">New category</label><select id="bulk-category" className="admin-field" value={categoryId} onChange={(event) => setCategoryId(event.target.value)}><option value="">Choose a category</option>{(editorOptions?.categories ?? []).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></div>
            )}
            {mustType && (
              <div className="mt-4"><label className="admin-label" htmlFor="bulk-confirm">Type {DELETE_WORD} to confirm</label><input id="bulk-confirm" className="admin-field" autoComplete="off" autoFocus value={typed} onChange={(event) => setTyped(event.target.value)} /></div>
            )}
            <div className="mt-6 flex flex-wrap justify-end gap-2">
              <button type="button" className="admin-btn" onClick={closeDialog}>Cancel</button>
              <button type="button" className={pending.action === "delete" || pending.action === "purge" ? "admin-btn-danger" : "admin-btn-primary"} disabled={confirmDisabled} onClick={() => bulkMutation.mutate(pending)}>{bulkMutation.isPending ? "Working…" : `${actionText[pending.action].verb} ${pending.count}`}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
