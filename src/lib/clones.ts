// A voice cloned from a recording, as the browser asks for one and the server checks it: the
// person's consent on file, the recordings, whether ElevenLabs removes their background noise, and
// the name the voice has in ElevenLabs. And the account's voice slots, as the clone form says them.
import { failure, success, type Result } from "./result";

/** The longest name a voice is given in ElevenLabs. */
export const VOICE_NAME_LENGTH = 100;

/** The most recordings one clone is made from. */
export const RECORDINGS_MAX = 5;

/** The largest one recording is, in bytes: 10 MB, as ElevenLabs takes them. */
export const RECORDING_BYTES = 10_000_000;

/** The kinds of file the browser offers to pick a recording from. */
export const RECORDING_ACCEPT = "audio/*";

/** What a person is told when they've picked more recordings than one clone is made from. */
export const TOO_MANY_RECORDINGS = `A voice is cloned from at most ${RECORDINGS_MAX} recordings.`;

/** A file's size in megabytes, to one decimal: "0.4 MB". */
export const megabytes = (bytes: number): string => `${(bytes / 1_000_000).toFixed(1)} MB`;

/** A picked recording, or why it can't be one. */
export function asRecording(name: string, bytes: number): Result<null> {
  if (bytes === 0) return failure(`${name} is empty.`);
  if (bytes > RECORDING_BYTES) {
    return failure(`${name} is ${megabytes(bytes)}. A recording is at most 10 MB.`);
  }
  return success(null);
}

/** What the voice is called in ElevenLabs unless it's renamed: the person, then the client. */
export const cloneName = (person: string, client: string): string =>
  `${person.trim()} (${client.trim()})`.slice(0, VOICE_NAME_LENGTH);

/** What the voice's description in ElevenLabs says of it. */
export const CLONE_DESCRIPTION =
  "Cloned in Campaign Companion from a recording, with the person's consent on file.";

/** The agency's ElevenLabs plan and its voice slots, as ElevenLabs says them. */
export type Slots = {
  /** ElevenLabs' name for the plan: "creator", "pro". */
  tier: string;
  /** How many voices beyond ElevenLabs' own the plan holds. */
  limit: number;
  /** How many it holds now, when ElevenLabs says. */
  used: number | null;
  /** Whether the plan clones voices from recordings at all. */
  canClone: boolean;
};

/** A plan's name as people say it: "creator" is "Creator", "growing_business" "Growing business". */
export function planName(tier: string): string {
  const words = tier.replaceAll("_", " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Whether a clone can start on this plan: it clones voices, and has a slot left for one. */
export const slotFree = (slots: Slots): boolean =>
  slots.canClone && (slots.used === null || slots.used < slots.limit);

/** What the clone form says of the plan's slots: "12 of 30 voice slots used on the Creator plan." */
export function slotsLine(slots: Slots): string {
  const plan = planName(slots.tier);
  if (!slots.canClone) return `The ${plan} plan doesn't clone voices.`;
  if (slots.used === null) return `The ${plan} plan holds ${slots.limit} voices.`;
  const line = `${slots.used} of ${slots.limit} voice slots used on the ${plan} plan.`;
  return slotFree(slots) ? line : `${line} Remove a voice in ElevenLabs to clone another.`;
}

/** A clone as the browser asks for it. */
export type CloneAsk = {
  /** The name the voice is given in ElevenLabs. */
  name: string;
  removeNoise: boolean;
  recordings: File[];
};

/**
 * A clone as the browser sends it: a form, as files travel in one. It says the person's consent
 * is on file, which only a ticked box lets the form send.
 */
export function cloneForm(ask: CloneAsk): FormData {
  const form = new FormData();
  form.set("consent", "on file");
  form.set("name", ask.name);
  form.set("removeNoise", ask.removeNoise ? "yes" : "no");
  for (const recording of ask.recordings) form.append("recording", recording);
  return form;
}
