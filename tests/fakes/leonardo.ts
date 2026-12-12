// Leonardo, as the app's door (src/server/services/leonardo.ts) calls it: a photo sent as an init
// image, first asked for (POST /api/rest/v1/init-image) and then put where Leonardo's answer says
// (POST /storage, standing in for its S3 bucket); a picture asked for from an image model
// (POST /api/rest/v2/generations), which answers with its generation and its cost; how a generation
// is going (GET /api/rest/v1/generations/:id); and the picture made, served from the address the
// generation names. Every call but the bucket and the picture needs the key the app was started
// with. Nothing here is billed or leaves this machine.
//
// A journey says which picture Leonardo makes next with `makes()`, holds pictures half made with
// `holds()` until `finishes()`, has Leonardo refuse the next ask with its own words with
// `refuses()`, and asks what the app had asked for with `asked()`. Until a journey says, each
// picture is made at once, a plain 9:16 one, so `node scripts/dev.ts` has something to show.
import { randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { buffer, text } from "node:stream/consumers";
import { crc32, deflateSync } from "node:zlib";
import { z } from "zod";

import type { Fake } from "../support/fakes.ts";

/** The key the app is started with. Any other is refused, as Leonardo refuses a wrong one. */
const KEY = "fake-leonardo-key";

/** The image models Leonardo has, by its own names, and how many reference photos each takes. */
const MODELS: Record<string, number> = {
  "gemini-image-2": 6,
  "openai/gpt-image-2.6-sunburst": 16,
};

/** What one picture costs, in dollars, as Leonardo answers with it. */
const COST = "0.2093";

/** A picture as a journey gives it: its type and bytes. */
export type FakePicture = { mimeType: string; buffer: Buffer };

/**
 * What the app asked Leonardo to make: the model, the prompt, the size, whether it's see-through,
 * and the photos sent.
 */
export type Asked = {
  model: string;
  prompt: string;
  width: number;
  height: number;
  transparency: boolean;
  /** Each reference photo, by the name of the file the app sent, in order, and its strength. */
  references: { photo: string; strength: string | null }[];
};

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const check = Buffer.alloc(4);
  check.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, check]);
}

/** A 90×160 PNG, light at the top and dark at the bottom: what Leonardo makes until told. */
function plain(): Buffer {
  const width = 90;
  const height = 160;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.writeUInt8(8, 8);
  header.writeUInt8(2, 9);
  const rows: Buffer[] = [];
  for (let y = 0; y < height; y += 1) {
    const row = Buffer.alloc(1 + width * 3);
    const light = 220 - Math.round((y / height) * 160);
    for (let x = 0; x < width; x += 1) row.set([light, light - 20, light - 50], 1 + x * 3);
    rows.push(row);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.concat(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const PLAIN: FakePicture = { mimeType: "image/png", buffer: plain() };

type Generation = { id: string; picture: FakePicture; done: boolean };

/** The account as it is now, changed only by a journey's or the app's call. */
const account: {
  /** Each init image asked for, by its id: the photo put there, once it is. */
  photos: Map<string, string | null>;
  generations: Map<string, Generation>;
  asked: Asked[];
  next: FakePicture[];
  holding: boolean;
  refusal: string | null;
} = {
  photos: new Map(),
  generations: new Map(),
  asked: [],
  next: [],
  holding: false,
  refusal: null,
};

const GENERATE = z.object({
  model: z.string(),
  public: z.boolean().optional(),
  parameters: z.object({
    prompt: z.string().min(1),
    width: z.number().int(),
    height: z.number().int(),
    quantity: z.number().int(),
    // Only GPT Image takes it: it makes the picture's background see-through.
    transparency: z.boolean().optional(),
    guidances: z
      .object({
        image_reference: z.array(
          z.object({
            image: z.object({ id: z.string(), type: z.literal("UPLOADED") }),
            strength: z.enum(["LOW", "MID", "HIGH"]).optional(),
          }),
        ),
      })
      .optional(),
  }),
});

function json(response: ServerResponse, status: number, body: unknown) {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

/** What Leonardo says when it refuses a call: its reason, where and a code. */
const refuse = (response: ServerResponse, status: number, error: string) =>
  json(response, status, { error, path: "$", code: "unexpected" });

/** A photo put where an init image's answer said, as Leonardo's bucket takes one. */
async function putPhoto(request: IncomingMessage, response: ServerResponse) {
  const form = await new Request("http://fake/storage", {
    method: "POST",
    headers: { "content-type": request.headers["content-type"] ?? "" },
    body: await buffer(request),
  }).formData();
  const key = form.get("key");
  const file = form.get("file");
  if (typeof key !== "string" || !account.photos.has(key) || !(file instanceof File)) {
    response.writeHead(403).end("AccessDenied");
    return;
  }
  account.photos.set(key, file.name);
  response.writeHead(204).end();
}

async function generate(request: IncomingMessage, response: ServerResponse) {
  const asked = GENERATE.safeParse(JSON.parse(await text(request)));
  if (!asked.success) {
    refuse(response, 400, asked.error.message);
    return;
  }
  const { model, parameters } = asked.data;
  const most = MODELS[model];
  if (most === undefined) {
    refuse(response, 400, `Model ${model} not found.`);
    return;
  }
  if (parameters.transparency !== undefined && !model.startsWith("openai/")) {
    refuse(response, 400, `${model} doesn't take transparency.`);
    return;
  }
  const references = parameters.guidances?.image_reference ?? [];
  if (references.length > most) {
    refuse(response, 400, `${model} takes at most ${most} image references.`);
    return;
  }
  const sent: Asked["references"] = [];
  for (const reference of references) {
    const photo = account.photos.get(reference.image.id);
    if (!photo) {
      refuse(response, 400, `Init image ${reference.image.id} not found.`);
      return;
    }
    sent.push({ photo, strength: reference.strength ?? null });
  }
  account.asked.push({
    model,
    prompt: parameters.prompt,
    width: parameters.width,
    height: parameters.height,
    transparency: parameters.transparency ?? false,
    references: sent,
  });
  if (account.refusal !== null) {
    const reason = account.refusal;
    account.refusal = null;
    refuse(response, 400, reason);
    return;
  }
  const id = randomUUID();
  account.generations.set(id, {
    id,
    picture: account.next.shift() ?? PLAIN,
    done: !account.holding,
  });
  json(response, 200, {
    generate: { apiCreditCost: null, generationId: id, cost: { amount: COST, unit: "DOLLARS" } },
  });
}

async function answer(request: IncomingMessage, response: ServerResponse) {
  const here = `http://${request.headers.host ?? "127.0.0.1"}`;
  const url = new URL(request.url ?? "/", here);

  const made = /^\/pictures\/([^/]+)$/.exec(url.pathname)?.[1];
  if (request.method === "GET" && made !== undefined) {
    const generation = account.generations.get(made);
    if (!generation?.done) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, {
      "content-type": generation.picture.mimeType,
      "content-length": generation.picture.buffer.length,
    });
    response.end(generation.picture.buffer);
    return;
  }

  if (request.method === "POST" && url.pathname === "/storage") {
    await putPhoto(request, response);
    return;
  }

  if (request.headers.authorization !== `Bearer ${KEY}`) {
    json(response, 401, { error: "Invalid token", path: "$", code: "invalid-jwt" });
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/rest/v1/init-image") {
    const asked = z
      .object({ extension: z.enum(["png", "jpg", "jpeg", "webp"]) })
      .safeParse(JSON.parse(await text(request)));
    if (!asked.success) {
      refuse(response, 400, asked.error.message);
      return;
    }
    const id = randomUUID();
    account.photos.set(id, null);
    json(response, 200, {
      uploadInitImage: {
        id,
        fields: JSON.stringify({ key: id, "Content-Type": `image/${asked.data.extension}` }),
        key: `users/fake/initImages/${id}.${asked.data.extension}`,
        url: `${here}/storage`,
      },
    });
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/rest/v2/generations") {
    await generate(request, response);
    return;
  }

  const one = /^\/api\/rest\/v1\/generations\/([^/]+)$/.exec(url.pathname)?.[1];
  if (request.method === "GET" && one !== undefined) {
    const generation = account.generations.get(one);
    if (!generation) {
      json(response, 200, { generations_by_pk: null });
      return;
    }
    json(response, 200, {
      generations_by_pk: {
        id: generation.id,
        status: generation.done ? "COMPLETE" : "PENDING",
        generated_images: generation.done
          ? [{ id: randomUUID(), url: `${here}/pictures/${generation.id}`, nsfw: false }]
          : [],
      },
    });
    return;
  }

  json(response, 404, { error: "Not found", path: url.pathname, code: "not-found" });
}

/** The fake, and what a journey asks of it. */
type Leonardo = Fake & {
  makes: (...pictures: FakePicture[]) => void;
  holds: () => void;
  finishes: () => void;
  refuses: (reason: string) => void;
  asked: () => Asked[];
};

export const leonardo: Leonardo = {
  name: "LEONARDO",
  serve: async (port: number) => {
    const server = createServer((request, response) => {
      answer(request, response).catch((error: unknown) => {
        json(response, 500, { error: String(error), path: "$", code: "fake-failed" });
      });
    });
    await new Promise<void>((listening) => server.listen(port, "127.0.0.1", listening));
    return {
      close: () =>
        new Promise<void>((closed) => {
          server.closeAllConnections();
          server.close(() => closed());
        }),
    };
  },
  settings: (url: string) => ({ LEONARDO_URL: url, LEONARDO_API_KEY: KEY }),

  /**
   * Leonardo makes these pictures, in order, for the next asks, and has been asked for nothing
   * yet: no picture is held or refused.
   */
  makes(...pictures: FakePicture[]): void {
    account.next = [...pictures];
    account.asked = [];
    account.holding = false;
    account.refusal = null;
  },

  /** Each picture asked for from now on stays half made until `finishes()`. */
  holds(): void {
    account.holding = true;
  },

  /** Every picture half made is made, and the next ones are made at once. */
  finishes(): void {
    account.holding = false;
    for (const generation of account.generations.values()) generation.done = true;
  },

  /** Leonardo refuses the next picture asked for, with these words, and charges nothing. */
  refuses(reason: string): void {
    account.refusal = reason;
  },

  /** Every picture the app asked for since Leonardo was last told what it makes, in order. */
  asked(): Asked[] {
    return account.asked.map((one) => ({ ...one, references: [...one.references] }));
  },
};
