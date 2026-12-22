import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { ShieldAlert } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/no-access")({
  staticData: { sitemap: false },
  head: () => ({ meta: [{ title: "No administrator access | Bentrac" }, { name: "robots", content: "noindex, nofollow" }] }),
  component: NoAccessPage,
});

function NoAccessPage() {
  const { user } = Route.useRouteContext();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    void navigate({ to: "/auth", replace: true });
  }
  return (
    <main className="flex min-h-screen items-center justify-center bg-hero px-5 py-16">
      <div className="w-full max-w-md border border-border bg-background p-8 text-center shadow-editorial">
        <ShieldAlert className="mx-auto h-10 w-10 text-destructive" />
        <h1 className="mt-5 font-display text-2xl font-semibold text-primary">No administrator access</h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">{user.email} is signed in, but this account has not been given access to the Bentrac admin area.</p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <button type="button" onClick={signOut} className="admin-btn-primary">Sign out</button>
          <Link to="/" className="admin-btn">Back to website</Link>
        </div>
      </div>
    </main>
  );
}
