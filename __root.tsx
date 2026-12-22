import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Outlet, Link, createRootRouteWithContext, useRouter, useRouterState, HeadContent, Scripts, ScriptOnce, type ErrorComponentProps } from "@tanstack/react-router";
import { useEffect, useRef, type ReactNode } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/sonner";
import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { settingsOptions } from "@/lib/site-queries";
import { parseBusiness } from "@/lib/site";
import { motionBootScript, startReveal } from "@/lib/motion";
import { QuoteBasketProvider } from "@/lib/quote-basket";
import { Header } from "@/components/site/header";
import { Footer } from "@/components/site/footer";
import { WhatsAppButton } from "@/components/site/whatsapp-button";

const barePrefixes = ["/admin", "/auth", "/reset-password", "/no-access"];
const isBarePath = (pathname: string) => barePrefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));

function NotFoundComponent() {
  return (
    <div className="flex min-h-[70vh] items-center justify-center bg-hero px-5 py-20">
      <div className="max-w-xl text-center">
        <p className="eyebrow">Error 404</p>
        <h1 className="mt-5 font-display text-fluid-h1 font-semibold tracking-[-0.05em] text-primary">This page is out of stock.</h1>
        <p className="mt-5 leading-7 text-muted-foreground">The page you requested could not be found. Our catalogue and quotation desk are still ready to help.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3"><Link to="/" className="btn-cta">Return home</Link><Link to="/products" search={{ q: "", category: "", brand: "", sort: "featured", page: 1 }} className="btn-outline">Explore products</Link></div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => { reportLovableError(error, { boundary: "tanstack_root_error_component" }); }, [error]);
  return (
    <div className="flex min-h-[70vh] items-center justify-center bg-background px-5 py-20">
      <div className="max-w-lg text-center"><p className="eyebrow">Something went wrong</p><h1 className="mt-4 font-display text-3xl font-semibold text-primary">This page didn’t load</h1><p className="mt-4 text-sm leading-6 text-muted-foreground">Please try again, or return to the homepage to continue browsing.</p><div className="mt-7 flex justify-center gap-3"><button onClick={() => { void router.invalidate(); reset(); }} className="btn-cta">Try again</button><Link to="/" className="btn-outline">Go home</Link></div></div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  staticData: { sitemap: false },
  loader: ({ context }) => context.queryClient.ensureQueryData(settingsOptions()),
  head: ({ loaderData }) => {
    const seo = (loaderData?.content["seo"] ?? {}) as { title?: string; description?: string };
    const title = seo.title ?? "Bentrac Trading Enterprise | Office, School & Cleaning Supplies";
    const description = seo.description ?? "Reliable stationery, office, school and cleaning supply solutions from Bushbuckridge, Mpumalanga, delivered across South Africa.";
    const business = parseBusiness(loaderData?.content["business"]);
    return {
      meta: [
        { charSet: "utf-8" }, { name: "viewport", content: "width=device-width, initial-scale=1" },
        { title }, { name: "description", content: description }, { name: "author", content: "Bentrac Trading Enterprise" },
        { property: "og:title", content: title }, { property: "og:description", content: description }, { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "theme-color", content: "#0B1F4D" },
        ...(business.googleVerification ? [{ name: "google-site-verification", content: business.googleVerification }] : []),
        ...(business.bingVerification ? [{ name: "msvalidate.01", content: business.bingVerification }] : []),
      ],
      links: [
        { rel: "stylesheet", href: appCss },
        { rel: "preload", href: "/fonts/manrope-latin-variable.woff2", as: "font", type: "font/woff2", crossOrigin: "anonymous" },
        { rel: "preload", href: "/fonts/inter-latin-variable.woff2", as: "font", type: "font/woff2", crossOrigin: "anonymous" },
        { rel: "icon", href: "/favicon.png", type: "image/png" },
      ],
    };
  },
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return <html lang="en-ZA" suppressHydrationWarning><head><HeadContent /></head><body><ScriptOnce children={motionBootScript} />{children}<Scripts /></body></html>;
}

function PublicShell() {
  const { data } = useSuspenseQuery(settingsOptions());
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const loading = useRouterState({ select: (state) => state.status === "pending" });
  const previousPath = useRef(pathname);
  const pageTransition = previousPath.current !== pathname;
  useEffect(() => { previousPath.current = pathname; }, [pathname]);
  useEffect(() => startReveal(), []);
  if (isBarePath(pathname)) return <Outlet />;
  const business = parseBusiness(data.content["business"]);
  return (
    <>
      {loading && <div className="route-progress" role="progressbar" aria-label="Loading page" />}
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:bg-background focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:text-primary">Skip to content</a>
      <Header categories={data.categories} /><main id="main-content" key={pathname} className={pageTransition ? "page-enter" : undefined}><Outlet /></main><Footer categories={data.categories} content={data.content} business={business} /><WhatsAppButton business={business} />
    </>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();
  const needsAuth = useRouterState({ select: (state) => isBarePath(state.location.pathname) });
  // Sign-in code is only fetched on the admin and sign-in pages, so visitors browsing the catalogue never download it.
  useEffect(() => {
    if (!needsAuth) return;
    let cancelled = false;
    let unsubscribe = () => {};
    void import("@/integrations/supabase/client").then(({ supabase }) => {
      if (cancelled) return;
      const { data } = supabase.auth.onAuthStateChange((event) => {
        if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
        void router.invalidate();
        if (event !== "SIGNED_OUT") void queryClient.invalidateQueries({ queryKey: ["admin"] });
      });
      unsubscribe = () => data.subscription.unsubscribe();
    });
    return () => { cancelled = true; unsubscribe(); };
  }, [router, queryClient, needsAuth]);
  return <QueryClientProvider client={queryClient}><QuoteBasketProvider><PublicShell /><Toaster /></QuoteBasketProvider></QueryClientProvider>;
}
