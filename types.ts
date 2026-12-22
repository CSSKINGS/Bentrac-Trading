export type Category = {
  id: string;
  name: string;
  slug: string;
  description: string;
  image_path: string | null;
  sort_order: number;
  seo_title: string;
  seo_description: string;
};

export type Brand = {
  id: string;
  name: string;
  slug: string;
};

export type Product = {
  id: string;
  name: string;
  slug: string;
  code: string | null;
  description: string;
  category_id: string | null;
  category_name: string;
  category_slug: string;
  brand_name: string | null;
  image: string | null;
  image_alt: string;
  images: string[];
  specifications: { id: string; label: string; value: string }[];
  is_demonstrative: boolean;
  is_verified: boolean;
  is_featured: boolean;
  is_published: boolean;
  is_archived: boolean;
  price: number | null;
  price_visible: boolean;
  subcategory: string;
  pack_size: string;
  unit_of_measure: string;
  model_number: string;
  seo_title: string;
  seo_description: string;
  updated_at?: string;
};

export type QuoteBasketItem = {
  productId: string;
  slug: string;
  name: string;
  category: string;
  image: string | null;
  quantity: number;
};

export type QuoteStatus =
  | "New"
  | "Under Review"
  | "Quotation Prepared"
  | "Quotation Sent"
  | "Accepted"
  | "Declined"
  | "Completed";

export const quoteStatuses: QuoteStatus[] = [
  "New",
  "Under Review",
  "Quotation Prepared",
  "Quotation Sent",
  "Accepted",
  "Declined",
  "Completed",
];

export const provinces = [
  "Eastern Cape",
  "Free State",
  "Gauteng",
  "KwaZulu-Natal",
  "Limpopo",
  "Mpumalanga",
  "Northern Cape",
  "North West",
  "Western Cape",
] as const;
