import { describe, expect, it } from "vitest";
import { guessMapping, prepareImportRows } from "./csv-import";

const mapping = { name: "Name", code: "SKU", price: "Price", published: "Published" };

describe("CSV product import", () => {
  it("rejects rows without a product name", () => {
    const { rows, issues } = prepareImportRows([{ Name: "", SKU: "A1" }, { Name: "Pens", SKU: "A2" }], mapping);
    expect(rows.map((row) => row.name)).toEqual(["Pens"]);
    expect(issues).toEqual([{ line: 2, message: "Product name is missing." }]);
  });

  it("skips duplicates inside the file by code, then by name", () => {
    const { rows, issues } = prepareImportRows(
      [
        { Name: "Pens", SKU: "A1" },
        { Name: "Blue pens", SKU: "a1" },
        { Name: "Paper", SKU: "" },
        { Name: "PAPER", SKU: "" },
      ],
      mapping,
    );
    expect(rows.map((row) => row.line)).toEqual([2, 4]);
    expect(issues.map((issue) => issue.line)).toEqual([3, 5]);
  });

  it("never invents a price and rejects invalid ones", () => {
    const { rows, issues } = prepareImportRows(
      [
        { Name: "Pens", SKU: "A1", Price: "" },
        { Name: "Paper", SKU: "A2", Price: "R 1,250.50" },
        { Name: "Toner", SKU: "A3", Price: "call us" },
      ],
      mapping,
    );
    expect(rows.map((row) => row.price)).toEqual([null, 1250.5]);
    expect(issues).toHaveLength(1);
  });

  it("imports rows unpublished unless the file says otherwise", () => {
    const { rows } = prepareImportRows(
      [
        { Name: "Pens", SKU: "A1", Published: "" },
        { Name: "Paper", SKU: "A2", Published: "Yes" },
      ],
      mapping,
    );
    expect(rows.map((row) => row.published)).toEqual([false, true]);
  });

  it("matches common column headings automatically", () => {
    expect(guessMapping(["Product Name", "SKU", "Unit Price"])).toEqual({ name: "Product Name", code: "SKU", price: "Unit Price" });
  });
});

describe("supplier catalogue import", () => {
  it("never imports packaging materials", () => {
    const { rows, issues } = prepareImportRows(
      [{ Name: "Bubble wrap", Category: "Packaging" }, { Name: "Stapler", Category: "Office stationery" }],
      { name: "Name", category: "Category" },
    );
    expect(rows.map((row) => row.name)).toEqual(["Stapler"]);
    expect(issues).toEqual([{ line: 2, message: "Packaging materials are not imported." }]);
  });

  it("reads private supplier costs and rejects invalid ones", () => {
    const { rows, issues } = prepareImportRows(
      [{ Name: "Pens", Cost: "R 12.50", Markup: "30%" }, { Name: "Paper", Cost: "ask" }],
      { name: "Name", cost: "Cost", markup: "Markup" },
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.cost).toBe(12.5);
    expect(rows[0]?.markup).toBe(30);
    expect(issues).toHaveLength(1);
  });
});
