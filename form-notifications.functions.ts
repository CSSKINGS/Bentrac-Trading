import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireAdmin } from "./admin-middleware";

export const listPendingNotifications = createServerFn({ method: "GET" }).middleware([requireAdmin]).handler(async ({ context }) => {
  const { data, error } = await context.supabase.from("form_notifications").select("id,template,status,created_at,last_error").neq("status", "sent").order("created_at", { ascending: false }).order("id").limit(50);
  if (error) throw error;
  return data;
});

export const retryFormNotification = createServerFn({ method: "POST" }).middleware([requireAdmin]).inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input)).handler(async ({ data }) => {
  const { deliverFormNotification } = await import("./form-notifications.server");
  return { status: await deliverFormNotification(data.id) };
});
