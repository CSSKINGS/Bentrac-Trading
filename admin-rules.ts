import type { QuoteStatus } from "./types";

export type StaffRole = "admin" | "editor" | "viewer";

export const staffRoles: StaffRole[] = ["admin", "editor", "viewer"];
export const roleLabels: Record<StaffRole, string> = { admin: "Super Admin", editor: "Product Manager", viewer: "Viewer" };
export const roleNotes: Record<StaffRole, string> = {
  admin: "Everything, including bulk and permanent deletion, the team and the activity record.",
  editor: "Adds, edits, imports, archives, restores and deletes single products; handles suppliers, quotations and enquiries.",
  viewer: "Can look at products but cannot change anything.",
};

export type Permission =
  | "viewProducts" | "addProducts" | "editProducts" | "deleteProduct" | "bulkDelete"
  | "restoreProducts" | "permanentDelete" | "viewActivity" | "customerRequests" | "manageTeam" | "suppliers" | "manageCategories" | "manageSeo" | "manageGallery";

const matrix: Record<Permission, StaffRole[]> = {
  viewProducts: ["admin", "editor", "viewer"],
  addProducts: ["admin", "editor"],
  editProducts: ["admin", "editor"],
  deleteProduct: ["admin", "editor"],
  bulkDelete: ["admin"],
  restoreProducts: ["admin", "editor"],
  permanentDelete: ["admin"],
  viewActivity: ["admin"],
  customerRequests: ["admin", "editor"],
  // Supplier names, links, costs and margins are confidential to the people who manage the catalogue.
  suppliers: ["admin", "editor"],
  manageTeam: ["admin"],
  manageCategories: ["admin"],
  manageSeo: ["admin"],
  manageGallery: ["admin", "editor"],
};

export function can(role: StaffRole | null | undefined, permission: Permission) {
  return Boolean(role && matrix[permission].includes(role));
}

/** A person with several role rows gets the strongest one. */
export function highestRole(roles: string[]): StaffRole | null {
  return staffRoles.find((role) => roles.includes(role)) ?? null;
}

export const bulkActions = ["publish", "unpublish", "archive", "unarchive", "set_category", "delete", "restore", "purge"] as const;
export type BulkAction = (typeof bulkActions)[number];

export function canRunBulk(role: StaffRole | null | undefined, action: BulkAction, count: number) {
  if (action === "purge") return can(role, "permanentDelete");
  if (action === "delete") return count > 1 ? can(role, "bulkDelete") : can(role, "deleteProduct");
  if (action === "restore") return can(role, "restoreProducts");
  return can(role, "editProducts");
}

export const DELETE_WORD = "DELETE";

/** Permanent deletion and deleting several products at once need the word typed out. */
export function needsTypedConfirmation(action: BulkAction, count: number) {
  return action === "purge" || (action === "delete" && count > 1);
}

export function deleteConfirmed(typed: string) {
  return typed.trim() === DELETE_WORD;
}

/** What still stops a product from going on the website. An empty list means it may be published. */
export function publishBlockers(product: { name: string; categoryId: string | null; imageCount: number; isVerified: boolean }) {
  const blockers: string[] = [];
  if (!product.name.trim()) blockers.push("it has no name");
  if (!product.categoryId) blockers.push("it has no category");
  if (product.imageCount < 1) blockers.push("it has no authorised picture");
  if (!product.isVerified) blockers.push("its details are not marked as verified");
  return blockers;
}

/** Selling price worked out from the purchase cost and markup; null when either is missing. */
export function sellingPriceFrom(cost: number | null, markupPercent: number | null) {
  if (cost === null || markupPercent === null) return null;
  return Math.round(cost * (100 + markupPercent)) / 100;
}

/** Margin on the selling price, as a percentage; null when it cannot be worked out. */
export function marginPercent(cost: number | null, selling: number | null) {
  if (cost === null || selling === null || selling <= 0) return null;
  return Math.round(((selling - cost) / selling) * 1000) / 10;
}

/** Products may only be imported from a supplier whose written permission is recorded. */
export function supplierAllowsImport(supplier: { permission_status: string; is_active: boolean }) {
  return supplier.is_active && supplier.permission_status === "confirmed";
}

export const availabilityLabels = { unknown: "Not checked", available: "Available", limited: "Limited", unavailable: "Unavailable" } as const;
export type Availability = keyof typeof availabilityLabels;

/** A category picture is only accepted with a record of where it came from and why Bentrac may use it. */
export function categoryPictureErrors(input: { sourceUrl: string; licence: string; fileType: string; fileSize: number }) {
  const errors: Partial<Record<"file" | "sourceUrl" | "licence", string>> = {};
  if (!["image/jpeg", "image/png", "image/webp"].includes(input.fileType) || input.fileSize <= 0 || input.fileSize > 5 * 1024 * 1024) errors.file = "Choose a JPG, PNG or WebP picture up to 5 MB.";
  if (!/^https?:\/\/\S+\.\S+/i.test(input.sourceUrl.trim())) errors.sourceUrl = "Enter the web address the picture came from, starting with https://.";
  if (input.licence.trim().length < 3) errors.licence = "Say which licence or permission allows Bentrac to use this picture.";
  return errors;
}

export const RECOVERY_DAYS = 30;

export function recoveryDaysLeft(deletedAt: string, now: Date = new Date()) {
  const elapsedDays = (now.getTime() - new Date(deletedAt).getTime()) / 86_400_000;
  return Math.max(0, Math.ceil(RECOVERY_DAYS - elapsedDays));
}

/** Accepted and completed quotations keep their lines; move them back to an open status to change them. */
export function quoteLinesLocked(status: QuoteStatus) {
  return status === "Accepted" || status === "Completed";
}

export const activityLabels: Record<string, string> = {
  initial_admin_provisioned: "First administrator set up",
  admin_invited: "Administrator invited",
  product_created: "Product created",
  product_updated: "Product updated",
  product_save_failed: "Product save failed",
  product_archived: "Product archived",
  product_restored: "Product restored",
  product_image_added: "Product image added",
  product_image_removed: "Product image removed",
  products_imported: "Products imported from CSV",
  products_publish: "Products published",
  products_unpublish: "Products unpublished",
  products_archive: "Products archived",
  products_unarchive: "Products restored from archive",
  products_set_category: "Product category changed",
  products_delete: "Products moved to recycle bin",
  products_restore: "Products restored from recycle bin",
  products_purge: "Products permanently deleted",
  category_image_replaced: "Category picture replaced",
  gallery_photo_added: "Gallery photograph added",
  gallery_photo_updated: "Gallery photograph details changed",
  gallery_photo_replaced: "Gallery photograph replaced",
  gallery_photo_deleted: "Gallery photograph deleted",
  gallery_reordered: "Gallery order changed",
  supplier_created: "Supplier added",
  supplier_updated: "Supplier updated",
  quote_updated: "Quotation request updated",
  team_invited: "Team member invited",
  team_role_changed: "Team role changed",
  team_removed: "Team access removed",
};
