import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { settingsOptions } from "@/lib/site-queries";
import { breadcrumbJsonLd, businessJsonLd, contactPageJsonLd, dialNumber, directionsLink, pageHead, parseBusiness, whatsappLink } from "@/lib/site";
import { PageHero } from "@/components/site/page-hero";
import { ContactForm } from "@/components/site/contact-form";

export const Route = createFileRoute("/contact")({
  staticData: { sitemap: true },
  head: ({ matches }) => {
    const root = matches[0]?.loaderData as { content?: Record<string, unknown> } | undefined;
    return pageHead({
      title: "Contact Bentrac Trading Enterprise | Bushbuckridge, Mpumalanga",
      description: "Call, WhatsApp or email Bentrac Trading Enterprise in Bushbuckridge, Mpumalanga for stationery, office, school and cleaning supply quotations.",
      path: "/contact",
      matches,
      jsonLd: [contactPageJsonLd(), businessJsonLd(parseBusiness(root?.content?.["business"])), breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: "Contact", path: "/contact" }])],
    });
  },
  component: ContactPage,
});

function ContactPage() {
  const { data: settings } = useSuspenseQuery(settingsOptions());
  const business = parseBusiness(settings.content["business"]);
  const whatsapp = whatsappLink(business, "Hello Bentrac Trading Enterprise, I would like to enquire about your products and request a quotation.");
  const directions = directionsLink(business);
  const showStreet = business.receivesVisitors && business.streetAddress !== "";
  const hours = business.hours.split("\n").map((line) => line.trim()).filter(Boolean);
  const row = "py-6";
  const label = "text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-muted-foreground";
  const action = "mt-2 inline-block py-1 text-base font-semibold text-primary hover:underline";
  return (
    <>
      <PageHero eyebrow="Contact us" title="Let’s talk about what your organisation needs." body={`Send a supply enquiry, ask about a category or start a detailed quotation. Bentrac is based in ${business.locality}, ${business.region}.`} />
      <section className="py-12 sm:py-24">
        <div className="site-container grid gap-12 lg:grid-cols-[0.8fr_1.2fr] lg:gap-20">
          <div data-reveal="left">
            <p className="eyebrow">Direct channels</p>
            <h2 className="mt-4 font-display text-fluid-h2 font-semibold tracking-[-0.035em] text-primary">A real conversation starts here.</h2>
            <div className="mt-8 divide-y divide-border border-y border-border">
              <div className={row}>
                <h3 className={label}>{showStreet ? "Visit us" : "Our base"}</h3>
                <address className="mt-2 text-sm not-italic leading-6 text-foreground">{showStreet && <>{business.streetAddress}<br /></>}{business.locality}, {business.region}{business.postalCode ? `, ${business.postalCode}` : ""}<br />South Africa</address>
                {directions && <a href={directions} target="_blank" rel="noreferrer" className={action}>Get directions</a>}
                {business.receivesVisitors && !showStreet && <p className="mt-2 text-xs leading-5 text-muted-foreground">Planning to visit? Call or WhatsApp us first and we will share directions.</p>}
              </div>
              {hours.length > 0 && <div className={row}><h3 className={label}>Opening hours</h3><ul className="mt-2 text-sm leading-6 text-foreground">{hours.map((line) => <li key={line}>{line}</li>)}</ul></div>}
              {whatsapp && <div className={row}><h3 className={label}>WhatsApp</h3><a href={whatsapp} target="_blank" rel="noreferrer" className={action}>+{business.whatsapp.replace(/^(\d{2})(\d{2})(\d{3})(\d{4})$/, "$1 $2 $3 $4")}</a><p className="text-xs text-muted-foreground">Opens WhatsApp with an enquiry message.</p></div>}
              {business.phone && <div className={row}><h3 className={label}>Call us</h3><a href={`tel:${dialNumber(business.phone)}`} className={action}>{business.phone}</a></div>}
              <div className={row}><h3 className={label}>Email</h3><a href={`mailto:${business.email}`} className={`${action} break-all`}>{business.email}</a></div>
              <div className={row}><h3 className={label}>Delivery</h3><p className="mt-2 text-sm leading-6 text-muted-foreground">Free delivery across Mpumalanga. Delivery elsewhere in South Africa is charged, with the cost confirmed in your personalised quotation.</p><Link to="/areas" className={action}>See delivery areas</Link></div>
              {(business.googleBusinessUrl || business.googleReviewUrl) && <div className={row}><h3 className={label}>Find us on Google</h3><div className="mt-2 flex flex-wrap gap-x-6">{business.googleBusinessUrl && <a href={business.googleBusinessUrl} target="_blank" rel="noreferrer" className={action}>Google Business Profile</a>}{business.googleReviewUrl && <a href={business.googleReviewUrl} target="_blank" rel="noreferrer" className={action}>Leave a review</a>}</div></div>}
            </div>
            <div className="mt-8 bg-mist p-6"><p className="text-sm font-semibold text-primary">Have a procurement list already?</p><p className="mt-2 text-xs leading-5 text-muted-foreground">Use the quotation form to attach your PDF, image or Excel requirement document securely.</p><Link to="/quote" className={action}>Open the quotation form</Link></div>
          </div>
          <div data-reveal="right"><ContactForm /></div>
        </div>
      </section>
      {showStreet && (
        <section aria-label="Map" className="border-t border-border">
          <iframe title={`Map showing ${business.name}`} loading="lazy" referrerPolicy="no-referrer-when-downgrade" className="h-[320px] w-full border-0 sm:h-[420px]" src={`https://www.google.com/maps?q=${encodeURIComponent([business.streetAddress, business.locality, business.region, "South Africa"].join(", "))}&output=embed`} />
        </section>
      )}
    </>
  );
}
