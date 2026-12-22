import { createWorkflow } from "@lovable.dev/workflows-sdk";
import { z } from "zod";
import { deliverFormNotification } from "../../form-notifications.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export const formNotification = createWorkflow({
  id: "form-notification",
  version: "v1",
  description: "Sends each saved enquiry or quotation to the business inbox and retains failed notifications for administrator retries.",
  input: z.object({ notificationId: z.string().uuid() }),
  output: z.object({ status: z.string() }),
}).handler(async (ctx) => {
  let status = "failed";
  try {
    status = await ctx.step("send-notification", () => deliverFormNotification(ctx.input.notificationId), {
      retry: { maxAttempts: 8, backoff: "exponential", baseMs: 3600000 },
      meta: { title: "Send form notification", description: "Emails every saved form detail to info@bentractrading.co.za. Includes quotation items and attachment names. Skips notifications already sent or suppressed; failed delivery remains available for administrator retries." },
    });
  } catch {
    status = "failed";
  }
  if (status === "failed") {
    await ctx.step("retain-failed-notification", async () => {
      const result = await supabaseAdmin.from("form_notifications").update({ status: "failed", last_error: "Automatic email attempts exhausted. Retry from the administrator account page." }).eq("id", ctx.input.notificationId).neq("status", "sent");
      if (result.error) throw result.error;
    }, { meta: { title: "Retain failed notification", description: "Keeps all submitted details and marks the email for an administrator to retry. Never changes a notification that was already sent.", branches: [{ id: "delivery-failed", description: "All automatic delivery attempts failed" }] } });
  }
  return { status };
});
