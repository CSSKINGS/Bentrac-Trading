import { createFileRoute, Link, Outlet, redirect, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { can, roleLabels, type Permission } from "@/lib/admin-rules";
import { supabase } from "@/integrations/supabase/client";
import { getAdminStatus } from "@/lib/admin.functions";
import { queryKeys } from "@/lib/query-keys";

export const Route = createFileRoute("/_authenticated/admin")({
  staticData: { sitemap: false },
  beforeLoad: async ({ context }) => {
    const status = await context.queryClient.fetchQuery({
      queryKey: queryKeys.adminStatus(context.user.id),
      queryFn: () => getAdminStatus(),
      staleTime: 60_000,
    });
    if (!status.role) throw redirect({ to: "/no-access" });
    return { displayName: status.displayName, role: status.role };
  },
  head: () => ({ meta: [{ title: "Admin | Bentrac Trading Enterprise" }, { name: "robots", content: "noindex, nofollow" }] }),
  component: AdminLayout,
});

// The menu only hides what a role cannot use; every server function checks the role again.
const nav: readonly { to: "/admin" | "/admin/products" | "/admin/suppliers" | "/admin/categories" | "/admin/gallery" | "/admin/seo" | "/admin/quotes" | "/admin/enquiries" | "/admin/imports" | "/admin/account"; label: string; exact: boolean; needs: Permission }[] = [
  { to: "/admin", label: "Dashboard", exact: true, needs: "viewProducts" },
  { to: "/admin/products", label: "Products", exact: false, needs: "viewProducts" },
  { to: "/admin/categories", label: "Category pictures", exact: false, needs: "manageCategories" },
  { to: "/admin/gallery", label: "About Us gallery", exact: false, needs: "manageGallery" },
  { to: "/admin/seo", label: "Search & business details", exact: false, needs: "manageSeo" },
  { to: "/admin/suppliers", label: "Suppliers", exact: false, needs: "suppliers" },
  { to: "/admin/imports", label: "CSV imports", exact: false, needs: "addProducts" },
  { to: "/admin/quotes", label: "Quotations", exact: false, needs: "customerRequests" },
  { to: "/admin/enquiries", label: "Enquiries", exact: false, needs: "customerRequests" },
  { to: "/admin/account", label: "My account", exact: false, needs: "viewProducts" },
];

function AdminLayout() {
  const { user, displayName, role } = Route.useRouteContext();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    void navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="min-h-screen bg-mist lg:grid lg:grid-cols-[16rem_minmax(0,1fr)]">
      <aside className="bg-navy text-ink-foreground lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col">
        <div className="flex items-center justify-between gap-4 px-5 py-4 lg:block lg:px-6 lg:py-7">
          <div>
            <p className="font-display text-base font-bold tracking-[0.13em]">BENTRAC</p>
            <p className="mt-1 text-[0.6rem] font-semibold uppercase tracking-[0.2em] text-ink-muted">Admin</p>
          </div>
          <button type="button" onClick={signOut} className="text-xs font-semibold text-ink-muted hover:text-ink-foreground lg:hidden">Sign out</button>
        </div>
        <nav aria-label="Admin" className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-1 lg:flex-col lg:overflow-visible lg:px-3 lg:pb-0">
          {nav.filter((item) => can(role, item.needs)).map((item) => (
            <Link
              key={item.to}
              to={item.to}
              activeOptions={{ exact: item.exact }}
              className="flex shrink-0 items-center gap-3 border-l-2 border-transparent px-3 py-2.5 text-sm font-medium text-ink-muted transition hover:bg-white/5 hover:text-ink-foreground"
              activeProps={{ className: "!border-destructive bg-white/10 !text-ink-foreground" }}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="hidden border-t border-white/10 px-6 py-5 lg:block">
          <p className="mb-1 truncate text-sm font-semibold">{displayName || "Administrator"}</p>
          <p className="truncate text-xs text-ink-muted" title={user.email}>{user.email}</p>
          <p className="mt-1 text-[0.65rem] font-semibold uppercase tracking-[0.14em] text-ink-muted">{roleLabels[role]}</p>
          <div className="mt-3 flex flex-col gap-2 text-sm">
            <Link to="/" className="text-ink-muted hover:text-ink-foreground">View website</Link>
            <button type="button" onClick={signOut} className="text-left text-ink-muted hover:text-ink-foreground">Sign out</button>
          </div>
        </div>
      </aside>
      <main className="min-w-0 px-5 py-8 sm:px-8 lg:px-10 lg:py-10"><div className="mx-auto max-w-6xl"><Outlet /></div></main>
    </div>
  );
}
