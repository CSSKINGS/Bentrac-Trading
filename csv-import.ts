import { slugify } from "./utils";

export const importFields = [
  { key: "name", label: "Product name", required: true },
  { key: "code", label: "Bentrac product code (SKU)", required: false },
  { key: "category", label: "Category", required: false },
  { key: "subcategory", label: "Subcategory", required: false },
  { key: "brand", label: "Brand", required: false },
  { key: "description", label: "Description", required: false },
  { key: "packSize", label: "Pack size", required: false },
  { key: "unit", label: "Unit of measurement", required: false },
  { key: "model", label: "Manufacturer model number", required: false },
  { key: "supplier", label: "Supplier (private)", required: false },
  { key: "supplierCode", label: "Supplier product code (private)", required: false },
  { key: "supplierUrl", label: "Supplier product link (private)", required: false },
  { key: "cost", label: "Purchase cost (private)", required: false },
  { key: "markup", label: "Markup % (private)", required: false },
  { key: "price", label: "Selling price (private)", required: false },
  { key: "published", label: "Published (yes/no)", required: false },
  { key: "featured", label: "Featured (yes/no)", required: false },
] as const;

export type ImportFieldKey = (typeof importFields)[number]["key"];
export type ImportMapping = Partial<Record<ImportFieldKey, string>>;

export type ImportRow = {
  line: number;
  name: string;
  code: string;
  category: string;
  subcategory: string;
  brand: string;
  description: string;
  packSize: string;
  unit: string;
  model: string;
  supplier: string;
  supplierCode: string;
  supplierUrl: string;
  cost: number | null;
  markup: number | null;
  price: number | null;
  published: boolean;
  featured: boolean;
};

export type ImportIssue = { line: number; message: string };

const aliases: Record<ImportFieldKey, string[]> = {
  name: ["name", "product", "product name", "item", "title"],
  code: ["code", "sku", "bentrac sku", "product code", "item code", "reference"],
  category: ["category", "categories", "department"],
  subcategory: ["subcategory", "sub category", "sub-category", "product type"],
  brand: ["brand", "manufacturer", "make"],
  description: ["description", "details", "notes"],
  packSize: ["pack size", "pack", "pack_size"],
  unit: ["unit", "unit of measure", "unit of measurement", "uom"],
  model: ["model", "model number", "manufacturer model number", "mpn"],
  supplier: ["supplier", "supplier name"],
  supplierCode: ["supplier code", "supplier product code", "supplier sku"],
  supplierUrl: ["supplier url", "supplier product url", "source url", "source_url"],
  cost: ["cost", "cost price", "purchase price", "supplier price"],
  markup: ["markup", "markup %", "markup percent"],
  price: ["price", "selling price", "unit price"],
  published: ["published", "publish", "visible", "active"],
  featured: ["featured", "feature"],
};

export function guessMapping(headers: string[]): ImportMapping {
  const mapping: ImportMapping = {};
  for (const field of importFields) {
    const match = headers.find((header) => aliases[field.key].includes(header.trim().toLowerCase()));
    if (match) mapping[field.key] = match;
  }
  return mapping;
}

function truthy(value: string) {
  return ["yes", "y", "true", "1", "published"].includes(value.trim().toLowerCase());
}

/** The key that decides whether two rows are the same product: the code when there is one, otherwise the name. */
export function dedupKey(row: { code: string; name: string }) {
  return row.code.trim() ? `code:${row.code.trim().toLowerCase()}` : `slug:${slugify(row.name)}`;
}

/** Packaging materials are never imported. */
export function isPackaging(...values: string[]) {
  return values.some((value) => /\bpackag/i.test(value));
}

function amount(raw: string): number | null | "invalid" {
  const cleaned = raw.replace(/[R%\s,]/gi, "");
  if (!cleaned) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) && value >= 0 ? value : "invalid";
}

export function prepareImportRows(records: Record<string, string>[], mapping: ImportMapping) {
  const rows: ImportRow[] = [];
  const issues: ImportIssue[] = [];
  const seen = new Set<string>();
  records.forEach((record, index) => {
    const line = index + 2; // line 1 is the header row
    const read = (key: ImportFieldKey) => {
      const column = mapping[key];
      return column ? String(record[column] ?? "").trim() : "";
    };
    const name = read("name");
    if (!name) {
      issues.push({ line, message: "Product name is missing." });
      return;
    }
    if (name.length > 200) {
      issues.push({ line, message: "Product name is longer than 200 characters." });
      return;
    }
    if (isPackaging(read("category"), read("subcategory"))) {
      issues.push({ line, message: "Packaging materials are not imported." });
      return;
    }
    const numbers = { price: amount(read("price")), cost: amount(read("cost")), markup: amount(read("markup")) };
    const labels = { price: "Selling price", cost: "Purchase cost", markup: "Markup" } as const;
    for (const key of ["price", "cost", "markup"] as const) {
      if (numbers[key] === "invalid") {
        issues.push({ line, message: `${labels[key]} "${read(key)}" is not a valid amount.` });
        return;
      }
    }
    const supplierUrl = read("supplierUrl").slice(0, 500);
    if (supplierUrl && !/^https?:\/\//i.test(supplierUrl)) {
      issues.push({ line, message: "Supplier product link must start with http:// or https://." });
      return;
    }
    const row: ImportRow = {
      line,
      name,
      code: read("code").slice(0, 80),
      category: read("category"),
      subcategory: read("subcategory").slice(0, 120),
      brand: read("brand").slice(0, 120),
      description: read("description").slice(0, 5000),
      packSize: read("packSize").slice(0, 120),
      unit: read("unit").slice(0, 60),
      model: read("model").slice(0, 120),
      supplier: read("supplier").slice(0, 160),
      supplierCode: read("supplierCode").slice(0, 120),
      supplierUrl,
      cost: numbers.cost as number | null,
      markup: numbers.markup as number | null,
      price: numbers.price as number | null,
      published: truthy(read("published")),
      featured: truthy(read("featured")),
    };
    const key = dedupKey(row);
    if (seen.has(key)) {
      issues.push({ line, message: "Duplicate of an earlier row in this file; skipped." });
      return;
    }
    seen.add(key);
    rows.push(row);
  });
  return { rows, issues };
}
