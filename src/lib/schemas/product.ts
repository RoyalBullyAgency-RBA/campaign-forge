import { z } from "zod";

const tagArray = z.array(z.string().trim().max(200)).max(50).default([]);

export const productSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  category: z.string().trim().max(100).optional().default(""),
  description: z.string().trim().min(1, "Description is required").max(5000),
  key_features: tagArray,
  benefits: tagArray,
  pricing: z.string().trim().max(500).optional().default(""),
  usp: z.string().trim().max(500).optional().default(""),
  offer_details: z.string().trim().max(2000).optional().default(""),
  brand_voice: z.string().trim().max(500).optional().default(""),
  call_to_action: z.string().trim().max(200).optional().default(""),
  notes: z.string().trim().max(100000).optional().default(""),
});

export type ProductFormData = z.infer<typeof productSchema>;

export const defaultProductValues: ProductFormData = {
  name: "",
  category: "",
  description: "",
  key_features: [],
  benefits: [],
  pricing: "",
  usp: "",
  offer_details: "",
  brand_voice: "",
  call_to_action: "",
  notes: "",
};
