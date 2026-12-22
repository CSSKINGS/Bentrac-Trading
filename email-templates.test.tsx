import * as React from "react";
import { render } from "@react-email/render";
import { describe, expect, it } from "vitest";
import { template as contactTemplate } from "@/lib/email-templates/contact-notification";
import { template as quoteTemplate } from "@/lib/email-templates/quote-notification";

describe("business form notification emails", () => {
  it("includes every contact form field and uses the fixed business inbox", async () => {
    const values = {
      name: "Contact Test Name",
      organisation: "Contact Test Organisation",
      email: "contact@example.test",
      phone: "+27 82 111 2222",
      message: "A complete contact message with a specific requirement.",
      consentAt: "2026-12-18T08:15:00.000Z",
    };
    const output = await render(React.createElement(contactTemplate.component, values), {
      plainText: true,
    });

    expect(contactTemplate.to).toBe("info@bentractrading.co.za");
    for (const value of Object.values(values)) expect(output).toContain(value);
  });

  it("includes every quotation field, item, quantity and attachment detail", async () => {
    const values = {
      reference: "BTQ-20261218-TEST01",
      fullName: "Quote Test Name",
      organisation: "Quote Test Organisation",
      email: "quote@example.test",
      phone: "+27 82 333 4444",
      deliveryAddress: "123 Test Delivery Road, Test Town",
      province: "Mpumalanga",
      requirements: "Deliver in two separate labelled boxes.",
      consentAt: "2026-12-18T08:30:00.000Z",
      attachmentName: "complete-requirements.pdf",
      items: [
        { name: "Test A4 Paper", code: "TEST-A4-80", quantity: 25 },
        { name: "Test Whiteboard Marker", code: null, quantity: 12 },
      ],
    };
    const output = await render(React.createElement(quoteTemplate.component, values), {
      plainText: true,
    });

    expect(quoteTemplate.to).toBe("info@bentractrading.co.za");
    for (const [key, value] of Object.entries(values)) {
      if (key === "items") continue;
      expect(output).toContain(value);
    }
    for (const item of values.items) {
      expect(output).toContain(item.name);
      expect(output).toContain(`Qty ${item.quantity}`);
      if (item.code) expect(output).toContain(item.code);
    }
  });
});
