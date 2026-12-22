/** The website's public address. Canonical links, the sitemap and structured data all start with it. */
export const SITE_URL = "https://bentractrading.co.za";
export const SITE_NAME = "Bentrac Trading Enterprise";

export type BusinessDetails = {
  name: string;
  phone: string;
  whatsapp: string;
  email: string;
  streetAddress: string;
  locality: string;
  region: string;
  postalCode: string;
  receivesVisitors: boolean;
  hours: string;
  serviceAreas: string[];
  serviceRegions: string[];
  mapsUrl: string;
  googleBusinessUrl: string;
  googleReviewUrl: string;
  googleVerification: string;
  bingVerification: string;
};

export const defaultBusiness: BusinessDetails = {
  name: SITE_NAME,
  phone: "",
  whatsapp: "",
  email: "info@bentractrading.co.za",
  streetAddress: "",
  locality: "Bushbuckridge",
  region: "Mpumalanga",
  postalCode: "",
  receivesVisitors: false,
  hours: "",
  serviceAreas: [],
  serviceRegions: [],
  mapsUrl: "",
  googleBusinessUrl: "",
  googleReviewUrl: "",
  googleVerification: "",
  bingVerification: "",
};

const text = (value: unknown, fallback: string) => (typeof value === "string" ? value.trim() : fallback);
const list = (value: unknown) => (Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && item.trim() !== "").map((item) => item.trim()) : []);

/** Saved details may be incomplete, so every field falls back to a safe empty value rather than a made-up one. */
export function parseBusiness(value: unknown): BusinessDetails {
  const raw = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  return {
    name: text(raw["name"], "") || defaultBusiness.name,
    phone: text(raw["phone"], ""),
    whatsapp: text(raw["whatsapp"], "").replace(/\D/g, ""),
    email: text(raw["email"], "") || defaultBusiness.email,
    streetAddress: text(raw["streetAddress"], ""),
    locality: text(raw["locality"], "") || defaultBusiness.locality,
    region: text(raw["region"], "") || defaultBusiness.region,
    postalCode: text(raw["postalCode"], ""),
    receivesVisitors: raw["receivesVisitors"] === true,
    hours: text(raw["hours"], ""),
    serviceAreas: list(raw["serviceAreas"]),
    serviceRegions: list(raw["serviceRegions"]),
    mapsUrl: text(raw["mapsUrl"], ""),
    googleBusinessUrl: text(raw["googleBusinessUrl"], ""),
    googleReviewUrl: text(raw["googleReviewUrl"], ""),
    googleVerification: text(raw["googleVerification"], ""),
    bingVerification: text(raw["bingVerification"], ""),
  };
}

/** South African numbers are dialled internationally as +27 without the leading 0. */
export function dialNumber(phone: string) {
  const digits = phone.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("27")) return `+${digits}`;
  if (digits.startsWith("0")) return `+27${digits.slice(1)}`;
  return `+${digits}`;
}

export function whatsappLink(business: BusinessDetails, message: string) {
  return business.whatsapp ? `https://wa.me/${business.whatsapp}?text=${encodeURIComponent(message)}` : "";
}

/** Directions are only offered when customers may visit and a street address has been entered. */
export function directionsLink(business: BusinessDetails) {
  if (!business.receivesVisitors || !business.streetAddress) return "";
  if (business.mapsUrl) return business.mapsUrl;
  const query = [business.streetAddress, business.locality, business.region, "South Africa"].join(", ");
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(query)}`;
}

export const absoluteUrl = (path: string) => `${SITE_URL}${path === "/" ? "/" : path.replace(/\/$/, "")}`;

export function truncate(value: string, max: number) {
  const clean = value.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
}

export type PageSeo = { title?: string; description?: string; noindex?: boolean };

/** Titles and descriptions an administrator saved for a page, read from the data the root route loaded. */
export function pageOverride(matches: ReadonlyArray<{ loaderData?: unknown }> | undefined, path: string): PageSeo {
  const root = matches?.[0]?.loaderData as { content?: Record<string, unknown> } | undefined;
  const pages = root?.content?.["seo_pages"];
  if (!pages || typeof pages !== "object") return {};
  const entry = (pages as Record<string, unknown>)[path];
  if (!entry || typeof entry !== "object") return {};
  const raw = entry as Record<string, unknown>;
  return {
    ...(typeof raw["title"] === "string" && raw["title"].trim() ? { title: raw["title"].trim() } : {}),
    ...(typeof raw["description"] === "string" && raw["description"].trim() ? { description: raw["description"].trim() } : {}),
    ...(raw["noindex"] === true ? { noindex: true } : {}),
  };
}

type HeadInput = {
  title: string;
  description: string;
  path: string;
  noindex?: boolean;
  image?: string | null;
  type?: "website" | "product";
  jsonLd?: object[];
  matches?: ReadonlyArray<{ loaderData?: unknown }>;
};

/** One place builds every page's title, description, canonical link, sharing tags and structured data. */
export function pageHead(input: HeadInput) {
  const override = pageOverride(input.matches, input.path);
  const title = truncate(override.title ?? input.title, TITLE_LIMIT);
  const description = truncate(override.description ?? input.description, DESCRIPTION_LIMIT);
  const noindex = input.noindex || override.noindex;
  const url = absoluteUrl(input.path);
  const image = input.image && /^https:\/\//.test(input.image) ? input.image : null;
  return {
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: input.type ?? "website" },
      { property: "og:url", content: url },
      { property: "og:site_name", content: SITE_NAME },
      { property: "og:locale", content: "en_ZA" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: title },
      { name: "twitter:description", content: description },
      ...(image ? [{ property: "og:image", content: image }, { name: "twitter:image", content: image }] : []),
      ...(noindex ? [{ name: "robots", content: "noindex, follow" }] : []),
    ],
    links: [{ rel: "canonical", href: url }],
    scripts: (input.jsonLd ?? []).map((item) => ({ type: "application/ld+json", children: JSON.stringify(item) })),
  };
}

const businessId = `${SITE_URL}/#business`;

/** Describes the business to search engines using only details that were actually entered. */
export function businessJsonLd(business: BusinessDetails, logoUrl?: string) {
  const phone = dialNumber(business.phone);
  const sameAs = [business.googleBusinessUrl].filter(Boolean);
  const areas = [
    ...business.serviceAreas.map((name) => ({ "@type": "City", name })),
    ...business.serviceRegions.map((name) => ({ "@type": "AdministrativeArea", name })),
  ];
  return {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    "@id": businessId,
    name: business.name,
    url: `${SITE_URL}/`,
    description: "Supplier of stationery, school supplies, printers, ink and toner, office equipment, furniture and cleaning materials on a quotation basis.",
    email: business.email,
    ...(phone ? { telephone: phone } : {}),
    ...(logoUrl ? { logo: logoUrl, image: logoUrl } : {}),
    address: {
      "@type": "PostalAddress",
      // The street is only published when customers may visit the premises.
      ...(business.receivesVisitors && business.streetAddress ? { streetAddress: business.streetAddress } : {}),
      addressLocality: business.locality,
      addressRegion: business.region,
      ...(business.postalCode ? { postalCode: business.postalCode } : {}),
      addressCountry: "ZA",
    },
    ...(areas.length ? { areaServed: areas } : {}),
    ...(business.receivesVisitors && business.mapsUrl ? { hasMap: business.mapsUrl } : {}),
    ...(sameAs.length ? { sameAs } : {}),
  };
}

export function websiteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${SITE_URL}/#website`,
    name: SITE_NAME,
    url: `${SITE_URL}/`,
    inLanguage: "en-ZA",
    publisher: { "@id": businessId },
    potentialAction: { "@type": "SearchAction", target: `${SITE_URL}/products?q={search_term_string}`, "query-input": "required name=search_term_string" },
  };
}

export type Crumb = { name: string; path: string };

export function breadcrumbJsonLd(crumbs: Crumb[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: crumbs.map((crumb, index) => ({ "@type": "ListItem", position: index + 1, name: crumb.name, item: absoluteUrl(crumb.path) })),
  };
}

export function itemListJsonLd(name: string, items: { name: string; slug: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name,
    numberOfItems: items.length,
    itemListElement: items.map((item, index) => ({ "@type": "ListItem", position: index + 1, name: item.name, url: absoluteUrl(`/products/${item.slug}`) })),
  };
}

type ProductForSeo = { name: string; slug: string; description: string; code: string | null; brand_name: string | null; category_name: string; image: string | null; model_number: string };

/** Bentrac quotes every order individually, so no price, stock level, offer or rating is ever declared. */
export function productJsonLd(product: ProductForSeo) {
  const image = product.image ? (product.image.startsWith("/") ? `${SITE_URL}${product.image}` : product.image) : null;
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    url: absoluteUrl(`/products/${product.slug}`),
    ...(product.description ? { description: truncate(product.description, 500) } : {}),
    ...(product.code ? { sku: product.code } : {}),
    ...(product.model_number ? { mpn: product.model_number } : {}),
    ...(product.brand_name ? { brand: { "@type": "Brand", name: product.brand_name } } : {}),
    category: product.category_name,
    ...(image ? { image } : {}),
  };
}

export function contactPageJsonLd() {
  return { "@context": "https://schema.org", "@type": "ContactPage", name: `Contact ${SITE_NAME}`, url: absoluteUrl("/contact"), about: { "@id": businessId } };
}

export const TITLE_LIMIT = 60;
export const DESCRIPTION_LIMIT = 160;

/** What an administrator should fix before a page is shown well in search results. */
export function seoWarnings(title: string, description: string) {
  const warnings: string[] = [];
  if (!title.trim()) warnings.push("The title is missing.");
  else if (title.trim().length > TITLE_LIMIT) warnings.push(`The title is longer than ${TITLE_LIMIT} characters and may be cut off.`);
  if (!description.trim()) warnings.push("The description is missing.");
  else if (description.trim().length > DESCRIPTION_LIMIT) warnings.push(`The description is longer than ${DESCRIPTION_LIMIT} characters and may be cut off.`);
  return warnings;
}

/** Links saved for the website must be complete web addresses, so a typo cannot become a broken link. */
export function isWebLink(value: string) {
  if (!value) return true;
  try { return new URL(value).protocol === "https:"; } catch { return false; }
}

/** The pages whose search title and description can be changed in the admin area, with what they show by default. */
export const seoPages = [
  { path: "/", name: "Home", title: "Bentrac Trading Enterprise | Stationery, Office & Cleaning Supplies in Bushbuckridge", description: "Stationery, school, office and cleaning supplies from Bushbuckridge, Mpumalanga. Request a personalised quotation for your school, business or organisation." },
  { path: "/products", name: "Products", title: "Stationery, Office, School & Cleaning Products | Bentrac Trading", description: "Browse stationery, school supplies, printers, ink and toner, office equipment, furniture and cleaning materials, then request a personalised quotation from Bentrac in Bushbuckridge." },
  { path: "/categories", name: "Categories", title: "Product Categories | Stationery, Office, School & Cleaning Supplies | Bentrac", description: "Explore stationery, school supplies, printers, ink and toner, office equipment, furniture, workwear and cleaning materials supplied on quotation from Bushbuckridge, Mpumalanga." },
  { path: "/areas", name: "Delivery areas", title: "Delivery Areas | Stationery & Office Supplies Across South Africa | Bentrac", description: "Bentrac Trading Enterprise delivers stationery, school, office and cleaning supplies from Bushbuckridge across South Africa. Delivery is free in Mpumalanga and charged elsewhere." },
  { path: "/about", name: "About", title: "About Bentrac Trading Enterprise | Supplier in Bushbuckridge, Mpumalanga", description: "Bentrac Trading Enterprise is a Bushbuckridge-based supplier of stationery, office, school and cleaning supplies to schools, businesses and organisations." },
  { path: "/contact", name: "Contact", title: "Contact Bentrac Trading Enterprise | Bushbuckridge, Mpumalanga", description: "Call, WhatsApp or email Bentrac Trading Enterprise in Bushbuckridge, Mpumalanga for stationery, office, school and cleaning supply quotations." },
] as const;
