import { render, screen, cleanup } from "@testing-library/react";
import { createElement, type ComponentType } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
const auth = vi.hoisted(() => ({ getSession: vi.fn(), onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth } }));
vi.mock("@tanstack/react-router", () => ({ createFileRoute: () => (options: unknown) => ({ options }), Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>, useNavigate: () => vi.fn() }));
import { Route } from "@/routes/reset-password";
afterEach(cleanup);
describe("password setup after an invitation", () => {
  it("allows an authenticated administrator to set a password after the consumed invitation fragment disappears", async () => {
    window.location.hash = "";
    auth.getSession.mockResolvedValue({ data: { session: { user: { id: "invited-administrator" } } } });
    render(createElement(Route.options.component as ComponentType));
    expect(await screen.findByLabelText("New password")).toBeVisible();
  });
  it("rejects a password page without an authenticated session", async () => {
    auth.getSession.mockResolvedValue({ data: { session: null } });
    render(createElement(Route.options.component as ComponentType));
    expect(await screen.findByText(/This reset link is no longer valid/)).toBeVisible();
    expect(screen.queryByLabelText("New password")).not.toBeInTheDocument();
  });
});
