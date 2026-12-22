import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/reset-password")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Set a new password | Bentrac Trading Enterprise" },
      { name: "description", content: "Set a new password for the Bentrac administration area." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const navigate = useNavigate();
  const [ready, setReady] = useState<"checking" | "yes" | "no">("checking");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") setReady("yes");
    });
    void supabase.auth.getSession().then(({ data: current }) => {
      setReady((state) => (state === "yes" ? state : current.session ? "yes" : "no"));
    });
    return () => data.subscription.unsubscribe();
  }, []);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    void navigate({ to: "/admin", replace: true });
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-hero px-5 py-14">
      <div className="w-full max-w-md border border-border bg-background p-7 shadow-editorial sm:p-9">
        <p className="eyebrow">Bentrac admin</p>
        <h1 className="mt-3 font-display text-2xl font-semibold tracking-[-0.03em] text-primary">Set a new password</h1>
        {ready === "checking" && <p className="mt-4 text-sm text-muted-foreground">Checking your reset link…</p>}
        {ready === "no" && <><p className="mt-4 text-sm leading-6 text-muted-foreground">This reset link is no longer valid. Request a new one from the sign-in page.</p><Link to="/auth" className="btn-outline mt-6">Back to sign in</Link></>}
        {ready === "yes" && (
          <form onSubmit={handleSubmit} className="mt-6 space-y-5">
            <div><label className="field-label" htmlFor="new-password">New password</label><input id="new-password" type="password" required minLength={10} autoComplete="new-password" className="field" value={password} onChange={(event) => setPassword(event.target.value)} /><p className="mt-2 text-xs text-muted-foreground">Use at least 10 characters.</p></div>
            {error && <p role="alert" className="border-l-2 border-destructive bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}</p>}
            <button type="submit" disabled={busy} className="btn-cta w-full disabled:opacity-60">{busy ? "Saving…" : "Save new password"}<ArrowRight className="h-4 w-4" /></button>
          </form>
        )}
      </div>
    </main>
  );
}
