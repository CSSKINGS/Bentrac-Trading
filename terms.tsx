import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { getContentPage } from "@/lib/catalogue.functions";
import { pageHead } from "@/lib/site";

const options = () => ({ queryKey: ["content", "terms"], queryFn: () => getContentPage({ data: { key: "terms" } }) });
export const Route = createFileRoute("/legal/terms")({
  staticData: { sitemap: true },
  loader: ({ context }) => context.queryClient.ensureQueryData(options()),
  head: ({ matches }) => pageHead({ title: "Website & Quotation Terms | Bentrac Trading Enterprise", description: "The terms that apply to Bentrac's website catalogue and personalised quotation requests.", path: "/legal/terms", matches }),
  component: LegalPage,
});
function LegalPage() { const { data } = useSuspenseQuery(options()); return <section className="bg-hero py-16 sm:py-24"><div className="site-container"><article className="mx-auto max-w-3xl bg-background p-7 shadow-editorial sm:p-12"><p className="eyebrow">Website use</p><h1 className="mt-4 font-display text-4xl font-semibold tracking-[-0.04em] text-primary">{data.title}</h1><p className="mt-8 whitespace-pre-line text-base leading-8 text-muted-foreground">{data.body}</p><p className="mt-8 border-l-2 border-destructive pl-4 text-xs leading-5 text-muted-foreground">Specific commercial terms apply only when included in an approved written quotation.</p></article></div></section>; }
