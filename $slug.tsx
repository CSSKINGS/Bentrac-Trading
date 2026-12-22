import { createFileRoute, Link, notFound, stripSearchParams } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { z } from "zod";
import { getCategoryPage } from "@/lib/catalogue.functions";
import { queryKeys } from "@/lib/query-keys";
import { settingsOptions } from "@/lib/site-queries";
import { breadcrumbJsonLd, itemListJsonLd, pageHead, parseBusiness } from "@/lib/site";
import { Breadcrumbs } from "@/components/site/breadcrumbs";
import { PageHero } from "@/components/site/page-hero";
import { ProductCard } from "@/components/site/product-card";
import { Pager, PageSkeleton } from "@/components/site/pager";
import { Picture } from "@/components/site/picture";

const options = (slug: string, page: number) => ({
  queryKey: queryKeys.category(slug, page),
  queryFn: async () => { const result = await getCategoryPage({ data: { slug, page } }); if (!result) throw notFound(); return result; },
  staleTime: 60_000,
});

export const Route = createFileRoute("/categories/$slug")({
  staticData: { sitemap: true },
  validateSearch: z.object({ page: z.number().default(1).catch(1) }),
  search: { middlewares: [stripSearchParams({ page: 1 })] },
  loaderDeps: ({ search }) => ({ page: search.page }),
  loader: ({ context, params, deps }) => context.queryClient.ensureQueryData(options(params.slug, Math.max(1, Math.floor(deps.page)))),
  head: ({ loaderData, params, match, matches }) => {
    const path = `/categories/${params.slug}`;
    if (!loaderData) return pageHead({ title: "Product category | Bentrac Trading", description: "Browse Bentrac's product categories.", path, noindex: true });
    const { category, products } = loaderData;
    return pageHead({
      title: category.seo_title || `${category.name} Suppliers in Bushbuckridge, Mpumalanga | Bentrac Trading`,
      description: category.seo_description || `${category.description} Request a personalised quotation from Bentrac Trading Enterprise in Bushbuckridge, delivering across South Africa.`,
      path,
      // Later pages of the same category are followed for their products but not listed separately.
      noindex: match.search.page > 1,
      image: category.image_path,
      matches,
      jsonLd: [
        breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: "Categories", path: "/categories" }, { name: category.name, path }]),
        itemListJsonLd(category.name, products),
      ],
    });
  },
  pendingComponent: PageSkeleton,
  notFoundComponent: CategoryNotFound,
  component: CategoryPage,
});

function CategoryNotFound() {
  return <section className="bg-hero py-20"><div className="site-container max-w-xl text-center"><p className="eyebrow">Category not found</p><h1 className="mt-4 font-display text-fluid-h2 font-semibold text-primary">This category is no longer listed.</h1><Link to="/categories" className="btn-outline mt-8">See all categories</Link></div></section>;
}

function CategoryPage() {
  const { slug } = Route.useParams();
  const search = Route.useSearch();
  const page = Math.max(1, Math.floor(search.page));
  const { data } = useSuspenseQuery(options(slug, page));
  const { data: settings } = useSuspenseQuery(settingsOptions());
  const business = parseBusiness(settings.content["business"]);
  const { category, products, total, pageSize } = data;
  const others = settings.categories.filter((item) => item.slug !== slug);
  const regions = business.serviceRegions.filter((region) => region === "Mpumalanga" || region === "Limpopo");
  return (
    <>
      <PageHero eyebrow="Product category" title={category.name} body={category.description} before={<Breadcrumbs crumbs={[{ name: "Home", path: "/", to: "/" }, { name: "Categories", path: "/categories", to: "/categories" }, { name: category.name, path: `/categories/${slug}`, categorySlug: slug }]} />}>
        <div className="flex flex-col gap-3 sm:flex-row"><Link to="/quote" className="btn-cta">Request a Quote</Link><Link to="/areas" className="btn-outline">Delivery areas</Link></div>
      </PageHero>
      <section className="py-10 sm:py-16">
        <div className="site-container">
          <div className="mb-8 grid items-center gap-6 border border-border bg-mist p-5 sm:p-7 md:grid-cols-[1fr_minmax(0,280px)]">
            <div><h2 className="font-display text-xl font-semibold text-navy">{category.name} for schools, businesses and organisations</h2><p className="mt-3 text-sm leading-7 text-muted-foreground">Bentrac Trading Enterprise supplies {category.name.toLowerCase()} on quotation from {business.locality}, {business.region}{regions.length > 1 ? `, with delivery across ${regions.join(" and ")}` : ""}. Add the items you need to your quotation list and we confirm brands, quantities, pricing and delivery in writing. Delivery is free across Mpumalanga and charged elsewhere in South Africa.</p></div>
            {category.image_path && <div data-reveal="curtain" className="hidden overflow-hidden md:block"><Picture src={category.image_path} alt={`${category.name} supplied by Bentrac Trading Enterprise`} width={1280} height={960} sizes="280px" className="aspect-[4/3] w-full object-cover" /></div>}
          </div>
          <p className="mb-6 text-sm text-muted-foreground" role="status"><span className="font-semibold text-foreground">{total}</span> {total === 1 ? "product" : "products"} in {category.name}</p>
          {products.length ? <div className="product-grid">{products.map((product, index) => <div key={product.id} data-reveal="up" style={{ "--i": index % 4 } as React.CSSProperties}><ProductCard product={product} priority={index < 4} /></div>)}</div> : <div className="border border-dashed border-input px-5 py-16 text-center"><h2 className="font-display text-2xl font-semibold text-primary">Products are being added</h2><p className="mt-3 text-sm text-muted-foreground">Tell us what you need and we will include it in your quotation.</p><Link to="/contact" className="btn-outline mt-6">Send an enquiry</Link></div>}
          <Pager page={page} pages={Math.max(1, Math.ceil(total / pageSize))} label={`${category.name} pages`} link={(target, className, label, ariaLabel, current) => <Link key={ariaLabel} to="/categories/$slug" params={{ slug }} search={{ page: target }} className={className} aria-label={ariaLabel} aria-current={current ? "page" : undefined}>{label}</Link>} />
        </div>
      </section>
      <section className="border-t border-border bg-mist py-12 sm:py-16"><div className="site-container"><h2 className="font-display text-xl font-semibold text-navy">Other categories</h2><ul className="mt-5 flex flex-wrap gap-2">{others.map((item) => <li key={item.id}><Link to="/categories/$slug" params={{ slug: item.slug }} className="inline-flex h-11 items-center border border-border bg-background px-4 text-sm font-medium text-navy transition hover:border-primary hover:text-primary">{item.name}</Link></li>)}</ul></div></section>
    </>
  );
}
