import { z } from "zod";

const maxStr = (max: number) => z.string().trim().max(max);
const tagArray = z.array(z.string().trim().max(200)).max(50).default([]);
const kvObject = z.record(z.string().trim().max(200), z.string().trim().max(500)).default({});

export const avatarSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  industry: maxStr(100).optional().default(""),
  audience_type: maxStr(100).optional().default(""),
  demographics: kvObject,
  psychographics: kvObject,
  pain_points: tagArray,
  desires: tagArray,
  objections: tagArray,
  buying_triggers: tagArray,
  tone_preferences: kvObject,
  notes: maxStr(2000).optional().default(""),
});

export type AvatarFormData = z.infer<typeof avatarSchema>;

export const defaultAvatarValues: AvatarFormData = {
  name: "",
  industry: "",
  audience_type: "",
  demographics: {},
  psychographics: {},
  pain_points: [],
  desires: [],
  objections: [],
  buying_triggers: [],
  tone_preferences: {},
  notes: "",
};
