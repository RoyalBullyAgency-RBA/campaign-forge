// A prompt for a generated picture: what's typed, with @ mentions of the client's people and
// objects. A mention is a mention only once it's picked from the list, and is kept as a link to the
// person or object, by id, with the name it showed; until then, a half-typed @name is plain text and
// sends no photos. Mentioning someone sends their Profile photos as reference photos, up to what the
// image model takes, less any left out, and any other photo can be added.
import { z } from "zod";

/** The image models a cover picture is made with, on Leonardo, and how many photos each takes. */
export const IMAGE_MODELS = [
  {
    key: "nano-banana-pro",
    name: "Nano Banana Pro",
    photos: 6,
    about: "6 photos, each sent strongly · prompt limit not published",
  },
  {
    key: "gpt-image-2.6",
    name: "GPT Image 2.6",
    photos: 16,
    about: "16 photos, sent in order",
  },
] as const;

export type ImageModel = (typeof IMAGE_MODELS)[number]["key"];

export const IMAGE_MODEL = z.enum(["nano-banana-pro", "gpt-image-2.6"]);

/** The model a new prompt starts on. */
export const FIRST_MODEL: ImageModel = "nano-banana-pro";

/** An image model's name and how many photos it takes. */
export function modelOf(key: ImageModel): (typeof IMAGE_MODELS)[number] {
  const model = IMAGE_MODELS.find((one) => one.key === key);
  if (!model) throw new Error(`No image model ${key}.`);
  return model;
}

/** The most photos any model takes. */
export const MOST_PHOTOS = Math.max(...IMAGE_MODELS.map((model) => model.photos));

/** A person or object of the client's mentioned in a prompt: which, by id, and its name. */
export type Mention = { kind: "person" | "object"; id: string; name: string };

/** A piece of a prompt: words as typed, or a mention picked from the list. */
export type PromptPart = { text: string } | { mention: Mention };

/** The longest a prompt is, as Leonardo is sent it. */
export const PROMPT_LENGTH = 4000;

const PART = z.union([
  z.object({ text: z.string().max(PROMPT_LENGTH) }).strict(),
  z
    .object({
      mention: z
        .object({
          kind: z.enum(["person", "object"]),
          id: z.uuid(),
          name: z.string().min(1).max(200),
        })
        .strict(),
    })
    .strict(),
]);

/** A prompt as it's sent and kept: its parts, not blank, and not too long once written out. */
export const PROMPT = z
  .array(PART)
  .min(1)
  .max(200)
  .refine((parts) => promptText(parts) !== "", "Describe the picture first.")
  .refine((parts) => promptText(parts).length <= PROMPT_LENGTH, "The prompt is too long.");

/** The prompt as Leonardo reads it: each mention by its name. */
export const promptText = (parts: PromptPart[]): string =>
  parts
    .map((part) => ("text" in part ? part.text : part.mention.name))
    .join("")
    .replace(/\s+/g, " ")
    .trim();

/** Each person or object the prompt mentions, once, in the order first mentioned. */
export function mentionsIn(parts: PromptPart[]): Mention[] {
  const seen = new Map<string, Mention>();
  for (const part of parts) {
    if ("mention" in part && !seen.has(part.mention.id)) seen.set(part.mention.id, part.mention);
  }
  return [...seen.values()];
}

/** A person or object on the client's Profile, which a prompt can mention, and its photos' files. */
export type Holder = { kind: "person" | "object"; id: string; name: string; photos: string[] };

/**
 * The people and objects whose name starts with what's typed after the @, or has a word that
 * does, in the Profile's order. An empty query lists them all.
 */
export function mentionable(holders: Holder[], query: string): Holder[] {
  const typed = query.trim().toLowerCase();
  if (typed === "") return holders;
  return holders.filter((holder) => {
    const name = holder.name.toLowerCase();
    return name.startsWith(typed) || name.split(/\s+/).some((word) => word.startsWith(typed));
  });
}

/**
 * What's typed after an @ just before the caret, when it's a mention being typed: the @ starts the
 * text or follows a space, and what follows it is a few words at most. Null otherwise.
 */
export function mentionQuery(before: string): string | null {
  const typed = /(?:^|\s)@([^\s@][^@\n]{0,40})?$/.exec(before);
  if (!typed) return null;
  const query = typed[1] ?? "";
  // Two spaces, or a space after three words, is a sentence going on, not a name.
  if (/\s{2}/.test(query) || query.split(" ").length > 3) return null;
  return query;
}

/** The reference photos a prompt sends, and those it shows but doesn't. */
export type References = {
  /** Each photo shown, grouped under whose it is, in the order they came. */
  shown: { owner: string; photos: string[] }[];
  /** The photos sent, in order, no more than the model takes. */
  sent: string[];
};

/**
 * The reference photos: each mentioned person's or object's photos, then any added, less those left
 * out, up to as many as the model takes.
 */
export function referencesOf(
  holders: Holder[],
  mentions: Mention[],
  added: { owner: string; file: string }[],
  leftOut: string[],
  most: number,
): References {
  const groups = new Map<string, string[]>();
  const all: string[] = [];
  const show = (owner: string, file: string) => {
    if (all.includes(file)) return;
    all.push(file);
    groups.set(owner, [...(groups.get(owner) ?? []), file]);
  };
  for (const mention of mentions) {
    const holder = holders.find((one) => one.id === mention.id);
    for (const file of holder?.photos ?? []) show(holder?.name ?? mention.name, file);
  }
  for (const one of added) show(one.owner, one.file);
  return {
    shown: [...groups].map(([owner, photos]) => ({ owner, photos })),
    sent: all.filter((file) => !leftOut.includes(file)).slice(0, most),
  };
}
