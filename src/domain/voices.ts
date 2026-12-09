// Voices from the agency's ElevenLabs account, in the app's own words.

export type VoiceKind = "cloned" | "default" | "designed" | "library";

export const KIND_LABEL: Record<VoiceKind, string> = {
  cloned: "Cloned",
  default: "Default",
  designed: "Designed",
  library: "From library",
};

export type Voice = {
  id: string;
  name: string;
  kind: VoiceKind;
  /** "American, male, middle aged", or "" when ElevenLabs gives no labels. */
  traits: string;
  description: string | null;
  previewUrl: string | null;
  /** Cloned, but ElevenLabs wants it verified before it can be used. */
  needsVerification: boolean;
};

export type Plan = { tier: string; slotsUsed: number; slotLimit: number; canClone: boolean };

/** Why cloning can't start on this plan, or null when it can. */
export function cloneBlocked(plan: Plan): string | null {
  if (!plan.canClone)
    return `The ${plan.tier} plan can't clone voices. Upgrade the ElevenLabs plan to clone.`;
  if (plan.slotsUsed >= plan.slotLimit)
    return "All voice slots are used. Delete a voice in ElevenLabs to free one.";
  return null;
}

export type CloneResult =
  | { kind: "cloned"; voiceId: string }
  | { kind: "needs_verification"; voiceId: string }
  | { kind: "refused"; reason: string };
