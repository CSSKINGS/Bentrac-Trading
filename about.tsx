import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { PageHero } from "@/components/site/page-hero";
import { SectionHeading } from "@/components/site/section-heading";
import { Picture } from "@/components/site/picture";
import { AboutGallery } from "@/components/site/about-gallery";
import { galleryOptions } from "@/lib/site-queries";
import { breadcrumbJsonLd, pageHead } from "@/lib/site";

export const Route = createFileRoute("/about")({
  staticData: { sitemap: true },
  loader: ({ context }) => context.queryClient.ensureQueryData(galleryOptions()),
  head: ({ matches }) => pageHead({
    title: "About Bentrac Trading Enterprise | Supplier in Bushbuckridge, Mpumalanga",
    description: "Bentrac Trading Enterprise is a Bushbuckridge-based supplier of stationery, office, school and cleaning supplies to schools, businesses and organisations.",
    path: "/about",
    matches,
    jsonLd: [breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: "About", path: "/about" }])],
  }),
  component: AboutPage,
});

function AboutPage() {
  const { data: gallery } = useSuspenseQuery(galleryOptions());
  return <><PageHero eyebrow="About Bentrac" title="A dependable link between your requirements and the right supplies." body="Bentrac Trading Enterprise helps organisations approach procurement with clarity: one requirement list, one conversation and a quotation shaped around the work you do." />
    <section className="py-20 sm:py-24"><div className="site-container grid items-center gap-12 lg:grid-cols-[1.05fr_0.95fr] lg:gap-20"><div className="relative"><div data-reveal="curtain" className="overflow-hidden shadow-editorial"><Picture src="/images/hero-supply-composition.webp" alt="Printing, stationery, paper and cleaning supplies" priority width={1280} height={960} sizes="(min-width: 1024px) 50vw, 100vw" className="aspect-[4/3] w-full object-cover" /></div><div className="absolute -bottom-6 right-5 bg-destructive px-6 py-5 text-destructive-foreground shadow-lift"><p className="text-xs uppercase tracking-[0.15em]">Our base</p><p className="mt-1 font-display text-lg font-semibold">Bushbuckridge, Mpumalanga</p></div></div><div data-reveal="right"><p className="eyebrow">Who we are</p><h2 className="mt-5 font-display text-3xl font-semibold leading-tight tracking-[-0.035em] text-primary sm:text-4xl">Supply is not just about items. It is about keeping your work moving.</h2><p className="mt-6 leading-8 text-muted-foreground">From classroom essentials to everyday office consumables and cleaning requirements, Bentrac offers a straightforward way to source across categories. We listen to the requirement first, then prepare a quotation around suitable options, quantities and delivery needs.</p><p className="mt-4 leading-8 text-muted-foreground">We are a reliable supplier of stationery, printers, office equipment, furniture, cleaning materials and equipment. We offer free delivery across Mpumalanga; charged delivery elsewhere in South Africa is confirmed in your quotation. Our approach is personal and procurement-aware. There are no assumed prices or unsupported stock claims online: the details that matter are confirmed in your written quotation.</p></div></div></section>
    <section className="bg-mist py-20 sm:py-24"><div className="site-container"><SectionHeading eyebrow="Who we serve" title="Built around organisational purchasing." /><div className="grid border-y border-border md:grid-cols-3">{[["Schools & education","Classroom supplies, stationery, printing and cleaning requirements for learning environments."],["Businesses & organisations","Practical supply support for offices, facilities and operational teams."],["Government procurement","A clear quotation process for documented requirements and delivery across South Africa."]].map(([title,body],index)=>{return <div key={String(title)} data-reveal="up" style={{"--i":index} as React.CSSProperties} className={`p-7 sm:p-9 ${index>0?"border-t border-border md:border-l md:border-t-0":""}`}><span className="font-display text-sm font-semibold text-destructive">{String(index+1).padStart(2,"0")}</span><h3 className="mt-4 font-display text-xl font-semibold text-primary">{String(title)}</h3><p className="mt-4 text-sm leading-7 text-muted-foreground">{String(body)}</p></div>})}</div></div></section>
    <section className="overflow-x-clip py-20 sm:py-24"><div className="site-container"><SectionHeading eyebrow="Giving back" title="Giving back to the community." body="Bentrac has been supplying schools, companies, NPOs, churches, creches and individuals for many years, and we are proud to support the communities we serve." /><AboutGallery photos={gallery} /></div></section>
    <section className="bg-mist py-20 sm:py-24"><div className="site-container grid gap-12 lg:grid-cols-2 lg:gap-20"><div><p className="eyebrow">How we work</p><h2 className="mt-5 font-display text-3xl font-semibold tracking-[-0.035em] text-primary sm:text-4xl">Clear at every step.</h2><p className="mt-5 leading-7 text-muted-foreground">A useful quotation starts with the right information. Our catalogue helps you communicate your needs, even when you do not yet know a particular brand or model.</p><Link to="/quote" className="btn-cta mt-8">Start your quotation</Link></div><div className="space-y-5">{["Requirement-first recommendations","Quantities matched to your organisation","Specifics confirmed before you commit","Delivery requirements considered"].map((item,index)=><div key={item} data-reveal="right" style={{"--i":index} as React.CSSProperties} className="flex items-center gap-4 border-b border-border pb-5"><span className="font-display text-sm font-semibold text-destructive">{String(index+1).padStart(2,"0")}</span><span className="font-display text-lg font-medium text-foreground">{item}</span></div>)}</div></div></section>
  </>;
}
