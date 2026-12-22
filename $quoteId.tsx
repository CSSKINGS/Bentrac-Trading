import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { ArrowLeft, FileDown, Paperclip } from "lucide-react";
import { toast } from "sonner";
import { getQuote, updateQuote } from "@/lib/admin.functions";
import { queryKeys } from "@/lib/query-keys";
import { downloadQuotePdf, quoteTotal } from "@/lib/quote-pdf";
import { quoteStatuses, type QuoteStatus } from "@/lib/types";
import { AdminError, AdminNotFound, PageHeader, StatusBadge, formatDate, formatMoney } from "@/components/admin/ui";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const quoteOptions = (id: string) => ({ queryKey: queryKeys.adminQuote(id), queryFn: () => getQuote({ data: { id } }) });

export const Route = createFileRoute("/_authenticated/admin/quotes/$quoteId")({
  staticData: { sitemap: false },
  loader: ({ context, params }) => {
    if (!uuidPattern.test(params.quoteId)) throw new Error("Invalid quotation request");
    return context.queryClient.ensureQueryData(quoteOptions(params.quoteId));
  },
  component: QuotePage,
  errorComponent: AdminError,
  notFoundComponent: AdminNotFound,
});

function QuotePage() {
  const { quoteId } = Route.useParams();
  const { data } = useSuspenseQuery(quoteOptions(quoteId));
  return <QuoteDetail key={data.id} quote={data} />;
}

function parsePrice(value: string) {
  if (value.trim() === "") return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : Number.NaN;
}

function QuoteDetail({ quote }: { quote: Awaited<ReturnType<typeof getQuote>> }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<QuoteStatus>(quote.status);
  const [note, setNote] = useState("");
  const [adminNotes, setAdminNotes] = useState(quote.adminNotes);
  const [prices, setPrices] = useState<Record<string, string>>(() => Object.fromEntries(quote.items.map((item) => [item.id, item.unitPrice === null ? "" : String(item.unitPrice)])));
  const save = useServerFn(updateQuote);

  const parsed = quote.items.map((item) => ({ ...item, entered: parsePrice(prices[item.id] ?? "") }));
  const invalid = parsed.some((item) => Number.isNaN(item.entered));
  const allPriced = parsed.length > 0 && parsed.every((item) => typeof item.entered === "number" && !Number.isNaN(item.entered));
  const total = quoteTotal(parsed.filter((item) => typeof item.entered === "number" && !Number.isNaN(item.entered)).map((item) => ({ quantity: item.quantity, unitPrice: item.entered as number })));

  const saveMutation = useMutation({
    mutationFn: (_options: { pdf: boolean }) => {
      if (invalid) throw new Error("One of the prices is not a valid amount.");
      return save({ data: { id: quote.id, status, note, adminNotes, items: parsed.map((item) => ({ id: item.id, unitPrice: item.entered })) } });
    },
    onSuccess: async (_result, options) => {
      setNote("");
      await queryClient.invalidateQueries({ queryKey: ["admin"] });
      if (options.pdf) {
        await downloadQuotePdf({
          reference: quote.reference, createdAt: quote.createdAt, fullName: quote.fullName, organisation: quote.organisation,
          email: quote.email, phone: quote.phone, deliveryAddress: quote.deliveryAddress, province: quote.province,
          items: parsed.map((item) => ({ name: item.name, code: item.code, quantity: item.quantity, unitPrice: item.entered as number })),
        });
        toast.success("Saved. The PDF quotation has been downloaded.");
      } else toast.success("Quotation request saved");
    },
    onError: (error) => toast.error(error.message),
  });

  const details = [
    ["Full name", quote.fullName], ["Company / school", quote.organisation], ["Email", quote.email], ["Phone", quote.phone],
    ["Province", quote.province], ["Delivery address", quote.deliveryAddress],
  ] as const;

  return (
    <>
      <Link to="/admin/quotes" className="mb-4 inline-flex items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-primary"><ArrowLeft className="h-4 w-4" />All quotation requests</Link>
      <PageHeader eyebrow={`Received ${formatDate(quote.createdAt)}`} title={quote.reference} actions={<StatusBadge status={quote.status} />} />
      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1.35fr_0.65fr]">
        <div className="space-y-6">
          <section className="admin-panel">
            <h2 className="font-display text-lg font-semibold text-primary">Customer details</h2>
            <dl className="mt-4 grid gap-x-6 gap-y-4 sm:grid-cols-2">
              {details.map(([label, value]) => <div key={label} className={label === "Delivery address" ? "sm:col-span-2" : ""}><dt className="admin-label">{label}</dt><dd className="whitespace-pre-line text-sm">{value}</dd></div>)}
              <div className="sm:col-span-2"><dt className="admin-label">Additional requirements</dt><dd className="whitespace-pre-line text-sm">{quote.requirements || "None supplied"}</dd></div>
              <div className="sm:col-span-2"><dt className="admin-label">Requirement document</dt><dd className="text-sm">{quote.attachmentUrl ? <a href={quote.attachmentUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 font-semibold text-primary hover:underline"><Paperclip className="h-4 w-4" />Open attached document</a> : quote.hasAttachment ? "The attachment could not be opened. Reload this page to try again." : "None attached"}</dd></div>
            </dl>
            <div className="mt-5 flex flex-wrap gap-2 border-t border-border pt-4"><a className="admin-btn" href={`mailto:${quote.email}?subject=${encodeURIComponent(`Your quotation request ${quote.reference}`)}`}>Email customer</a><a className="admin-btn" href={`tel:${quote.phone.replace(/[^+0-9]/g, "")}`}>Call customer</a></div>
          </section>
          <section className="admin-panel">
            <h2 className="font-display text-lg font-semibold text-primary">Requested items & approved prices</h2>
            {quote.items.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">This is a general supply enquiry with no catalogue items selected.</p> : (
              <>
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full min-w-[520px] border-collapse">
                    <thead className="border-b border-border"><tr><th className="admin-th pl-0">Item</th><th className="admin-th text-right">Qty</th><th className="admin-th">Unit price (R)</th><th className="admin-th pr-0 text-right">Amount</th></tr></thead>
                    <tbody className="divide-y divide-border">
                      {parsed.map((item) => (
                        <tr key={item.id}>
                          <td className="admin-td pl-0"><span className="block font-medium">{item.name}</span>{item.code && <span className="block text-xs text-muted-foreground">{item.code}</span>}</td>
                          <td className="admin-td text-right">{item.quantity}</td>
                          <td className="admin-td">
                            <input aria-label={`Unit price for ${item.name}`} className="admin-field w-32" inputMode="decimal" placeholder="Not priced" value={prices[item.id] ?? ""} onChange={(event) => setPrices((current) => ({ ...current, [item.id]: event.target.value }))} />
                            {item.cataloguePrice !== null && (prices[item.id] ?? "") === "" && <button type="button" className="mt-1 block text-xs font-semibold text-primary hover:underline" onClick={() => setPrices((current) => ({ ...current, [item.id]: String(item.cataloguePrice) }))}>Use catalogue price {formatMoney(item.cataloguePrice)}</button>}
                          </td>
                          <td className="admin-td pr-0 text-right text-muted-foreground">{typeof item.entered === "number" && !Number.isNaN(item.entered) ? formatMoney(item.entered * item.quantity) : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-4">
                  <p className="text-sm">{allPriced ? <>Total <span className="font-display text-lg font-semibold text-primary">{formatMoney(total)}</span></> : <span className="text-muted-foreground">Enter an approved price for every item to create the PDF quotation.</span>}</p>
                  <button type="button" className="admin-btn" disabled={!allPriced || saveMutation.isPending} onClick={() => saveMutation.mutate({ pdf: true })}><FileDown className="h-4 w-4" />Save & download PDF</button>
                </div>
              </>
            )}
          </section>
        </div>
        <div className="space-y-6">
          <section className="admin-panel space-y-4">
            <h2 className="font-display text-lg font-semibold text-primary">Status & notes</h2>
            <div><label className="admin-label" htmlFor="q-status">Status</label><select id="q-status" className="admin-field" value={status} onChange={(event) => setStatus(event.target.value as QuoteStatus)}>{quoteStatuses.map((option) => <option key={option} value={option}>{option}</option>)}</select></div>
            <div><label className="admin-label" htmlFor="q-note">Note for the history</label><input id="q-note" className="admin-field" maxLength={1000} placeholder="Optional, e.g. Called customer" value={note} onChange={(event) => setNote(event.target.value)} /></div>
            <div><label className="admin-label" htmlFor="q-notes">Internal notes</label><textarea id="q-notes" className="admin-field min-h-32 resize-y py-2.5" maxLength={5000} value={adminNotes} onChange={(event) => setAdminNotes(event.target.value)} /><p className="mt-1.5 text-xs text-muted-foreground">Only administrators can see these.</p></div>
            <button type="button" className="admin-btn-primary w-full" disabled={saveMutation.isPending} onClick={() => saveMutation.mutate({ pdf: false })}>{saveMutation.isPending ? "Saving…" : "Save changes"}</button>
          </section>
          <section className="admin-panel">
            <h2 className="font-display text-lg font-semibold text-primary">History</h2>
            {quote.history.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">No status changes recorded yet.</p> : (
              <ol className="mt-4 space-y-4 border-l border-border pl-4">
                {quote.history.map((entry) => (
                  <li key={entry.id} className="relative"><span className="absolute -left-[1.3rem] top-1.5 h-2 w-2 bg-primary" /><p className="text-sm font-semibold">{entry.from_status && entry.from_status !== entry.to_status ? `${entry.from_status} → ${entry.to_status}` : entry.to_status}</p>{entry.note && <p className="mt-0.5 text-sm text-muted-foreground">{entry.note}</p>}<p className="mt-0.5 text-xs text-muted-foreground">{formatDate(entry.created_at)}</p></li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
