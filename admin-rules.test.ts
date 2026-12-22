import { describe, expect, it } from "vitest";
import { canRunBulk, deleteConfirmed, highestRole, needsTypedConfirmation, quoteLinesLocked, recoveryDaysLeft , can, marginPercent, publishBlockers, sellingPriceFrom, supplierAllowsImport, categoryPictureErrors } from "./admin-rules";

describe("staff permissions", () => {
  it("lets every role view products but only Super Admins and Product Managers change them", () => {
    for (const role of ["admin", "editor", "viewer"] as const) expect(can(role, "viewProducts")).toBe(true);
    for (const permission of ["addProducts", "editProducts", "deleteProduct", "restoreProducts"] as const) {
      expect(can("admin", permission)).toBe(true);
      expect(can("editor", permission)).toBe(true);
      expect(can("viewer", permission)).toBe(false);
    }
  });

  it("keeps bulk delete, permanent deletion and the activity record for Super Admins", () => {
    for (const permission of ["bulkDelete", "permanentDelete", "viewActivity"] as const) {
      expect(can("admin", permission)).toBe(true);
      expect(can("editor", permission)).toBe(false);
      expect(can("viewer", permission)).toBe(false);
    }
    expect(can(null, "viewProducts")).toBe(false);
  });

  it("lets a Product Manager delete one product but not several, and never permanently", () => {
    expect(canRunBulk("editor", "delete", 1)).toBe(true);
    expect(canRunBulk("editor", "delete", 2)).toBe(false);
    expect(canRunBulk("editor", "purge", 1)).toBe(false);
    expect(canRunBulk("editor", "restore", 12)).toBe(true);
    expect(canRunBulk("admin", "delete", 200)).toBe(true);
    expect(canRunBulk("viewer", "publish", 1)).toBe(false);
  });

  it("uses the strongest role a person holds", () => {
    expect(highestRole(["viewer", "admin"])).toBe("admin");
    expect(highestRole(["viewer", "editor"])).toBe("editor");
    expect(highestRole([])).toBeNull();
  });
});

describe("deletion safeguards", () => {
  it("requires DELETE typed exactly for bulk and permanent deletion", () => {
    expect(needsTypedConfirmation("delete", 2)).toBe(true);
    expect(needsTypedConfirmation("purge", 1)).toBe(true);
    expect(needsTypedConfirmation("delete", 1)).toBe(false);
    expect(needsTypedConfirmation("archive", 50)).toBe(false);
    expect(deleteConfirmed("DELETE")).toBe(true);
    expect(deleteConfirmed("delete")).toBe(false);
    expect(deleteConfirmed("DELET")).toBe(false);
  });

  it("gives deleted products a 30-day recovery period", () => {
    const now = new Date("2026-12-31T12:00:00Z");
    expect(recoveryDaysLeft("2026-12-31T12:00:00Z", now)).toBe(30);
    expect(recoveryDaysLeft("2026-12-21T12:00:00Z", now)).toBe(20);
    expect(recoveryDaysLeft("2026-12-01T11:00:00Z", now)).toBe(0);
  });

  it("locks the lines of accepted and completed quotations only", () => {
    expect(quoteLinesLocked("Accepted")).toBe(true);
    expect(quoteLinesLocked("Completed")).toBe(true);
    expect(quoteLinesLocked("Under Review")).toBe(false);
    expect(quoteLinesLocked("Quotation Sent")).toBe(false);
  });
});

describe("publishing and supplier rules", () => {
  it("keeps a product off the website until it has a category, a picture and verified details", () => {
    const ready = { name: "A4 paper", categoryId: "c1", imageCount: 1, isVerified: true };
    expect(publishBlockers(ready)).toEqual([]);
    expect(publishBlockers({ ...ready, imageCount: 0 })).toEqual(["it has no authorised picture"]);
    expect(publishBlockers({ ...ready, isVerified: false })).toEqual(["its details are not marked as verified"]);
    expect(publishBlockers({ ...ready, categoryId: null, imageCount: 0 })).toHaveLength(2);
  });

  it("only imports from active suppliers with confirmed permission", () => {
    expect(supplierAllowsImport({ permission_status: "confirmed", is_active: true })).toBe(true);
    expect(supplierAllowsImport({ permission_status: "not_confirmed", is_active: true })).toBe(false);
    expect(supplierAllowsImport({ permission_status: "confirmed", is_active: false })).toBe(false);
  });

  it("keeps supplier details and customer requests from Viewers", () => {
    expect(can("viewer", "suppliers")).toBe(false);
    expect(can("editor", "suppliers")).toBe(true);
    expect(can("editor", "customerRequests")).toBe(true);
    expect(can("viewer", "customerRequests")).toBe(false);
  });

  it("works out the selling price and margin from cost and markup", () => {
    expect(sellingPriceFrom(100, 25)).toBe(125);
    expect(sellingPriceFrom(19.99, 30)).toBe(25.99);
    expect(sellingPriceFrom(null, 30)).toBeNull();
    expect(marginPercent(100, 125)).toBe(20);
    expect(marginPercent(null, 125)).toBeNull();
  });
});

describe("category pictures", () => {
  const good = { sourceUrl: "https://www.pexels.com/photo/example-1/", licence: "Pexels Licence", fileType: "image/webp", fileSize: 200_000 };
  it("accepts a picture with its source and licence recorded", () => {
    expect(categoryPictureErrors(good)).toEqual({});
  });
  it("refuses a picture without a source address or a licence", () => {
    expect(categoryPictureErrors({ ...good, sourceUrl: "" }).sourceUrl).toBeDefined();
    expect(categoryPictureErrors({ ...good, sourceUrl: "pinterest board" }).sourceUrl).toBeDefined();
    expect(categoryPictureErrors({ ...good, licence: " " }).licence).toBeDefined();
  });
  it("refuses files that are not pictures or are over 5 MB", () => {
    expect(categoryPictureErrors({ ...good, fileType: "image/svg+xml" }).file).toBeDefined();
    expect(categoryPictureErrors({ ...good, fileSize: 6 * 1024 * 1024 }).file).toBeDefined();
  });
  it("lets only Super Admins change category pictures", () => {
    expect(can("admin", "manageCategories")).toBe(true);
    expect(can("editor", "manageCategories")).toBe(false);
    expect(can("viewer", "manageCategories")).toBe(false);
  });
});
