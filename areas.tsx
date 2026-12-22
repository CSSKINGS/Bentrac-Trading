import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { settingsOptions } from "@/lib/site-queries";
import { breadcrumbJsonLd, businessJsonLd, pageHead, parseBusiness } from "@/lib/site";
import { Breadcrumbs } from "@/components/site/breadcrumbs";
import { PageHero } from "@/components/site/page-hero";
import { SectionHeading } from "@/components/site/section-heading";

export const Route = createFileRoute("/areas")({
  staticData: { sitemap: true },
  head: ({ matches }) => {
    const root = matches[0]?.loaderData as { content?: Record<string, unknown> } | undefined;
    return pageHead({
      title: "Delivery Areas | Stationery & Office Supplies Across South Africa | Bentrac",
      description: "Bentrac Trading Enterprise delivers stationery, school, office and cleaning supplies from Bushbuckridge across South Africa. Delivery is free in Mpumalanga and charged elsewhere.",
      path: "/areas",
      matches,
      jsonLd: [businessJsonLd(parseBusiness(root?.content?.["business"])), breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: "Delivery areas", path: "/areas" }])],
    });
  },
  component: AreasPage,
});

function AreasPage() {
  const { data: settings } = useSuspenseQuery(settingsOptions());
  const business = parseBusiness(settings.content["business"]);
  const step = (index: number) => ({ "--i": index % 6 }) as React.CSSProperties;
  return (
    <>
      <PageHero eyebrow="Delivery areas" title={`Supplies delivered from ${business.locality} to your door.`} body={`${business.name} is based in ${business.locality}, ${business.region}. We deliver stationery, school, office and cleaning supplies to schools, businesses and organisations in the areas below.`} before={<Breadcrumbs crumbs={[{ name: "Home", path: "/", to: "/" }, { name: "Delivery areas", path: "/areas", to: "/areas" }]} />}>
        <div className="flex flex-col gap-3 sm:flex-row"><Link to="/quote" className="btn-cta">Request a Quote</Link><Link to="/contact" className="btn-outline">Contact us</Link></div>
      </PageHero>

      <section className="py-14 sm:py-24">
        <div className="site-container grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-20">
          <div data-reveal="left">
            <p className="eyebrow">Where we are</p>
            <h2 className="mt-4 font-display text-fluid-h2 font-semibold tracking-[-0.035em] text-primary">One base in {business.locality}.</h2>
            <p className="mt-5 text-base leading-8 text-muted-foreground">Our only premises are in {business.locality}, {business.region}. The towns listed here are places we deliver to; we do not have branches in them.</p>
            <div className="mt-7 border-l-2 border-destructive bg-mist p-5"><p className="text-sm font-semibold text-navy">Free delivery across Mpumalanga</p><p className="mt-2 text-sm leading-6 text-muted-foreground">Delivery anywhere in Mpumalanga is free. We also deliver elsewhere in South Africa for a charge, which is confirmed in your written quotation before you commit.</p></div>
          </div>
          <div>
            {business.serviceAreas.length > 0 && <>
              <h2 data-reveal="up" className="font-display text-xl font-semibold text-navy">Towns we deliver to</h2>
              <ul className="mt-5 grid grid-cols-1 gap-px border border-border bg-border min-[430px]:grid-cols-2 md:grid-cols-3">
                {business.serviceAreas.map((area, index) => <li key={area} data-reveal="scale" style={step(index)} className="bg-background px-4 py-4"><span className="block text-[0.62rem] font-semibold uppercase tracking-[0.14em] text-destructive">{String(index + 1).padStart(2, "0")}</span><span className="mt-1 block font-display text-base font-semibold text-navy">{area}</span></li>)}
              </ul>
            </>}
            {business.serviceRegions.length > 0 && <>
              <h2 data-reveal="up" className="mt-10 font-display text-xl font-semibold text-navy">Wider regions</h2>
              <ul className="mt-5 flex flex-wrap gap-2">{business.serviceRegions.map((region, index) => <li key={region} data-reveal="up" style={step(index)} className="border border-border bg-mist px-4 py-3 text-sm font-medium text-navy">{region}</li>)}</ul>
              <p data-reveal="up" className="mt-5 text-sm leading-7 text-muted-foreground">Your town is not listed? We deliver across South Africa. Send us your requirement list and delivery address; we will confirm the arrangement and any delivery charge in your quotation.</p>
            </>}
          </div>
        </div>
      </section>

      <section className="border-y border-border bg-mist py-14 sm:py-24">
        <div className="site-container">
          <SectionHeading eyebrow="What we deliver" title="Everyday supplies for schools, offices and organisations." body="Choose a category to see the products, add what you need to your quotation list and tell us where it should be delivered." />
          <ul className="grid gap-px border border-border bg-border sm:grid-cols-2 lg:grid-cols-3">
            {settings.categories.map((category, index) => <li key={category.id} data-reveal="up" style={step(index)} className="bg-background"><Link to="/categories/$slug" params={{ slug: category.slug }} className="group block h-full p-6"><h3 className="font-display text-lg font-semibold text-navy transition-colors group-hover:text-primary">{category.name}</h3><p className="mt-2 line-clamp-3 text-sm leading-6 text-muted-foreground">{category.description}</p><span aria-hidden="true" className="mt-4 block h-0.5 w-8 origin-left bg-destructive transition-transform duration-500 group-hover:scale-x-[2.5]" /></Link></li>)}
          </ul>
        </div>
      </section>
    </>
  );
}
