import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { listSuppliers, saveSupplier, type SupplierFieldErrors } from "@/lib/admin.functions";
import { queryKeys } from "@/lib/query-keys";
import { AdminError, AdminNotFound, Flag, PageHeader, formatDate } from "@/components/admin/ui";

const suppliersOptions = () => ({ queryKey: queryKeys.adminSuppliers, queryFn: () => listSuppliers() });

export const Route = createFileRoute("/_authenticated/admin/suppliers")({
  staticData: { sitemap: false },
  loader: ({ context }) => context.queryClient.ensureQueryData(suppliersOptions()),
  component: SuppliersPage,
  errorComponent: AdminError,
  notFoundComponent: AdminNotFound,
});

type Supplier = Awaited<ReturnType<typeof listSuppliers>>[number];
const blank = { id: null as string | null, name: "", website: "", contactDetails: "", permissionConfirmed: false, permissionNote: "", isActive: true };

function SuppliersPage() {
  const queryClient = useQueryClient();
  const { data: suppliers } = useSuspenseQuery(suppliersOptions());
  const [form, setForm] = useState<typeof blank | null>(null);
  const [errors, setErrors] = useState<SupplierFieldErrors>({});
  const save = useServerFn(saveSupplier);
  const saveMutation = useMutation({
    mutationFn: (input: typeof blank) => save({ data: input }),
    onSuccess: async (result) => {
      if (!result.ok) { setErrors(result.fieldErrors); return; }
      toast.success("Supplier saved");
      setForm(null);
      await queryClient.invalidateQueries();
    },
    onError: () => toast.error("The supplier could not be saved. Please try again."),
  });
  const open = (supplier: Supplier | null) => {
    setErrors({});
    setForm(supplier ? { id: supplier.id, name: supplier.name, website: supplier.website, contactDetails: supplier.contactDetails, permissionConfirmed: supplier.permissionConfirmed, permissionNote: supplier.permissionNote, isActive: supplier.isActive } : { ...blank });
  };
  const set = <K extends keyof typeof blank>(key: K, value: (typeof blank)[K]) => setForm((current) => (current ? { ...current, [key]: value } : current));

  return (
    <>
      <PageHeader eyebrow="Confidential" title="Suppliers" body="Where Bentrac sources its products. Supplier names, links, costs and margins are never shown on the website and are hidden from Viewers." actions={<button type="button" className="admin-btn-primary" onClick={() => open(null)}>Add supplier</button>} />

      {form && (
        <form className="admin-panel mt-6 grid gap-5 sm:grid-cols-2" noValidate onSubmit={(event) => { event.preventDefault(); setErrors({}); saveMutation.mutate(form); }}>
          <h2 className="font-display text-lg font-semibold text-primary sm:col-span-2">{form.id ? "Edit supplier" : "Add supplier"}</h2>
          <div><label className="admin-label" htmlFor="s-name">Supplier name *</label><input id="s-name" className="admin-field" maxLength={160} value={form.name} aria-invalid={Boolean(errors.name)} onChange={(event) => set("name", event.target.value)} />{errors.name && <p className="admin-error" role="alert">{errors.name}</p>}</div>
          <div><label className="admin-label" htmlFor="s-website">Website</label><input id="s-website" className="admin-field" maxLength={300} placeholder="https://" value={form.website} aria-invalid={Boolean(errors.website)} onChange={(event) => set("website", event.target.value)} />{errors.website && <p className="admin-error" role="alert">{errors.website}</p>}</div>
          <div className="sm:col-span-2"><label className="admin-label" htmlFor="s-contact">Contact details</label><textarea id="s-contact" className="admin-field min-h-20 resize-y py-2.5" maxLength={1000} value={form.contactDetails} onChange={(event) => set("contactDetails", event.target.value)} /></div>
          <label className="flex cursor-pointer items-start gap-3 sm:col-span-2"><input type="checkbox" className="mt-1 h-4 w-4 accent-primary" checked={form.permissionConfirmed} onChange={(event) => set("permissionConfirmed", event.target.checked)} /><span><span className="block text-sm font-semibold">Written permission confirmed</span><span className="block text-xs leading-5 text-muted-foreground">The supplier agreed in writing that Bentrac may reuse its product details and pictures. Products can only be imported from suppliers with this ticked.</span></span></label>
          <div className="sm:col-span-2"><label className="admin-label" htmlFor="s-note">Permission note</label><textarea id="s-note" className="admin-field min-h-20 resize-y py-2.5" maxLength={1000} placeholder="Who gave permission, when, and where the letter or email is kept" value={form.permissionNote} aria-invalid={Boolean(errors.permissionNote)} onChange={(event) => set("permissionNote", event.target.value)} />{errors.permissionNote && <p className="admin-error" role="alert">{errors.permissionNote}</p>}</div>
          <label className="flex cursor-pointer items-start gap-3 sm:col-span-2"><input type="checkbox" className="mt-1 h-4 w-4 accent-primary" checked={form.isActive} onChange={(event) => set("isActive", event.target.checked)} /><span><span className="block text-sm font-semibold">Active supplier</span><span className="block text-xs leading-5 text-muted-foreground">Untick to stop new imports from this supplier. Its existing products are not changed.</span></span></label>
          <div className="flex gap-2 sm:col-span-2"><button type="submit" className="admin-btn-primary" disabled={saveMutation.isPending}>{saveMutation.isPending ? "Saving…" : "Save supplier"}</button><button type="button" className="admin-btn" onClick={() => setForm(null)}>Cancel</button></div>
        </form>
      )}

      <div className="mt-6 overflow-x-auto border border-border bg-background">
        <table className="w-full min-w-[680px] border-collapse">
          <thead className="border-b border-border bg-muted"><tr><th className="admin-th">Supplier</th><th className="admin-th">Permission</th><th className="admin-th">Products</th><th className="admin-th">Updated</th><th className="admin-th"><span className="sr-only">Actions</span></th></tr></thead>
          <tbody className="divide-y divide-border">
            {suppliers.map((supplier) => (
              <tr key={supplier.id}>
                <td className="admin-td"><span className="block font-semibold">{supplier.name}</span>{supplier.website && <span className="block text-xs text-muted-foreground">{supplier.website}</span>}</td>
                <td className="admin-td"><div className="flex flex-wrap gap-1">{supplier.permissionConfirmed ? <Flag tone="success">Confirmed</Flag> : <Flag tone="red">Not confirmed</Flag>}{!supplier.isActive && <Flag>Inactive</Flag>}</div>{supplier.permissionNote && <p className="mt-1.5 max-w-sm text-xs leading-5 text-muted-foreground">{supplier.permissionNote}</p>}</td>
                <td className="admin-td">{supplier.products}</td>
                <td className="admin-td whitespace-nowrap text-xs text-muted-foreground">{formatDate(supplier.updatedAt, false)}</td>
                <td className="admin-td text-right"><button type="button" className="text-sm font-semibold text-primary hover:underline" onClick={() => open(supplier)}>Edit<span className="sr-only"> {supplier.name}</span></button></td>
              </tr>
            ))}
            {suppliers.length === 0 && <tr><td className="admin-td text-muted-foreground" colSpan={5}>No suppliers yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
