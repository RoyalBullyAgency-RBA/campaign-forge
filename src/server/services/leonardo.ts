// The one door to Leonardo: a picture made from a prompt by one of its image models, with reference
// photos sent first as its init images, and a hook's lettering, made by GPT Image 2.6 on a
// see-through background with the cover's picture sent so its colours fit. Sending a photo costs nothing; a picture costs what
// Leonardo says when it's asked for, and nothing when it's refused or fails. Leonardo is only ever
// asked from the server, with the agency's key, which never reaches a browser. Leonardo calls no
// one back for a picture, so the door asks how it's going until it's made. Tests and
// `node scripts/dev.ts` send it to the fake in tests/fakes/leonardo.ts.
import { z } from "zod";

import type { ImageModel } from "@/lib/prompts";
import { failure, success, type Result } from "@/lib/result";

import { leonardoEnv } from "../env";

/** How long Leonardo has to answer one call. */
const WAIT_MS = 30_000;

/** How long between asking Leonardo how a picture is going. */
const ASK_EVERY_MS = 2_000;

/** How many times it's asked before the picture is given up on: about five minutes. */
const ASKS = 150;

/** Leonardo's own name for each image model, and how a reference photo is sent to it. */
const MODELS: Record<ImageModel, { id: string; strength: boolean }> = {
  // Nano Banana Pro takes a strength with each photo; high keeps a person looking like themself.
  "nano-banana-pro": { id: "gemini-image-2", strength: true },
  "gpt-image-2.6": { id: "openai/gpt-image-2.6-sunburst", strength: false },
};

/** The size every cover picture is made at: 9:16, as Leonardo's models make it. */
export const PICTURE_SIZE = { width: 768, height: 1376 } as const;

/** Why Leonardo refused a call, in either shape it answers with. */
const REFUSAL = z.union([
  z.object({ error: z.string().min(1) }).transform((said) => said.error),
  z
    .array(z.object({ message: z.string().min(1) }))
    .min(1)
    .transform((said) => said.map((each) => each.message).join(" ")),
]);

/** Leonardo's own words for why it refused a call, or the start of what it answered. */
function refusalOf(said: string): string {
  const read = REFUSAL.safeParse(safeJson(said));
  return read.success ? read.data : said.slice(0, 200) || "Leonardo refused it without a reason.";
}

const headers = (key: string) => ({
  authorization: `Bearer ${key}`,
  accept: "application/json",
  "content-type": "application/json",
});

/** Leonardo's answer to a call that must work, as JSON. Throws on a failure. */
async function call(path: string, init: { method: "GET" | "POST"; body?: unknown }) {
  const { LEONARDO_URL, LEONARDO_API_KEY } = leonardoEnv();
  const answer = await fetch(new URL(path, LEONARDO_URL), {
    method: init.method,
    headers: headers(LEONARDO_API_KEY),
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    signal: AbortSignal.timeout(WAIT_MS),
  });
  if (!answer.ok) {
    throw new Error(`Leonardo answered ${answer.status}: ${refusalOf(await answer.text())}`);
  }
  const read: unknown = await answer.json();
  return read;
}

const INIT_IMAGE = z.object({
  uploadInitImage: z.object({ id: z.string().min(1), url: z.url(), fields: z.string() }),
});

/** The file name ending Leonardo takes for an image of this type. */
const extensionOf = (type: string) =>
  type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg";

/** A photo sent to Leonardo to make a picture from: its id there. Costs nothing. */
export async function referencePhoto(photo: { type: string; bytes: Blob }): Promise<string> {
  const read = INIT_IMAGE.parse(
    await call("/api/rest/v1/init-image", {
      method: "POST",
      body: { extension: extensionOf(photo.type) },
    }),
  ).uploadInitImage;
  // Leonardo answers with where to put the photo, and the fields that say it may go there.
  const form = new FormData();
  const fields = z.record(z.string(), z.string()).parse(JSON.parse(read.fields));
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  form.set("file", photo.bytes, `reference.${extensionOf(photo.type)}`);
  const put = await fetch(read.url, {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(WAIT_MS),
  });
  if (!put.ok) {
    throw new Error(
      `Leonardo's storage answered ${put.status}: ${(await put.text()).slice(0, 200)}`,
    );
  }
  return read.id;
}

const STARTED = z.object({
  generate: z.object({
    generationId: z.string().min(1),
    cost: z.object({ amount: z.string(), unit: z.string() }).nullish(),
  }),
});

const GENERATION = z.object({
  generations_by_pk: z.object({
    status: z.enum(["PENDING", "COMPLETE", "FAILED"]),
    generated_images: z.array(z.object({ url: z.url() })),
  }),
});

/** What a picture is asked for with: the model, the prompt, and the reference photos' ids. */
export type PictureAsk = { model: ImageModel; prompt: string; references: string[] };

/** A picture Leonardo made: its bytes and their type, its generation, and what it cost in dollars. */
export type MadePicture = { type: string; bytes: ArrayBuffer; generation: string; dollars: number };

const waitFor = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/**
 * A picture Leonardo made for this ask, at the cover's size, or Leonardo's own words for why it
 * refused or failed to make it, which costs nothing. Throws when Leonardo can't be reached.
 */
export async function madePicture(ask: PictureAsk): Promise<Result<MadePicture>> {
  const model = MODELS[ask.model];
  const parameters: Record<string, unknown> = {
    ...PICTURE_SIZE,
    quantity: 1,
    prompt: ask.prompt,
    prompt_enhance: "OFF",
  };
  if (ask.references.length > 0) {
    parameters["guidances"] = {
      image_reference: ask.references.map((id) => ({
        image: { id, type: "UPLOADED" },
        ...(model.strength ? { strength: "HIGH" } : {}),
      })),
    };
  }
  return generated(model.id, parameters, "picture");
}

/** What a hook's lettering is asked for with: the prompt, and the cover's picture's id. */
export type LetteringAsk = { prompt: string; picture: string };

/**
 * A hook's lettering Leonardo made for this ask: GPT Image 2.6 with transparency on, at the cover's
 * size, with the cover's picture as a reference so its colours fit, as a PNG. Or Leonardo's own
 * words for why it refused or failed to make it, which costs nothing. Throws when Leonardo can't be
 * reached.
 */
export async function madeLettering(ask: LetteringAsk): Promise<Result<MadePicture>> {
  const parameters: Record<string, unknown> = {
    ...PICTURE_SIZE,
    quantity: 1,
    prompt: ask.prompt,
    quality: "MEDIUM",
    transparency: true,
    prompt_enhance: "OFF",
    guidances: { image_reference: [{ image: { id: ask.picture, type: "UPLOADED" } }] },
  };
  return generated(MODELS["gpt-image-2.6"].id, parameters, "hook");
}

/** One image made by this model with these parameters, asked for and then waited on until made. */
async function generated(
  model: string,
  parameters: Record<string, unknown>,
  what: "picture" | "hook",
): Promise<Result<MadePicture>> {
  const { LEONARDO_URL, LEONARDO_API_KEY } = leonardoEnv();
  const asked = await fetch(new URL("/api/rest/v2/generations", LEONARDO_URL), {
    method: "POST",
    headers: headers(LEONARDO_API_KEY),
    body: JSON.stringify({ model, public: false, parameters }),
    signal: AbortSignal.timeout(WAIT_MS),
  });
  const said = await asked.text();
  // Leonardo refuses a prompt or a photo it won't make a picture of with its reason.
  if (asked.status >= 400 && asked.status < 500) return failure(refusalOf(said));
  if (!asked.ok) throw new Error(`Leonardo answered ${asked.status}: ${refusalOf(said)}`);
  const started = STARTED.parse(safeJson(said)).generate;
  const cost = started.cost;
  const dollars = cost?.unit === "DOLLARS" ? Number(cost.amount) : 0;

  for (let times = 0; times < ASKS; times += 1) {
    const now = GENERATION.parse(
      await call(`/api/rest/v1/generations/${encodeURIComponent(started.generationId)}`, {
        method: "GET",
      }),
    ).generations_by_pk;
    if (now.status === "FAILED") {
      return failure(`Leonardo couldn't make this ${what}. Nothing was charged.`);
    }
    const image = now.generated_images[0];
    if (now.status === "COMPLETE" && image) {
      const got = await fetch(image.url, { signal: AbortSignal.timeout(WAIT_MS) });
      if (!got.ok) throw new Error(`Leonardo's picture answered ${got.status}.`);
      const type = got.headers.get("content-type")?.split(";")[0]?.trim() || "image/jpeg";
      return success({
        type,
        bytes: await got.arrayBuffer(),
        generation: started.generationId,
        dollars: Number.isFinite(dollars) ? dollars : 0,
      });
    }
    await waitFor(ASK_EVERY_MS);
  }
  throw new Error(`Leonardo hadn't made ${what} ${started.generationId} after five minutes.`);
}

/** Text as JSON, or null when it isn't any. */
function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
