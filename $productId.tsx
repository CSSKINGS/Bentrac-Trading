import { createFileRoute, Link } from "@tanstack/react-router";
import { SearchPreview } from "@/components/admin/search-preview";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { deleteProductImage, getProductEditor, saveProduct, uploadProductImage, type ProductFieldErrors } from "@/lib/admin.functions";
import { availabilityLabels, can, marginPercent, sellingPriceFrom, type Availability } from "@/lib/admin-rules";
import { queryKeys } from "@/lib/query-keys";
import { AdminError, AdminNotFound, PageHeader, formatMoney } from "@/components/admin/ui";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const editorOptions = (id: string) => ({ queryKey: queryKeys.adminProduct(id), queryFn: () => getProductEditor({ data: { id: id === "new" ? "new" : id } }) });

export const Route = createFileRoute("/_authenticated/admin/products/$productId")({
  staticData: { sitemap: false },
  loader: ({ context, params }) => {
    if (params.productId !== "new" && !uuidPattern.test(params.productId)) throw new Error("Invalid product");
    return context.queryClient.ensureQueryData(editorOptions(params.productId));
  },
  component: ProductEditorPage,
  errorComponent: AdminError,
  notFoundComponent: AdminNotFound,
});

function ProductEditorPage() {
  const { productId } = Route.useParams();
  const { data } = useSuspenseQuery(editorOptions(productId));
  // Remount the form when a different product loads so its fields start from that product's saved values.
  return <ProductForm key={data.product?.id ?? "new"} data={data} />;
}

function ProductForm({ data }: { data: Awaited<ReturnType<typeof getProductEditor>> }) {
  const navigate = Route.useNavigate();
  const queryClient = useQueryClient();
  const product = data.product;
  const [form, setForm] = useState({
    name: product?.name ?? "",
    slug: product?.slug ?? "",
    code: product?.code ?? "",
    categoryId: product?.categoryId ?? "",
    brandName: product?.brandName ?? "",
    description: product?.description ?? "",
    isPublished: product?.isPublished ?? false,
    isFeatured: product?.isFeatured ?? false,
    isDemonstrative: product?.isDemonstrative ?? false,
    isVerified: product?.isVerified ?? false,
    price: product?.price === null || product?.price === undefined ? "" : String(product.price),
    priceVisible: product?.priceVisible ?? false,
    subcategory: product?.subcategory ?? "",
    packSize: product?.packSize ?? "",
    unitOfMeasure: product?.unitOfMeasure ?? "",
    modelNumber: product?.modelNumber ?? "",
    seoTitle: product?.seoTitle ?? "",
    seoDescription: product?.seoDescription ?? "",
    supplierId: product?.sourcing.supplierId ?? "",
    supplierCode: product?.sourcing.supplierCode ?? "",
    supplierUrl: product?.sourcing.supplierUrl ?? "",
    costPrice: product?.sourcing.costPrice === null || product?.sourcing.costPrice === undefined ? "" : String(product.sourcing.costPrice),
    markupPercent: product?.sourcing.markupPercent === null || product?.sourcing.markupPercent === undefined ? "" : String(product.sourcing.markupPercent),
    availability: (product?.sourcing.availability ?? "unknown") as Availability,
    lastVerifiedOn: product?.sourcing.lastVerifiedOn ?? "",
    notes: product?.sourcing.notes ?? "",
  });
  const [errors, setErrors] = useState<ProductFieldErrors>({});
  const canEdit = can(data.role, "editProducts");
  const seesSourcing = can(data.role, "suppliers");
  const number = (value: string) => (value.trim() === "" ? null : Number(value));
  const cost = number(form.costPrice);
  const markup = number(form.markupPercent);
  const suggested = cost !== null && markup !== null && Number.isFinite(cost) && Number.isFinite(markup) ? sellingPriceFrom(cost, markup) : null;
  const margin = marginPercent(cost !== null && Number.isFinite(cost) ? cost : null, number(form.price));
  const [specs, setSpecs] = useState(product?.specifications ?? []);
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((current) => ({ ...current, [key]: value }));

  const save = useServerFn(saveProduct);
  const upload = useServerFn(uploadProductImage);
  const removeImage = useServerFn(deleteProductImage);

  const saveMutation = useMutation({
    mutationFn: () => {
      const price = form.price.trim() === "" ? null : Number(form.price);
      if (price !== null && (!Number.isFinite(price) || price < 0)) throw new Error("Enter a valid price, or leave it empty.");
      for (const value of [cost, markup]) if (value !== null && (!Number.isFinite(value) || value < 0)) throw new Error("Enter valid cost and markup amounts, or leave them empty.");
      setErrors({});
      return save({
        data: {
          id: product?.id ?? null,
          expectedUpdatedAt: product?.updatedAt ?? null,
          name: form.name,
          slug: form.slug,
          code: form.code,
          categoryId: form.categoryId || null,
          brandName: form.brandName,
          description: form.description,
          isPublished: form.isPublished,
          isFeatured: form.isFeatured,
          isDemonstrative: form.isDemonstrative,
          isVerified: form.isVerified,
          price,
          priceVisible: form.priceVisible,
          subcategory: form.subcategory,
          packSize: form.packSize,
          unitOfMeasure: form.unitOfMeasure,
          modelNumber: form.modelNumber,
          seoTitle: form.seoTitle,
          seoDescription: form.seoDescription,
          sourcing: {
            supplierId: form.supplierId || null,
            supplierCode: form.supplierCode,
            supplierUrl: form.supplierUrl,
            costPrice: cost,
            markupPercent: markup,
            availability: form.availability,
            lastVerifiedOn: form.lastVerifiedOn || null,
            notes: form.notes,
          },
          specifications: specs.filter((spec) => spec.label.trim() && spec.value.trim()),
        },
      });
    },
    onSuccess: async (result) => {
      if (!result.ok) { setErrors(result.fieldErrors); toast.error("The product was not saved. Check the highlighted fields."); return; }
      toast.success("Product saved");
      await queryClient.invalidateQueries();
      if (!product) void navigate({ to: "/admin/products/$productId", params: { productId: result.id }, replace: true });
    },
    onError: (error) => toast.error(error.message),
  });

  const uploadMutation = useMutation({
    mutationFn: (file: File) => {
      const body = new FormData();
      body.set("productId", product?.id ?? "");
      body.set("file", file);
      return upload({ data: body });
    },
    onSuccess: async () => { toast.success("Image added"); await queryClient.invalidateQueries(); },
    onError: (error) => toast.error(error.message),
  });
  const removeMutation = useMutation({
    mutationFn: (id: string) => removeImage({ data: { id } }),
    onSuccess: async () => { toast.success("Image removed"); await queryClient.invalidateQueries(); },
    onError: (error) => toast.error(error.message),
  });

  const toggles = [
    { key: "isPublished", label: "Published", hint: "Visible on the public website. Needs a category, an authorised picture and verified details." },
    { key: "isFeatured", label: "Featured", hint: "Shown in the homepage selection." },
    { key: "isDemonstrative", label: "Demonstrative entry", hint: "Labels the product as an example rather than a specific item." },
    { key: "isVerified", label: "Details verified and approved", hint: "Confirms the details, brand and picture are accurate and may be published; the brand is then shown publicly." },
  ] as const;

  return (
    <form noValidate onSubmit={(event) => { event.preventDefault(); if (canEdit) saveMutation.mutate(); }}>
      <Link to="/admin/products" className="mb-4 inline-block text-sm font-semibold text-muted-foreground hover:text-primary">← All products</Link>
      <PageHeader eyebrow="Catalogue" title={product ? product.name : "Add product"} body={product?.isArchived ? "This product is archived and hidden from the website." : undefined} actions={canEdit ? <button type="submit" className="admin-btn-primary" disabled={saveMutation.isPending}>{saveMutation.isPending ? "Saving…" : "Save product"}</button> : undefined} />
      {errors.form && <p role="alert" className="mt-4 border-l-2 border-destructive bg-destructive/5 px-4 py-3 text-sm text-destructive">{errors.form}</p>}
      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1.4fr_0.6fr]">
        <div className="space-y-6">
          <section className="admin-panel grid gap-5 sm:grid-cols-2">
            <div className="sm:col-span-2"><label className="admin-label" htmlFor="p-name">Product name *</label><input id="p-name" className="admin-field" maxLength={200} value={form.name} aria-invalid={Boolean(errors.name)} onChange={(event) => set("name", event.target.value)} />{errors.name && <p className="admin-error" role="alert">{errors.name}</p>}</div>
            <div><label className="admin-label" htmlFor="p-code">Bentrac product code (SKU)</label><input id="p-code" className="admin-field" maxLength={80} value={form.code} aria-invalid={Boolean(errors.code)} onChange={(event) => set("code", event.target.value)} />{errors.code && <p className="admin-error" role="alert">{errors.code}</p>}</div>
            <div><label className="admin-label" htmlFor="p-slug">Web address name</label><input id="p-slug" className="admin-field" maxLength={200} placeholder="Created from the name" value={form.slug} onChange={(event) => set("slug", event.target.value)} /></div>
            <div><label className="admin-label" htmlFor="p-category">Category *</label><select id="p-category" className="admin-field" value={form.categoryId} aria-invalid={Boolean(errors.categoryId)} onChange={(event) => set("categoryId", event.target.value)}><option value="">Choose a category</option>{data.categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select>{errors.categoryId && <p className="admin-error" role="alert">{errors.categoryId}</p>}</div>
            <div><label className="admin-label" htmlFor="p-subcategory">Subcategory</label><input id="p-subcategory" className="admin-field" maxLength={120} value={form.subcategory} onChange={(event) => set("subcategory", event.target.value)} /></div>
            <div><label className="admin-label" htmlFor="p-brand">Brand</label><input id="p-brand" className="admin-field" maxLength={120} list="brand-options" value={form.brandName} onChange={(event) => set("brandName", event.target.value)} /><datalist id="brand-options">{data.brands.map((brand) => <option key={brand} value={brand} />)}</datalist></div>
            <div><label className="admin-label" htmlFor="p-model">Manufacturer model number</label><input id="p-model" className="admin-field" maxLength={120} value={form.modelNumber} onChange={(event) => set("modelNumber", event.target.value)} /></div>
            <div><label className="admin-label" htmlFor="p-pack">Pack size</label><input id="p-pack" className="admin-field" maxLength={120} placeholder="e.g. Box of 12" value={form.packSize} onChange={(event) => set("packSize", event.target.value)} /></div>
            <div><label className="admin-label" htmlFor="p-unit">Unit of measurement</label><input id="p-unit" className="admin-field" maxLength={60} placeholder="e.g. Each, Ream, Box" value={form.unitOfMeasure} onChange={(event) => set("unitOfMeasure", event.target.value)} /></div>
            <div className="sm:col-span-2"><label className="admin-label" htmlFor="p-description">Description</label><textarea id="p-description" className="admin-field min-h-36 resize-y py-2.5" maxLength={5000} value={form.description} onChange={(event) => set("description", event.target.value)} /></div>
          </section>
          <section className="admin-panel grid gap-5">
            <div><h2 className="font-display text-lg font-semibold text-primary">Search engine listing</h2><p className="mt-1 text-xs leading-5 text-muted-foreground">Optional. Left empty, the product name and description are used.</p></div>
            <div><label className="admin-label" htmlFor="p-seo-title">Search title</label><input id="p-seo-title" className="admin-field" maxLength={120} value={form.seoTitle} onChange={(event) => set("seoTitle", event.target.value)} /></div>
            <div><label className="admin-label" htmlFor="p-seo-description">Search description</label><textarea id="p-seo-description" className="admin-field !h-24 py-2" maxLength={300} value={form.seoDescription} onChange={(event) => set("seoDescription", event.target.value)} /></div>
            <SearchPreview title={form.seoTitle || (form.name ? `${form.name} | Bentrac Trading` : "")} description={form.seoDescription || form.description} path={`/products/${form.slug || "product"}`} />
          </section>
          <section className="admin-panel">
            <div className="flex items-center justify-between gap-4"><h2 className="font-display text-lg font-semibold text-primary">Specifications</h2><button type="button" className="admin-btn" onClick={() => setSpecs((current) => [...current, { label: "", value: "" }])}>Add row</button></div>
            {specs.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">No specifications yet. Add only details you can confirm.</p> : (
              <div className="mt-4 space-y-3">
                {specs.map((spec, index) => (
                  <div key={index} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto] gap-2">
                    <input aria-label={`Specification ${index + 1} label`} className="admin-field" placeholder="Label, e.g. Pack size" maxLength={120} value={spec.label} onChange={(event) => setSpecs((current) => current.map((item, i) => (i === index ? { ...item, label: event.target.value } : item)))} />
                    <input aria-label={`Specification ${index + 1} value`} className="admin-field" placeholder="Value" maxLength={500} value={spec.value} onChange={(event) => setSpecs((current) => current.map((item, i) => (i === index ? { ...item, value: event.target.value } : item)))} />
                    <button type="button" aria-label={`Remove specification ${index + 1}`} className="h-10 px-2 text-xs font-semibold text-muted-foreground hover:text-destructive" onClick={() => setSpecs((current) => current.filter((_, i) => i !== index))}>Remove</button>
                  </div>
                ))}
              </div>
            )}
          </section>
          <section className="admin-panel">
            <h2 className="font-display text-lg font-semibold text-primary">Images</h2>
            {!product ? <p className="mt-3 text-sm text-muted-foreground">Save the product first, then add its images.</p> : (
              <>
                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {product.images.map((image) => (
                    <div key={image.id} className="relative aspect-square bg-muted">
                      {image.url && <img src={image.url} alt={image.alt} className="h-full w-full object-contain" />}
                      <button type="button" aria-label="Remove image" disabled={removeMutation.isPending} onClick={() => removeMutation.mutate(image.id)} className="absolute right-1.5 top-1.5 bg-background/95 px-2 py-1 text-xs font-semibold text-destructive shadow-lift hover:bg-background">Remove</button>
                    </div>
                  ))}
                  <label className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-2 border border-dashed border-input text-center text-xs text-muted-foreground hover:border-primary hover:text-primary">
                    {uploadMutation.isPending ? "Uploading…" : "Add image"}
                    <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={uploadMutation.isPending} onChange={(event) => { const file = event.target.files?.[0]; if (file) uploadMutation.mutate(file); event.target.value = ""; }} />
                  </label>
                </div>
                <p className="mt-3 text-xs text-muted-foreground">JPG, PNG or WebP, up to 5 MB. Use only pictures the supplier has authorised Bentrac to publish, without watermarks.</p>
              </>
            )}
          </section>
        </div>
        <div className="space-y-6">
          <section className="admin-panel space-y-4">
            <h2 className="font-display text-lg font-semibold text-primary">Visibility</h2>
            {errors.isPublished && <p className="admin-error" role="alert">{errors.isPublished}</p>}
            {toggles.map((toggle) => (
              <label key={toggle.key} className="flex cursor-pointer items-start gap-3">
                <input type="checkbox" className="mt-1 h-4 w-4 accent-primary" checked={form[toggle.key]} onChange={(event) => set(toggle.key, event.target.checked)} />
                <span><span className="block text-sm font-semibold">{toggle.label}</span><span className="block text-xs leading-5 text-muted-foreground">{toggle.hint}</span></span>
              </label>
            ))}
          </section>
          <section className="admin-panel space-y-4">
            <h2 className="font-display text-lg font-semibold text-primary">Price</h2>
            <div><label className="admin-label" htmlFor="p-price">Selling price (R)</label><input id="p-price" className="admin-field" inputMode="decimal" placeholder="Leave empty if not set" value={form.price} onChange={(event) => set("price", event.target.value)} /></div>
            <label className="flex cursor-pointer items-start gap-3"><input type="checkbox" className="mt-1 h-4 w-4 accent-primary" checked={form.priceVisible} disabled={form.price.trim() === ""} onChange={(event) => set("priceVisible", event.target.checked)} /><span><span className="block text-sm font-semibold">Show price on the website</span><span className="block text-xs leading-5 text-muted-foreground">When off, the price stays private and is only used for quotations.</span></span></label>
          </section>
          {seesSourcing && (
            <section className="admin-panel space-y-4">
              <div><h2 className="font-display text-lg font-semibold text-primary">Supplier and cost</h2><p className="mt-1 text-xs leading-5 text-muted-foreground">Confidential. Never shown on the website.</p></div>
              <div><label className="admin-label" htmlFor="p-supplier">Supplier</label><select id="p-supplier" className="admin-field" value={form.supplierId} onChange={(event) => set("supplierId", event.target.value)}><option value="">Not recorded</option>{data.suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}{supplier.is_active ? "" : " (inactive)"}</option>)}</select></div>
              <div><label className="admin-label" htmlFor="p-supplier-code">Supplier product code</label><input id="p-supplier-code" className="admin-field" maxLength={120} value={form.supplierCode} aria-invalid={Boolean(errors.supplierCode)} onChange={(event) => set("supplierCode", event.target.value)} />{errors.supplierCode && <p className="admin-error" role="alert">{errors.supplierCode}</p>}</div>
              <div><label className="admin-label" htmlFor="p-supplier-url">Supplier product link</label><input id="p-supplier-url" className="admin-field" maxLength={500} placeholder="https://" value={form.supplierUrl} aria-invalid={Boolean(errors.supplierUrl)} onChange={(event) => set("supplierUrl", event.target.value)} />{errors.supplierUrl && <p className="admin-error" role="alert">{errors.supplierUrl}</p>}</div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="admin-label" htmlFor="p-cost">Purchase cost (R)</label><input id="p-cost" className="admin-field" inputMode="decimal" value={form.costPrice} onChange={(event) => set("costPrice", event.target.value)} /></div>
                <div><label className="admin-label" htmlFor="p-markup">Markup (%)</label><input id="p-markup" className="admin-field" inputMode="decimal" value={form.markupPercent} onChange={(event) => set("markupPercent", event.target.value)} /></div>
              </div>
              {suggested !== null && <p className="text-sm text-muted-foreground">Cost plus markup: <span className="font-semibold text-foreground">{formatMoney(suggested)}</span> <button type="button" className="font-semibold text-primary hover:underline" onClick={() => set("price", String(suggested))}>Use as selling price</button></p>}
              {margin !== null && <p className="text-sm text-muted-foreground">Margin on the selling price: <span className="font-semibold text-foreground">{margin}%</span></p>}
              <div><label className="admin-label" htmlFor="p-availability">Supplier availability</label><select id="p-availability" className="admin-field" value={form.availability} onChange={(event) => set("availability", event.target.value as Availability)}>{(Object.keys(availabilityLabels) as Availability[]).map((key) => <option key={key} value={key}>{availabilityLabels[key]}</option>)}</select></div>
              <div><label className="admin-label" htmlFor="p-verified-on">Last verified on</label><input id="p-verified-on" type="date" className="admin-field" value={form.lastVerifiedOn} onChange={(event) => set("lastVerifiedOn", event.target.value)} /></div>
              <div><label className="admin-label" htmlFor="p-notes">Internal sourcing notes</label><textarea id="p-notes" className="admin-field min-h-20 resize-y py-2.5" maxLength={2000} value={form.notes} onChange={(event) => set("notes", event.target.value)} /></div>
            </section>
          )}
        </div>
      </div>
    </form>
  );
}
