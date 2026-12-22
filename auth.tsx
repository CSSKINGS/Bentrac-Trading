import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowRight, MailCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/auth")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Admin sign in | Bentrac Trading Enterprise" },
      { name: "description", content: "Sign in to the Bentrac Trading Enterprise administration area." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: AuthPage,
});

type Mode = "signin" | "forgot";

function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session) void navigate({ to: "/admin", replace: true });
    });
  }, [navigate]);

  function switchMode(next: Mode) {
    setMode(next);
    setError("");
    setNotice("");
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (mode === "signin") {
        const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
        if (signInError) throw new Error(signInError.message === "Email not confirmed" ? "Please confirm your email address first, using the link we sent you." : "The email address or password is incorrect.");
        void navigate({ to: "/admin", replace: true });
      } else if (mode === "forgot") {
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` });
        if (resetError) throw new Error("The reset email could not be sent. Please try again shortly.");
        setNotice("If that address has an account, a password reset link is on its way.");

      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const titles: Record<Mode, { title: string; body: string; action: string }> = {
    signin: { title: "Sign in to the admin area", body: "Manage products, quotation requests and catalogue imports.", action: "Sign in" },
    forgot: { title: "Reset your password", body: "Enter your administrator email address and we’ll send a reset link.", action: "Send reset link" },
  };
  const copy = titles[mode];

  return (
    <main className="grid min-h-screen lg:grid-cols-[0.9fr_1.1fr]">
      <section className="relative hidden bg-navy p-12 text-ink-foreground lg:flex lg:flex-col lg:justify-between">
        <div>
          <p className="font-display text-xl font-bold tracking-[0.13em]">BENTRAC</p>
          <p className="mt-1 text-[0.6rem] font-semibold uppercase tracking-[0.2em] text-ink-muted">Trading Enterprise</p>
        </div>
        <div>
          <span className="block h-1 w-14 bg-destructive" />
          <h2 className="mt-6 max-w-md font-display text-4xl font-semibold leading-tight tracking-[-0.04em]">The supply desk behind every quotation.</h2>
          <p className="mt-5 max-w-sm text-sm leading-7 text-ink-muted">Private workspace for the Bentrac team. Customer details are visible to authorised administrators only.</p>
        </div>
        <Link to="/" className="text-sm text-ink-muted hover:text-ink-foreground">← Back to website</Link>
      </section>
      <section className="flex items-center justify-center bg-hero px-5 py-14">
        <div className="w-full max-w-md border border-border bg-background p-7 shadow-editorial sm:p-9">
          <p className="eyebrow">Bentrac admin</p>
          <h1 className="mt-3 font-display text-2xl font-semibold tracking-[-0.03em] text-primary">{copy.title}</h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">{copy.body}</p>
          {notice ? (
            <div className="mt-7 flex gap-3 border-l-2 border-success bg-success/10 p-4 text-sm leading-6" role="status"><MailCheck className="mt-0.5 h-5 w-5 shrink-0 text-success" /><p>{notice}</p></div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-7 space-y-5">
              <div><label className="field-label" htmlFor="auth-email">Email address</label><input id="auth-email" type="email" required autoComplete="email" className="field" value={email} onChange={(event) => setEmail(event.target.value)} /></div>
              {mode !== "forgot" && (
                <div><label className="field-label" htmlFor="auth-password">Password</label><input id="auth-password" type="password" required minLength={6} autoComplete="current-password" className="field" value={password} onChange={(event) => setPassword(event.target.value)} /></div>
              )}
              {error && <p role="alert" className="border-l-2 border-destructive bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}</p>}
              <button type="submit" disabled={busy} className="btn-cta w-full disabled:cursor-not-allowed disabled:opacity-60">{busy ? "Please wait…" : copy.action}<ArrowRight className="h-4 w-4" /></button>
            </form>
          )}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5 text-sm">
            {mode === "signin" ? <button type="button" onClick={() => switchMode("forgot")} className="font-semibold text-primary hover:underline">Forgot your password?</button> : <button type="button" onClick={() => switchMode("signin")} className="font-semibold text-primary hover:underline">Back to sign in</button>}

          </div>
          <p className="mt-5 text-xs leading-5 text-muted-foreground">Access is by invitation only. There is no public administrator registration.</p>
          <Link to="/" className="mt-6 block text-xs text-muted-foreground hover:text-primary lg:hidden">← Back to website</Link>
        </div>
      </section>
    </main>
  );
}
