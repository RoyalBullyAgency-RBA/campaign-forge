// A voice cloned from a recording: which files can be one, the name the voice is given, what the
// clone form says of the plan's voice slots, and the form a clone is sent as.
import { describe, expect, it } from "vitest";

import {
  asRecording,
  cloneForm,
  cloneName,
  planName,
  slotFree,
  slotsLine,
  VOICE_NAME_LENGTH,
} from "./clones";

describe("a recording", () => {
  it("is any file with sound in it up to 10 MB", () => {
    expect(asRecording("call.wav", 10_000_000)).toEqual({ ok: true, value: null });
  });

  it("is refused when it's larger, with its size", () => {
    expect(asRecording("call.wav", 12_340_000)).toEqual({
      ok: false,
      error: "call.wav is 12.3 MB. A recording is at most 10 MB.",
    });
  });

  it("is refused when it's empty", () => {
    expect(asRecording("call.wav", 0)).toEqual({ ok: false, error: "call.wav is empty." });
  });
});

describe("a cloned voice's name", () => {
  it("is the person's, then the client's", () => {
    expect(cloneName(" Marisol Vega ", "Riverside Roofing")).toBe(
      "Marisol Vega (Riverside Roofing)",
    );
  });

  it("is cut to the longest name ElevenLabs is given", () => {
    expect(cloneName("M".repeat(90), "R".repeat(20))).toHaveLength(VOICE_NAME_LENGTH);
  });
});

describe("the plan's voice slots", () => {
  const creator = { tier: "creator", limit: 30, used: 12, canClone: true };

  it("say how many are used, on which plan", () => {
    expect(slotsLine(creator)).toBe("12 of 30 voice slots used on the Creator plan.");
    expect(slotFree(creator)).toBe(true);
  });

  it("say to remove a voice once every one is used, and a clone can't start", () => {
    const full = { ...creator, used: 30 };
    expect(slotsLine(full)).toBe(
      "30 of 30 voice slots used on the Creator plan. Remove a voice in ElevenLabs to clone another.",
    );
    expect(slotFree(full)).toBe(false);
  });

  it("say how many the plan holds when ElevenLabs doesn't say how many are used", () => {
    expect(slotsLine({ ...creator, used: null })).toBe("The Creator plan holds 30 voices.");
    expect(slotFree({ ...creator, used: null })).toBe(true);
  });

  it("say when the plan doesn't clone voices, and a clone can't start", () => {
    const free = { tier: "free", limit: 3, used: 0, canClone: false };
    expect(slotsLine(free)).toBe("The Free plan doesn't clone voices.");
    expect(slotFree(free)).toBe(false);
  });

  it("name a plan as people say it", () => {
    expect(planName("growing_business")).toBe("Growing business");
  });
});

describe("a clone as the browser sends it", () => {
  it("says consent is on file, and holds the name, the noise choice and each recording", () => {
    const first = new File(["a"], "call-1.wav", { type: "audio/wav" });
    const second = new File(["b"], "call-2.wav", { type: "audio/wav" });
    const form = cloneForm({
      name: "Marisol Vega (Riverside Roofing)",
      removeNoise: true,
      recordings: [first, second],
    });
    expect(form.get("consent")).toBe("on file");
    expect(form.get("name")).toBe("Marisol Vega (Riverside Roofing)");
    expect(form.get("removeNoise")).toBe("yes");
    const sent = form.getAll("recording").filter((file) => file instanceof File);
    expect(sent.map((file) => file.name)).toEqual(["call-1.wav", "call-2.wav"]);
  });
});
