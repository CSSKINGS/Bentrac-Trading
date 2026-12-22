import { describe, expect, it } from "vitest";
import { quoteSubmissionSchema } from "./validation";

const validQuote = {
  fullName: "Test Customer",
  organisation: "Test School",
  email: "customer@example.co.za",
  phone: "+27 82 555 0100",
  deliveryAddress: "10 Test Street, Bushbuckridge",
  province: "Mpumalanga",
  requirements: "",
  consent: true,
  trap: "",
  startedAt: Date.now(),
  items: [],
} as const;

describe("quotation validation", () => {
  it("requires explicit POPIA consent", () => {
    expect(quoteSubmissionSchema.safeParse({ ...validQuote, consent: false }).success).toBe(false);
  });

  it("rejects quantities outside the supported range", () => {
    const item = { productId: crypto.randomUUID(), name: "Paper", code: null, quantity: 0 };
    expect(quoteSubmissionSchema.safeParse({ ...validQuote, items: [item] }).success).toBe(false);
  });

  it("accepts a valid enquiry without selected products", () => {
    expect(quoteSubmissionSchema.safeParse(validQuote).success).toBe(true);
  });
});
