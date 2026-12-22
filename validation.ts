import { z } from "zod";
import { provinces } from "./types";

const requiredText = (label: string, max: number) =>
  z.string().trim().min(1, `${label} is required`).max(max, `${label} is too long`);

export const quoteSubmissionSchema = z.object({
  fullName: requiredText("Full name", 100),
  organisation: requiredText("Company or school", 160),
  email: z.string().trim().email("Enter a valid email address").max(255),
  phone: z.string().trim().min(7, "Enter a valid contact number").max(30).regex(/^[+0-9() \-]+$/, "Enter a valid contact number"),
  deliveryAddress: requiredText("Delivery address", 500),
  province: z.enum(provinces),
  requirements: z.string().trim().max(3000).default(""),
  consent: z.literal(true, { error: "POPIA consent is required" }),
  trap: z.string().max(0).default(""),
  startedAt: z.number().int().positive(),
  items: z.array(z.object({
    productId: z.string().uuid(),
    name: requiredText("Product name", 200),
    code: z.string().trim().max(80).nullable(),
    quantity: z.number().int().min(1).max(10000),
  })).max(100),
});

export const contactSubmissionSchema = z.object({
  name: requiredText("Name", 100),
  organisation: z.string().trim().max(160).default(""),
  email: z.string().trim().email("Enter a valid email address").max(255),
  phone: z.string().trim().max(30).regex(/^[+0-9() \-]*$/, "Enter a valid contact number").default(""),
  message: requiredText("Message", 2000),
  consent: z.literal(true, { error: "Consent is required" }),
  trap: z.string().max(0).default(""),
  startedAt: z.number().int().positive(),
});

export type QuoteSubmissionInput = z.infer<typeof quoteSubmissionSchema>;
export type ContactSubmissionInput = z.infer<typeof contactSubmissionSchema>;
