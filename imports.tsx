import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import Papa from "papaparse";
import { toast } from "sonner";
import { checkImport, importProducts, listImports } from "@/lib/admin.functions";
import { guessMapping, importFields, prepareImportRows, type ImportFieldKey, type ImportMapping } from "@/lib/csv-import";
import { queryKeys } from "@/lib/query-keys";
import { AdminError, AdminNotFound, Flag, PageHeader, downloadCsv, formatDate } from "@/components/admin/ui";

const importsOptions = () => ({ queryKey: queryKeys.adminImports, queryFn: () => listImports() });

export const Route = createFileRoute("/_authenticated/admin/imports")({
  staticData: { sitemap: false },
  loader: ({ context }) => context.queryClient.ensureQueryData(importsOptions()),
  component: ImportsPage,
  errorComponent: AdminError,
  notFoundComponent: AdminNotFound,
});

type Parsed = { filename: string; headers: string[]; records: Record<string, string>[] };

function ImportsPage() {
  const queryClient = useQueryClient();
  const { data: history } = useSuspenseQuery(importsOptions());
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [mapping, setMapping] = useState<ImportMapping>({});
  const [mode, setMode] = useState<"skip" | "update">("skip");
  const [fileError, setFileError] = useState("");
  const runImport = useServerFn(importProducts);
  const runCheck = useServerFn(checkImport);
  const [overwrite, setOverwrite] = useState(false);
  const checkMutation = useMutation({
    mutationFn: (rows: { line: number; name: string; code: string; category: string; supplier: string; supplierCode: string; model: string }[]) => runCheck({ data: { rows } }),
    onError: () => toast.error("The file could not be compared with the catalogue. Please try again."),
  });
  const tally = (status: string) => (checkMutation.data ?? []).filter((row) => row.status === status).length;

  const prepared = useMemo(() => (parsed ? prepareImportRows(parsed.records, mapping) : null), [parsed, mapping]);

  const importMutation = useMutation({
    mutationFn: () => {
      if (!parsed || !prepared) throw new Error("Choose a CSV file first.");
      return runImport({ data: { filename: parsed.filename, totalRows: parsed.records.length, mode, rows: prepared.rows, issues: prepared.issues } });
    },
    onSuccess: async (result) => {
      toast.success(`Import finished: ${result.created} added, ${result.updated} updated.`);
      setParsed(null);
      setOverwrite(false);
      checkMutation.reset();
      await queryClient.invalidateQueries();
    },
    onError: (error) => toast.error(error.message.includes("2,000") ? "Import at most 2,000 products per file." : "The import could not be completed. Please check the file and try again."),
  });

  function handleFile(file: File) {
    setFileError("");
    setParsed(null);
    setOverwrite(false);
    checkMutation.reset();
    if (file.size > 5 * 1024 * 1024) { setFileError("The file is larger than 5 MB. Split it into smaller files."); return; }
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: "greedy",
      complete: (result) => {
        const headers = (result.meta.fields ?? []).filter((header) => header.trim() !== "");
        if (headers.length === 0 || result.data.length === 0) { setFileError("No rows were found. The first line must contain column headings."); return; }
        if (result.data.length > 2000) { setFileError(`This file has ${result.data.length} rows. Import at most 2,000 products per file.`); return; }
        setParsed({ filename: file.name, headers, records: result.data });
        setMapping(guessMapping(headers));
      },
      error: () => setFileError("The file could not be read. Save it as a CSV file and try again."),
    });
  }

  return (
    <>
      <PageHeader eyebrow="Catalogue" title="CSV imports" body="Add or update many products at once from a spreadsheet saved as CSV. New products always start unpublished until they have an authorised picture and verified details. Packaging materials are never imported." actions={<button type="button" className="admin-btn" onClick={() => downloadCsv("bentrac-product-import-template.csv", [], ["Name", "Code", "Category", "Subcategory", "Brand", "Description", "Pack size", "Unit", "Model", "Supplier", "Supplier code", "Supplier URL", "Cost", "Markup %", "Price", "Published", "Featured"])}>Download template</button>} />

      <section className="admin-panel mt-6">
        <h2 className="font-display text-lg font-semibold text-primary">1. Choose your file</h2>
        <label className="mt-4 flex cursor-pointer items-center gap-4 border border-dashed border-input p-5 hover:border-primary">
                    <span className="min-w-0"><span className="block text-sm font-semibold">{parsed ? parsed.filename : "Select a CSV file"}</span><span className="block text-xs text-muted-foreground">{parsed ? `${parsed.records.length} rows found` : "Up to 2,000 rows and 5 MB. The first line must be column headings."}</span></span>
          <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(event) => { const file = event.target.files?.[0]; if (file) handleFile(file); event.target.value = ""; }} />
        </label>
        {fileError && <p role="alert" className="mt-3 border-l-2 border-destructive bg-destructive/5 px-3 py-2 text-sm text-destructive">{fileError}</p>}
      </section>

      {parsed && prepared && (
        <>
          <section className="admin-panel mt-6">
            <h2 className="font-display text-lg font-semibold text-primary">2. Match your columns</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {importFields.map((field) => (
                <div key={field.key}>
                  <label className="admin-label" htmlFor={`map-${field.key}`}>{field.label}{field.required && " *"}</label>
                  <select id={`map-${field.key}`} className="admin-field" value={mapping[field.key] ?? ""} onChange={(event) => setMapping((current) => { const next = { ...current }; if (event.target.value) next[field.key as ImportFieldKey] = event.target.value; else delete next[field.key as ImportFieldKey]; return next; })}>
                    <option value="">Not in my file</option>
                    {parsed.headers.map((header) => <option key={header} value={header}>{header}</option>)}
                  </select>
                </div>
              ))}
            </div>
          </section>

          <section className="admin-panel mt-6">
            <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-display text-lg font-semibold text-primary">3. Check the preview</h2><div className="flex gap-2"><Flag tone="success">{prepared.rows.length} ready</Flag>{prepared.issues.length > 0 && <Flag tone="red">{prepared.issues.length} with problems</Flag>}</div></div>
            {!mapping.name ? <p className="mt-4 text-sm text-destructive">Choose which column holds the product name to continue.</p> : (
              <>
                <div className="mt-4 overflow-x-auto border border-border">
                  <table className="w-full min-w-[640px] border-collapse">
                    <thead className="border-b border-border bg-muted"><tr><th className="admin-th">Line</th><th className="admin-th">Name</th><th className="admin-th">Code</th><th className="admin-th">Category</th><th className="admin-th">Brand</th><th className="admin-th">Price</th><th className="admin-th">Published</th></tr></thead>
                    <tbody className="divide-y divide-border">{prepared.rows.slice(0, 8).map((row) => <tr key={row.line}><td className="admin-td text-muted-foreground">{row.line}</td><td className="admin-td font-medium">{row.name}</td><td className="admin-td">{row.code || "—"}</td><td className="admin-td">{row.category || "—"}</td><td className="admin-td">{row.brand || "—"}</td><td className="admin-td">{row.price ?? "—"}</td><td className="admin-td">{row.published ? "Yes" : "No"}</td></tr>)}</tbody>
                  </table>
                </div>
                {prepared.rows.length > 8 && <p className="mt-2 text-xs text-muted-foreground">Showing the first 8 of {prepared.rows.length} rows.</p>}
              </>
            )}
            {prepared.issues.length > 0 && (
              <div className="mt-5"><h3 className="text-sm font-semibold">Rows that will not be imported</h3><ul className="mt-2 max-h-48 space-y-1 overflow-y-auto border border-border p-3 text-sm">{prepared.issues.slice(0, 200).map((issue, index) => <li key={`${issue.line}-${index}`}><span className="font-semibold">Line {issue.line}:</span> <span className="text-muted-foreground">{issue.message}</span></li>)}</ul><button type="button" className="mt-2 text-xs font-semibold text-primary hover:underline" onClick={() => downloadCsv("import-problems.csv", prepared.issues.map((issue) => ({ Line: issue.line, Problem: issue.message })))}>Download problem list</button></div>
            )}
          </section>

          <section className="admin-panel mt-6">
            <h2 className="font-display text-lg font-semibold text-primary">4. Import</h2>
            <div className="mt-4 border border-border p-4">
              <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm font-semibold">Compare with the catalogue first</p><button type="button" className="admin-btn" disabled={!mapping.name || prepared.rows.length === 0 || checkMutation.isPending} onClick={() => checkMutation.mutate(prepared.rows.map(({ line, name, code, category, supplier, supplierCode, model }) => ({ line, name, code, category, supplier, supplierCode, model })))}>{checkMutation.isPending ? "Checking…" : "Check file"}</button></div>
              {checkMutation.data && (
                <ul className="mt-3 space-y-1 text-sm text-muted-foreground" aria-label="Check result">
                  <li><span className="font-semibold text-foreground">{tally("new")}</span> new products</li>
                  <li><span className="font-semibold text-foreground">{tally("existing")}</span> already in the catalogue</li>
                  {tally("duplicate_model") > 0 && <li><span className="font-semibold text-destructive">{tally("duplicate_model")}</span> share a model number with an existing product and will not be imported</li>}
                  {tally("duplicate_supplier_code") > 0 && <li><span className="font-semibold text-destructive">{tally("duplicate_supplier_code")}</span> use a supplier code already linked to another product and will not be imported</li>}
                  {tally("recycled") > 0 && <li><span className="font-semibold text-destructive">{tally("recycled")}</span> are in the recycle bin and will not be imported</li>}
                  {tally("bad_category") > 0 && <li><span className="font-semibold text-destructive">{tally("bad_category")}</span> have a category that does not exist</li>}
                  {tally("unknown_supplier") > 0 && <li><span className="font-semibold text-destructive">{tally("unknown_supplier")}</span> name a supplier that is not in the supplier list</li>}
                  {tally("supplier_not_permitted") > 0 && <li><span className="font-semibold text-destructive">{tally("supplier_not_permitted")}</span> come from a supplier without confirmed permission</li>}
                </ul>
              )}
            </div>
            <fieldset className="mt-4 space-y-3"><legend className="admin-label">If a product is already in the catalogue (same code, or same name when there is no code)</legend>
              <label className="flex cursor-pointer items-start gap-3 text-sm"><input type="radio" name="mode" className="mt-1 accent-primary" checked={mode === "skip"} onChange={() => setMode("skip")} /><span><span className="font-semibold">Skip it</span><span className="block text-xs text-muted-foreground">Existing products stay exactly as they are.</span></span></label>
              <label className="flex cursor-pointer items-start gap-3 text-sm"><input type="radio" name="mode" className="mt-1 accent-primary" checked={mode === "update"} onChange={() => setMode("update")} /><span><span className="font-semibold">Update it</span><span className="block text-xs text-muted-foreground">Replaces its details and price with the values in your file. It never takes a product off the website.</span></span></label>
            </fieldset>
            {mode === "update" && <label className="mt-4 flex cursor-pointer items-start gap-3 border-l-2 border-destructive bg-destructive/5 px-4 py-3 text-sm"><input type="checkbox" className="mt-1 h-4 w-4 accent-primary" checked={overwrite} onChange={(event) => setOverwrite(event.target.checked)} /><span>I understand that existing products matched by this file will be overwritten{checkMutation.data ? ` (${tally("existing")} found)` : ""}.</span></label>}
            <button type="button" className="admin-btn-primary mt-5" disabled={!mapping.name || prepared.rows.length === 0 || importMutation.isPending || (mode === "update" && !overwrite)} onClick={() => importMutation.mutate()}>{importMutation.isPending ? "Importing…" : `Import ${prepared.rows.length} products`}</button>
          </section>
        </>
      )}

      <section className="admin-panel mt-6">
        <h2 className="font-display text-lg font-semibold text-primary">Import history</h2>
        {history.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">No imports have been run yet.</p> : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse">
              <thead className="border-b border-border"><tr><th className="admin-th pl-0">File</th><th className="admin-th">When</th><th className="admin-th">Imported</th><th className="admin-th pr-0">Problems</th></tr></thead>
              <tbody className="divide-y divide-border">{history.map((entry) => <tr key={entry.id}><td className="admin-td pl-0 font-medium">{entry.filename}</td><td className="admin-td whitespace-nowrap text-xs text-muted-foreground">{formatDate(entry.created_at)}</td><td className="admin-td">{entry.rows_imported} of {entry.rows_total}</td><td className="admin-td pr-0">{entry.error_report.length === 0 ? <span className="text-muted-foreground">None</span> : <button type="button" className="text-sm font-semibold text-primary hover:underline" onClick={() => downloadCsv(`import-problems-${entry.created_at.slice(0, 10)}.csv`, entry.error_report.map((issue) => ({ Line: issue.line, Problem: issue.message })))}>{entry.error_report.length} · download</button>}</td></tr>)}</tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
