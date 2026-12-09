// Voices, through the server functions that hold the ElevenLabs key.
import type { CloneResult, Plan, Voice } from "@/domain/voices";
import { cloneFromRecording, sayLine, voicesAndPlan } from "@/functions/voices.functions";

export const getVoices = (): Promise<{ voices: Voice[]; plan: Plan }> => voicesAndPlan();

export function clone(
  name: string,
  files: File[],
  removeBackgroundNoise: boolean,
): Promise<CloneResult> {
  const form = new FormData();
  form.set("name", name);
  form.set("removeBackgroundNoise", String(removeBackgroundNoise));
  for (const f of files) form.append("files", f, f.name);
  return cloneFromRecording({ data: form });
}

/** Says `text` in the voice, then resolves once it has finished playing. */
export async function hear(line: {
  voiceId: string | null;
  text: string;
  name: string;
  ipa: string | null;
}) {
  const mp3 = await sayLine({ data: line });
  await play(`data:audio/mpeg;base64,${mp3}`);
}

let current: HTMLAudioElement | null = null;

/** Plays one clip at a time: a new one stops the last. */
export function play(src: string): Promise<void> {
  current?.pause();
  const audio = new Audio(src);
  current = audio;
  return new Promise((resolve, reject) => {
    audio.onended = () => resolve();
    audio.onerror = () => reject(new Error("The clip didn't play."));
    audio.play().catch(reject);
  });
}
