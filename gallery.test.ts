import { describe, expect, it } from "vitest";
import { galleryPhotoErrors, gallerySources, moveInOrder, tileShape } from "./gallery";
import { can } from "./admin-rules";

describe("About Us gallery", () => {
  it("gives featured photographs the large tiles and keeps each photograph's own shape", () => {
    expect(tileShape(1200, 1600, true)).toBe("feature-tall");
    expect(tileShape(1600, 1200, true)).toBe("feature-wide");
    expect(tileShape(600, 800, false)).toBe("tall");
    expect(tileShape(800, 600, false)).toBe("wide");
  });

  it("never offers a copy wider than the original photograph", () => {
    expect(gallerySources("/images/gallery/a.webp", 428)?.avif).toBe("/images/gallery/a-640.avif 428w");
    expect(gallerySources("/images/gallery/a.webp", 1200)?.webp).toBe("/images/gallery/a-640.webp 640w, /images/gallery/a-1280.webp 1200w");
    expect(gallerySources("https://example.com/signed/photo.webp", 1200)).toBeNull();
  });

  it("requires a picture for a new photograph and alternative text for every photograph", () => {
    expect(galleryPhotoErrors({ fileRequired: true, fileType: "", fileSize: 0, altText: "", caption: "" })).toMatchObject({ file: expect.any(String), altText: expect.any(String) });
    expect(galleryPhotoErrors({ fileRequired: false, fileType: "", fileSize: 0, altText: "Learners receiving prizes", caption: "" })).toEqual({});
    expect(galleryPhotoErrors({ fileRequired: true, fileType: "image/webp", fileSize: 200_000, altText: "Learners receiving prizes", caption: "Prize-giving" })).toEqual({});
  });

  it("refuses files that are not photographs or are too large", () => {
    expect(galleryPhotoErrors({ fileRequired: true, fileType: "application/pdf", fileSize: 1000, altText: "Learners receiving prizes", caption: "" }).file).toBeDefined();
    expect(galleryPhotoErrors({ fileRequired: false, fileType: "image/jpeg", fileSize: 9 * 1024 * 1024, altText: "Learners receiving prizes", caption: "" }).file).toBeDefined();
    expect(galleryPhotoErrors({ fileRequired: false, fileType: "", fileSize: 0, altText: "Learners receiving prizes", caption: "x".repeat(121) }).caption).toBeDefined();
  });

  it("moves a photograph one place and leaves the ends alone", () => {
    expect(moveInOrder(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
    expect(moveInOrder(["a", "b", "c"], "b", 1)).toEqual(["a", "c", "b"]);
    expect(moveInOrder(["a", "b", "c"], "a", -1)).toEqual(["a", "b", "c"]);
    expect(moveInOrder(["a", "b", "c"], "c", 1)).toEqual(["a", "b", "c"]);
  });

  it("lets Super Admins and Product Managers manage the gallery, but not Viewers", () => {
    expect(can("admin", "manageGallery")).toBe(true);
    expect(can("editor", "manageGallery")).toBe(true);
    expect(can("viewer", "manageGallery")).toBe(false);
  });
});
