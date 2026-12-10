// A voice in the agency's ElevenLabs account, as the app shows one: its name, what kind it is, a
// line about how it sounds, where ElevenLabs keeps its preview, and whether ElevenLabs must verify
// it before it can be used. Finding one in the account's list, by words in it and by its kind.

/** What kind a voice is, by how it came to be in the account. */
export const VOICE_KINDS = ["cloned", "default", "designed", "library"] as const;
export type VoiceKind = (typeof VOICE_KINDS)[number];

export const KIND_LABEL: Record<VoiceKind, string> = {
  cloned: "Cloned",
  default: "Default",
  designed: "Designed",
  library: "From library",
};

/**
 * A voice's kind from ElevenLabs' `category`: a clone is Cloned, its own stock voices are Default,
 * one designed from a description is Designed, and any other was added from its Voice Library.
 */
export function kindOf(category: string): VoiceKind {
  switch (category) {
    case "cloned":
      return "cloned";
    case "premade":
      return "default";
    case "generated":
      return "designed";
    default:
      return "library";
  }
}

/** A voice as the app shows it. */
export type Voice = {
  /** ElevenLabs' id for it. */
  id: string;
  name: string;
  kind: VoiceKind;
  /** How it sounds, in a line: "Southern US, male, old. Added from the Voice Library". */
  about: string;
  /** ElevenLabs' own recording of it, which costs nothing to play, or null when it has none. */
  preview: string | null;
  /** Whether ElevenLabs wants to verify it, as it may a clone, before anything is read in it. */
  needsVerification: boolean;
};

/**
 * What Preview says it does, as its tooltip: plays ElevenLabs' own preview when the voice is known
 * to have one, which is free, or reads a line in it, which uses credits. A voice the page knows only
 * by its id, as a person's saved voice is, may have either.
 */
export function previewTitle(preview: string | null | undefined): string {
  if (typeof preview === "string") return "ElevenLabs' own preview of this voice. Free.";
  if (preview === null) {
    return "ElevenLabs has no preview of this voice yet, so this reads a line in it. Uses a few credits.";
  }
  return "Plays ElevenLabs' own preview of this voice, which is free, or reads a line in it if it has none, which uses a few credits.";
}

/**
 * A line about how a voice sounds, from its accent, gender and age as ElevenLabs labels them
 * ("middle_aged" is "middle aged"), and its description.
 */
export function aboutOf(labels: Record<string, string>, description: string | null): string {
  const heard = [labels["accent"], labels["gender"], labels["age"]]
    .flatMap((label) => (label ? [label.replaceAll("_", " ").trim()] : []))
    .filter((label) => label !== "")
    .join(", ");
  const said = heard.charAt(0).toUpperCase() + heard.slice(1);
  const described = description?.trim() ?? "";
  return [said, described].filter((part) => part !== "").join(". ");
}

/** Which voices the list shows: those of one kind, or every one. */
export type KindFilter = VoiceKind | "all";

/** The voices whose name or line holds every word searched for, of the kind picked, in order. */
export function voicesFound(voices: Voice[], search: string, kind: KindFilter): Voice[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  return voices.filter((voice) => {
    if (kind !== "all" && voice.kind !== kind) return false;
    const text = `${voice.name} ${voice.about} ${KIND_LABEL[voice.kind]}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

/** What Preview reads in a voice ElevenLabs has no preview of, such as a clone just made. */
export const SAMPLE_LINE = "Hello! This is how this voice sounds.";
