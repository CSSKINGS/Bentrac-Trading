import { createServerFn } from "@tanstack/react-start";
import { contactSubmissionSchema, quoteSubmissionSchema } from "./validation";

function referenceFor(id: string) {
  const date = new Date().toISOString().slice(0, 10).replaceAll("-", "");
  return `BTQ-${date}-${id.slice(0, 6).toUpperCase()}`;
}

function assertElapsed(startedAt: number) {
  if (Date.now() - startedAt < 1500 || Date.now() - startedAt > 1000 * 60 * 60 * 4) {
    throw new Error("Please review your details and submit again.");
  }
}

export const submitQuote = createServerFn({ method: "POST" })
  .inputValidator((input) => {
    if (!(input instanceof FormData)) throw new Error("Invalid quotation submission");
    const file = input.get("attachment");
    const parsed = quoteSubmissionSchema.parse({
      fullName: input.get("fullName"),
      organisation: input.get("organisation"),
      email: input.get("email"),
      phone: input.get("phone"),
      deliveryAddress: input.get("deliveryAddress"),
      province: input.get("province"),
      requirements: input.get("requirements") ?? "",
      consent: input.get("consent") === "true",
      trap: input.get("trap") ?? "",
      startedAt: Number(input.get("startedAt")),
      items: JSON.parse(String(input.get("items") ?? "[]")),
    });
    return { ...parsed, attachment: file instanceof File && file.size > 0 ? file : null };
  })
  .handler(async ({ data }) => {
    assertElapsed(data.startedAt);
    if (data.attachment) {
      const allowed = [
        "application/pdf",
        "image/jpeg",
        "image/png",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "application/vnd.ms-excel",
      ];
      if (!allowed.includes(data.attachment.type) || data.attachment.size > 10 * 1024 * 1024) {
        throw new Error("Attachments must be PDF, JPG, PNG or Excel files up to 10 MB.");
      }
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const id = crypto.randomUUID();
    const reference = referenceFor(id);
    let attachmentPath: string | null = null;
    if (data.attachment) {
      const extension =
        data.attachment.name
          .split(".")
          .pop()
          ?.replace(/[^a-zA-Z0-9]/g, "")
          .slice(0, 8) ?? "file";
      attachmentPath = `${id}/requirements.${extension}`;
      const upload = await supabaseAdmin.storage
        .from("quote-attachments")
        .upload(attachmentPath, data.attachment, { contentType: data.attachment.type });
      if (upload.error)
        throw new Error("Your attachment could not be uploaded. Please try again without it.");
    }
    const consentAt = new Date().toISOString();
    const items = data.items.map((item) => ({
      product_id: item.productId,
      product_name: item.name,
      product_code: item.code,
      quantity: item.quantity,
    }));
    const { error } = await supabaseAdmin.rpc("save_quote_request", {
      _quote: {
        id,
        reference,
        full_name: data.fullName,
        organisation: data.organisation,
        email: data.email,
        phone: data.phone,
        delivery_address: data.deliveryAddress,
        province: data.province,
        additional_requirements: data.requirements,
        attachment_path: attachmentPath,
        attachment_name: data.attachment?.name ?? "",
        consent_at: consentAt,
      },
      _items: items,
    });
    if (error) {
      if (attachmentPath)
        await supabaseAdmin.storage.from("quote-attachments").remove([attachmentPath]);
      throw new Error("Your quotation request could not be saved. Please try again.");
    }
    const { startFormNotification } = await import("./form-notifications.server");
    await startFormNotification(id);
    return { reference };
  });

export const submitContact = createServerFn({ method: "POST" })
  .inputValidator((input) => contactSubmissionSchema.parse(input))
  .handler(async ({ data }) => {
    assertElapsed(data.startedAt);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const id = crypto.randomUUID();
    const consentAt = new Date().toISOString();
    const { error } = await supabaseAdmin.rpc("save_contact_request", { _contact: {
      id,
      name: data.name,
      organisation: data.organisation,
      email: data.email,
      phone: data.phone,
      message: data.message,
      consent_at: consentAt,
    } });
    if (error) throw new Error("Your enquiry could not be saved. Please try again.");
    const { startFormNotification } = await import("./form-notifications.server");
    await startFormNotification(id);
    return { ok: true };
  });
