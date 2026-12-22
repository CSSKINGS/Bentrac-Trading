import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { z } from "zod";
import { listEnquiries } from "@/lib/admin.functions";
import { queryKeys } from "@/lib/query-keys";
import { AdminError, AdminNotFound, EmptyState, PageHeader, Pager, formatDate } from "@/components/admin/ui";

const enquiriesOptions = (page: number) => ({ queryKey: queryKeys.adminEnquiries(page), queryFn: () => listEnquiries({ data: { page } }) });
const toPage = (page: number) => Math.max(1, Math.floor(page));

export const Route = createFileRoute("/_authenticated/admin/enquiries")({
  staticData: { sitemap: false },
  validateSearch: z.object({ page: z.number().default(1).catch(1) }),
  loaderDeps: ({ search }) => ({ page: toPage(search.page) }),
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(enquiriesOptions(deps.page)),
  component: EnquiriesPage,
  errorComponent: AdminError,
  notFoundComponent: AdminNotFound,
});

function EnquiriesPage() {
  const page = toPage(Route.useSearch().page);
  const navigate = Route.useNavigate();
  const { data } = useSuspenseQuery(enquiriesOptions(page));
  return (
    <>
      <PageHeader eyebrow="Requests" title="Website enquiries" body="Messages sent through the Contact page, newest first." />
      {data.enquiries.length === 0 ? <EmptyState title="No enquiries yet" body="Messages sent through the website's contact form will appear here." /> : (
        <ul className="mt-6 space-y-4">
          {data.enquiries.map((enquiry) => (
            <li key={enquiry.id} className="admin-panel">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0"><p className="font-semibold">{enquiry.name}{enquiry.organisation && <span className="font-normal text-muted-foreground"> · {enquiry.organisation}</span>}</p><p className="mt-1 text-sm"><a href={`mailto:${enquiry.email}`} className="font-medium text-primary hover:underline">{enquiry.email}</a>{enquiry.phone && <span className="text-muted-foreground"> · {enquiry.phone}</span>}</p></div>
                <p className="text-xs text-muted-foreground">{formatDate(enquiry.created_at)}</p>
              </div>
              <p className="mt-4 whitespace-pre-line border-t border-border pt-4 text-sm leading-6">{enquiry.message}</p>
            </li>
          ))}
        </ul>
      )}
      <Pager page={page} total={data.total} pageSize={data.pageSize} onPage={(next) => void navigate({ to: ".", search: { page: next } })} />
    </>
  );
}
