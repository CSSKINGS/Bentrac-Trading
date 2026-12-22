import { getGallery, getSiteSettings } from "./catalogue.functions";
import { queryKeys } from "./query-keys";

/** Shared by the root layout and by pages that show the business details or the category list. */
export const settingsOptions = () => ({
  queryKey: queryKeys.settings,
  queryFn: () => getSiteSettings(),
  staleTime: 5 * 60_000,
});

/** The About Us gallery photographs. */
export const galleryOptions = () => ({
  queryKey: queryKeys.gallery,
  queryFn: () => getGallery(),
  staleTime: 60_000,
});
