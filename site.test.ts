import { describe, expect, it } from "vitest";
import { businessJsonLd, defaultBusiness, dialNumber, directionsLink, isWebLink, pageHead, parseBusiness, productJsonLd, seoPages, seoWarnings } from "./site";

const product = { name: "A4 paper", slug: "a4-paper", description: "White copy paper", code: "BT-ST-0001", brand_name: "Typek", category_name: "Stationery", image: "/img/a4.webp", model_number: "" };

describe("structured data", () => {
  it("never declares a price, stock level, offer or rating for a product", () => {
    const data = JSON.stringify(productJsonLd(product));
    for (const word of ["offers", "price", "availability", "aggregateRating", "review"]) expect(data).not.toContain(word);
  });

  it("publishes the street address only when customers can visit and it was entered", () => {
    const hidden = businessJsonLd({ ...defaultBusiness, streetAddress: "12 Main Road", receivesVisitors: false });
    expect(hidden.address).not.toHaveProperty("streetAddress");
    const empty = businessJsonLd({ ...defaultBusiness, receivesVisitors: true });
    expect(empty.address).not.toHaveProperty("streetAddress");
    const shown = businessJsonLd({ ...defaultBusiness, streetAddress: "12 Main Road", receivesVisitors: true });
    expect(shown.address).toHaveProperty("streetAddress", "12 Main Road");
  });

  it("leaves out a phone number that was never entered", () => {
    expect(businessJsonLd(defaultBusiness)).not.toHaveProperty("telephone");
    expect(businessJsonLd({ ...defaultBusiness, phone: "076 261 6631" })).toHaveProperty("telephone", "+27762616631");
  });
});

describe("business details", () => {
  it("does not invent missing details", () => {
    const parsed = parseBusiness({ phone: 5, serviceAreas: ["Hazyview", "", 3] });
    expect(parsed.phone).toBe("");
    expect(parsed.streetAddress).toBe("");
    expect(parsed.hours).toBe("");
    expect(parsed.serviceAreas).toEqual(["Hazyview"]);
  });

  it("offers directions only for premises customers can visit", () => {
    expect(directionsLink({ ...defaultBusiness, receivesVisitors: true })).toBe("");
    expect(directionsLink({ ...defaultBusiness, streetAddress: "12 Main Road" })).toBe("");
    expect(directionsLink({ ...defaultBusiness, streetAddress: "12 Main Road", receivesVisitors: true })).toContain("google.com/maps");
  });

  it("dials South African numbers with the country code", () => {
    expect(dialNumber("064 517 6948")).toBe("+27645176948");
    expect(dialNumber("")).toBe("");
  });
});

describe("page head", () => {
  it("keeps filtered and private pages out of search results", () => {
    const head = pageHead({ title: "T", description: "D", path: "/products", noindex: true });
    expect(head.meta).toContainEqual({ name: "robots", content: "noindex, follow" });
    expect(head.links).toEqual([{ rel: "canonical", href: "https://bentractrading.co.za/products" }]);
  });

  it("uses the title an administrator saved for the page", () => {
    const matches = [{ loaderData: { content: { seo_pages: { "/about": { title: "Custom title" } } } } }];
    expect(pageHead({ title: "T", description: "D", path: "/about", matches }).meta).toContainEqual({ title: "Custom title" });
  });

  it("keeps generated and administrator-saved titles within the search display limit", () => {
    const longTitle = "Bentrac Premium School and Office Supplies ".repeat(3);
    const generated = pageHead({ title: longTitle, description: "D", path: "/products" });
    const matches = [{ loaderData: { content: { seo_pages: { "/about": { title: longTitle } } } } }];
    const overridden = pageHead({ title: "T", description: "D", path: "/about", matches });
    for (const head of [generated, overridden]) {
      const title = head.meta.find((item) => "title" in item)?.title ?? "";
      expect(title.length).toBeLessThanOrEqual(60);
      expect(title.endsWith("…")).toBe(true);
    }
  });
});

describe("search checks", () => {
  it("flags missing and over-long titles and descriptions", () => {
    expect(seoWarnings("", "")).toHaveLength(2);
    expect(seoWarnings("A".repeat(61), "B".repeat(161))).toHaveLength(2);
    expect(seoWarnings("Good title", "A clear description.")).toEqual([]);
  });

  it("gives every page its own title and description", () => {
    expect(new Set(seoPages.map((page) => page.title)).size).toBe(seoPages.length);
    expect(new Set(seoPages.map((page) => page.description)).size).toBe(seoPages.length);
  });

  it("accepts only complete secure web links", () => {
    expect(isWebLink("")).toBe(true);
    expect(isWebLink("https://g.page/r/abc")).toBe(true);
    expect(isWebLink("g.page/r/abc")).toBe(false);
    expect(isWebLink("http://example.com")).toBe(false);
  });
});
