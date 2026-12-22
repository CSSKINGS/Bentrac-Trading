import { createFileRoute } from "@tanstack/react-router";
import { getRouterInstance } from "@tanstack/react-start";

import { isSitemapRouteIncluded, sitemapPathForLocation, sitemapStaticPaths, sitemapXML, type SitemapEntry } from "@/lib/sitemap";

import { SITE_URL } from "@/lib/site";

const BASE_URL = SITE_URL;

export const Route = createFileRoute("/sitemap.xml")({
  staticData: { sitemap: false },
  server: {
    handlers: {
      GET: async () => {
        if (!BASE_URL) {
          return new Response("Sitemap domain not configured", {
            status: 503,
            headers: { "Cache-Control": "no-store" },
          });
        }
        const router = await getRouterInstance();
        const entries: SitemapEntry[] = sitemapStaticPaths(router).map((path) => ({ path }));
        // Published categories and verified, published products are added from the public catalogue.
        const { publicDb } = await import("@/lib/catalogue.server");
        const db = publicDb();
        const categoryRoute = "/categories/$slug";
        if (isSitemapRouteIncluded(router.routesById[categoryRoute])) {
          const { data, error } = await db.from("categories").select("slug").order("sort_order");
          if (error) throw error;
          for (const row of data) {
            const location = router.buildLocation({ to: categoryRoute, params: { slug: row.slug }, search: () => ({}), hash: "" });
            const path = sitemapPathForLocation(router, location, categoryRoute);
            if (path) entries.push({ path });
          }
        }
        const productRoute = "/products/$slug";
        if (isSitemapRouteIncluded(router.routesById[productRoute])) {
          const pageSize = 1000;
          for (let offset = 0; ; ) {
            const { data, error } = await db.from("products").select("slug").eq("is_verified", true).order("id").range(offset, offset + pageSize - 1);
            if (error) throw error;
            if (data.length === 0) break;
            for (const row of data) {
              const location = router.buildLocation({ to: productRoute, params: { slug: row.slug }, search: () => ({}), hash: "" });
              const path = sitemapPathForLocation(router, location, productRoute);
              if (path) entries.push({ path });
            }
            offset += data.length;
          }
        }
        if (entries.length === 0) {
          return new Response(
            'No pages are included in this sitemap. Check route decisions and ancestor exclusions. Setting "exclude-subtree" on the root excludes the entire site.',
            { status: 404, headers: { "Cache-Control": "no-store" } },
          );
        }
        return new Response(sitemapXML(BASE_URL, entries), {
          headers: { "Content-Type": "application/xml", "Cache-Control": "public, max-age=3600" },
        });
      },
    },
  },
});
