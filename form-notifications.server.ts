import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { sendTemplateEmail } from "./email-templates/send-email";

export async function deliverFormNotification(id: string) {
  const { data: record, error } = await supabaseAdmin.from("form_notifications").select("*").eq("id", id).single();
  if (error) throw error;
  if (record.status === "sent" || record.status === "suppressed") return record.status;
  try {
    const result = await sendTemplateEmail(record.template, "info@bentractrading.co.za", {
      templateData: record.payload as Record<string, unknown>,
      replyTo: record.reply_to,
      idempotencyKey: `${record.template}-${id}`,
    });
    const status = result.sent ? "sent" : result.reason === "recipient_suppressed" ? "suppressed" : "pending";
    const saved = await supabaseAdmin.from("form_notifications").update({ status, attempts: record.attempts + 1, sent_at: result.sent ? new Date().toISOString() : null, last_error: status === "suppressed" ? "Recipient is suppressed. Check email delivery settings." : null }).eq("id", id);
    if (saved.error) throw saved.error;
    return status;
  } catch (error) {
    // Never erase the payload. The workflow can retry, or an administrator can resend it.
    await supabaseAdmin.from("form_notifications").update({ attempts: record.attempts + 1, last_error: "Email delivery failed. The saved notification can be retried." }).eq("id", id).neq("status", "sent");
    throw error;
  }
}

export async function startFormNotification(id: string) {
  try {
    const { startRun } = await import("@lovable.dev/workflows-sdk");
    const { formNotification } = await import("./workflows/form-notification");
    await startRun(formNotification, { notificationId: id }, { idempotencyKey: `form-mail:${id}` });
  } catch {
    await supabaseAdmin.from("form_notifications").update({ last_error: "Automatic delivery could not start. An administrator can retry this saved notification." }).eq("id", id).neq("status", "sent");
  }
}
