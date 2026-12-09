// The browser's way to ElevenLabs: each function checks the caller is on the team first.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { cloneVoice, getPlan, listVoices, speak } from "@/server/elevenlabs";

import { requireMember } from "./auth";

export const voicesAndPlan = createServerFn({ method: "GET" })
  .middleware([requireMember])
  .handler(async () => {
    const [voices, plan] = await Promise.all([listVoices(), getPlan()]);
    return { voices, plan };
  });

const cloneInput = z.object({
  name: z.string().trim().min(1).max(100),
  removeBackgroundNoise: z.boolean(),
  files: z.array(z.instanceof(File)).min(1).max(25),
});

export const cloneFromRecording = createServerFn({ method: "POST" })
  .middleware([requireMember])
  .validator((form: FormData) =>
    cloneInput.parse({
      name: form.get("name"),
      removeBackgroundNoise: form.get("removeBackgroundNoise") === "true",
      files: form.getAll("files"),
    }),
  )
  .handler(({ data }) => cloneVoice(data.name, data.files, data.removeBackgroundNoise));

const speakInput = z.object({
  voiceId: z
    .string()
    .regex(/^[A-Za-z0-9]{1,64}$/)
    .nullable(),
  text: z.string().trim().min(1).max(300),
  name: z.string().trim().min(1).max(120),
  ipa: z.string().trim().max(200).nullable(),
});

/** An MP3 clip as base64. Without a voice of its own, the first default voice says it. */
export const sayLine = createServerFn({ method: "POST" })
  .middleware([requireMember])
  .validator(speakInput)
  .handler(async ({ data }) => {
    const voiceId = data.voiceId ?? (await listVoices()).find((v) => v.kind === "default")?.id;
    if (!voiceId) throw new Error("The ElevenLabs account has no default voice to use.");
    const bytes = new Uint8Array(await speak(voiceId, data));
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
  });
