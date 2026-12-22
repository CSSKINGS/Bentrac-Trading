import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { inviteBusinessAdmin, updateDisplayName } from "@/lib/admin.functions";
import { listPendingNotifications, retryFormNotification } from "@/lib/form-notifications.functions";
import { PageHeader } from "@/components/admin/ui";

export const Route = createFileRoute("/_authenticated/admin/account")({
  staticData: { sitemap: false }, component: AccountPage });
function AccountPage() {
  const { displayName, user } = Route.useRouteContext();
  const [name, setName] = useState(displayName);
  const queryClient = useQueryClient();
  const listNotifications = useServerFn(listPendingNotifications);
  const retryNotification = useServerFn(retryFormNotification);
  const notifications = useQuery({ queryKey: ["admin", "notifications"], queryFn: () => listNotifications() });
  const resend = useMutation({ mutationFn: (id: string) => retryNotification({ data: { id } }), onSuccess: async ({ status }) => { toast[status === "sent" ? "success" : "error"](status === "sent" ? "Notification accepted for delivery" : "Notification not sent. Check email settings."); await queryClient.invalidateQueries({ queryKey: ["admin", "notifications"] }); }, onError: async () => { toast.error("Delivery failed. The notification is still saved for another retry."); await queryClient.invalidateQueries({ queryKey: ["admin", "notifications"] }); } });
  const save = useServerFn(updateDisplayName);
  const invite = useServerFn(inviteBusinessAdmin);
  const mutation = useMutation({ mutationFn: () => save({ data: { displayName: name } }), onSuccess: async () => { toast.success("Display name saved"); await queryClient.invalidateQueries({ queryKey: ["admin"] }); }, onError: (error) => toast.error(error.message) });
  const invitation = useMutation({ mutationFn: () => invite({ data: { origin: window.location.origin } }), onSuccess: () => toast.success("Administrator invitation sent to info@bentractrading.co.za"), onError: (error) => toast.error(error.message) });
  return <><PageHeader eyebrow="Profile" title="My account" body="Your display name is private to your administrator account." /><form className="admin-panel mt-6 max-w-xl" onSubmit={(event) => { event.preventDefault(); mutation.mutate(); }}><p className="mb-5 text-sm text-muted-foreground">{user.email}</p><label htmlFor="display-name" className="admin-label">Display name</label><input id="display-name" className="admin-field" required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} /><button className="admin-btn-primary mt-5" disabled={mutation.isPending}>{mutation.isPending ? "Saving…" : "Save display name"}</button></form><section className="admin-panel mt-6 max-w-xl"><h2 className="font-display text-lg font-semibold text-primary">Business administrator</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">Invite the approved business account, info@bentractrading.co.za. Only existing administrators can send this invitation.</p><button type="button" className="admin-btn mt-5" disabled={invitation.isPending || invitation.isSuccess} onClick={() => invitation.mutate()}>{invitation.isPending ? "Sending…" : "Invite business administrator"}</button></section><section className="admin-panel mt-6 max-w-xl"><h2 className="font-display text-lg font-semibold text-primary">Form email notifications</h2><p className="mt-2 text-sm text-muted-foreground">Latest 50 unsent notifications. Details remain saved when email delivery fails.</p>{notifications.isPending && <p className="mt-4">Loading notifications…</p>}{notifications.isError && <p role="alert" className="mt-4">Notifications could not be loaded.</p>}{notifications.data?.length === 0 && <p className="mt-4 text-sm">No unsent notifications.</p>}{notifications.data?.map((notification) => <div key={notification.id} className="mt-4 border-t border-border pt-4"><p className="text-sm font-medium">{notification.template === "quote-notification" ? "Quotation" : "Enquiry"} — {notification.status}</p><p className="mt-1 text-xs text-muted-foreground">{new Date(notification.created_at).toLocaleString()}</p><p className="mt-2 text-sm text-muted-foreground">{notification.last_error ?? "Awaiting automatic delivery."}</p><button type="button" className="admin-btn mt-3" disabled={resend.isPending || notification.status === "suppressed"} onClick={() => resend.mutate(notification.id)}>Retry notification</button></div>)}</section></>;
}
