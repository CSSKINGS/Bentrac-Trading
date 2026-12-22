import { createMiddleware } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { highestRole, type StaffRole } from "./admin-rules";

// Every admin server function re-checks the caller's role in the database; the page guard and hidden buttons are not a security boundary.
function roleGate(allowed: StaffRole[]) {
  return createMiddleware({ type: "function" })
    .middleware([requireSupabaseAuth])
    .server(async ({ next, context }) => {
      const { data, error } = await context.supabase.from("user_roles").select("role").eq("user_id", context.userId);
      if (error) throw new Error("Your access could not be checked. Please try again.");
      const role = highestRole((data ?? []).map((row) => row.role));
      if (!role || !allowed.includes(role)) throw new Error("Forbidden: your role does not allow this.");
      return next({ context: { role } });
    });
}

export const requireAdmin = roleGate(["admin"]);
export const requireManager = roleGate(["admin", "editor"]);
export const requireStaff = roleGate(["admin", "editor", "viewer"]);
