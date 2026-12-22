import { describe, expect, it } from "vitest";
import { quoteTotal } from "./quote-pdf";

describe("quotation total", () => {
  it("adds quantity times approved unit price for every item", () => {
    expect(quoteTotal([{ quantity: 3, unitPrice: 19.99 }, { quantity: 10, unitPrice: 4.5 }])).toBe(104.97);
  });
});
