import { describe, expect, it } from "vitest";

import { cloneBlocked } from "@/domain/voices";
import { ElevenLabsError, toVoice } from "@/server/elevenlabs";

describe("ElevenLabs voices in the app's words", () => {
  it("maps each category to a kind and joins the labels", () => {
    const base = { voice_id: "abc", name: "Bea", labels: { accent: "american", gender: "female" } };
    expect(toVoice({ ...base, category: "premade" })).toMatchObject({
      kind: "default",
      traits: "American, female",
      needsVerification: false,
    });
    expect(toVoice({ ...base, category: "cloned" }).kind).toBe("cloned");
    expect(toVoice({ ...base, category: "generated" }).kind).toBe("designed");
    expect(toVoice({ ...base, category: "professional" }).kind).toBe("library");
  });

  it("marks a clone that still needs verifying", () => {
    const v = toVoice({
      voice_id: "abc",
      name: "Pending",
      category: "cloned",
      voice_verification: { requires_verification: true, is_verified: false },
    });
    expect(v.needsVerification).toBe(true);
  });

  it("reads ElevenLabs' error message", () => {
    const e = new ElevenLabsError(
      400,
      JSON.stringify({
        detail: { status: "too_similar", message: "Too similar to a library voice." },
      }),
    );
    expect(e.reason).toBe("Too similar to a library voice.");
    expect(e.code).toBe("too_similar");
    expect(new ElevenLabsError(502, "<html>").reason).toBe("ElevenLabs answered 502");
  });
});

describe("cloning on the current plan", () => {
  it("is blocked when the plan can't clone or every slot is used", () => {
    const plan = { tier: "Creator", slotsUsed: 12, slotLimit: 30, canClone: true };
    expect(cloneBlocked(plan)).toBeNull();
    expect(cloneBlocked({ ...plan, slotsUsed: 30 })).toMatch(/All voice slots are used/);
    expect(cloneBlocked({ ...plan, canClone: false, tier: "Free" })).toMatch(
      /Free plan can't clone/,
    );
  });
});
