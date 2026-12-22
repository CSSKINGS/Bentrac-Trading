import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ send: vi.fn(), from: vi.fn(), update: vi.fn(), single: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: mocks.from } }));
vi.mock("@/lib/email-templates/send-email", () => ({ sendTemplateEmail: mocks.send }));
import { deliverFormNotification } from "@/lib/form-notifications.server";
const id = "bc9bdfec-26d5-420b-b75e-046d078b278b";
let record: { status: string; attempts: number; template: string; reply_to: string; payload: Record<string, unknown> };
beforeEach(() => {
  vi.clearAllMocks();
  record = { status: "pending", attempts: 0, template: "contact-notification", reply_to: "visitor@example.test", payload: { name: "Test visitor", message: "Keep every submitted detail" } };
  const chain = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), neq: vi.fn().mockReturnThis(), single: mocks.single, update: mocks.update, error: null };
  mocks.from.mockReturnValue(chain);
  mocks.single.mockImplementation(async () => ({ data: { ...record }, error: null }));
  mocks.update.mockImplementation((change) => { Object.assign(record, change); return chain; });
});
describe("durable form notifications", () => {
  it("keeps all submitted details after failure and resends the same logical email", async () => {
    mocks.send.mockRejectedValueOnce(new Error("Temporary delivery outage")).mockResolvedValueOnce({ sent: true });
    await expect(deliverFormNotification(id)).rejects.toThrow("Temporary delivery outage");
    expect(record.payload).toEqual({ name: "Test visitor", message: "Keep every submitted detail" });
    expect(record.status).toBe("pending");
    expect(record.attempts).toBe(1);
    await expect(deliverFormNotification(id)).resolves.toBe("sent");
    expect(mocks.send.mock.calls[0]?.[2].idempotencyKey).toBe(`contact-notification-${id}`);
    expect(mocks.send.mock.calls[1]?.[2].idempotencyKey).toBe(`contact-notification-${id}`);
    expect(mocks.send).toHaveBeenLastCalledWith("contact-notification", "info@bentractrading.co.za", expect.objectContaining({ templateData: record.payload, replyTo: "visitor@example.test" }));
  });
  it("never sends a completed notification twice", async () => {
    record.status = "sent";
    await expect(deliverFormNotification(id)).resolves.toBe("sent");
    expect(mocks.send).not.toHaveBeenCalled();
  });
  it("does not disguise suppression as successful delivery", async () => {
    mocks.send.mockResolvedValue({ sent: false, reason: "recipient_suppressed" });
    await expect(deliverFormNotification(id)).resolves.toBe("suppressed");
    expect(record.status).toBe("suppressed");
  });
});
