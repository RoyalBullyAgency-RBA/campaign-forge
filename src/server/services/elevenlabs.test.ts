// How ElevenLabs' door reads a refusal: which answers say the account holds no voice with the id
// asked for, so the person is told the voice is gone, and which are any other failure.
import { describe, expect, it } from "vitest";

import { saysNoSuchVoice } from "./elevenlabs";

/** ElevenLabs' answer for a voice it doesn't have, as it gives one to GET /v1/voices/:id. */
const NOT_FOUND = JSON.stringify({
  detail: {
    type: "not_found",
    code: "voice_not_found",
    message: "A voice with ID 'gone0000000000000000' was not found.",
    status: "voice_not_found",
    request_id: "req_0",
  },
});

describe("ElevenLabs' answer for a voice", () => {
  it("says there's no such voice when it's 400 with voice_not_found, as a voice read answers", () => {
    expect(saysNoSuchVoice(400, NOT_FOUND)).toBe(true);
    // Either of the two fields says it.
    expect(saysNoSuchVoice(400, JSON.stringify({ detail: { code: "voice_not_found" } }))).toBe(
      true,
    );
    expect(saysNoSuchVoice(400, JSON.stringify({ detail: { status: "voice_not_found" } }))).toBe(
      true,
    );
  });

  it("says there's no such voice when it's 404, as reading a line aloud answers", () => {
    expect(saysNoSuchVoice(404, NOT_FOUND)).toBe(true);
    expect(saysNoSuchVoice(404, "")).toBe(true);
  });

  it("is any other failure when it's 400 for another reason, or isn't JSON", () => {
    expect(
      saysNoSuchVoice(
        400,
        JSON.stringify({ detail: { code: "invalid_request", status: "invalid_request" } }),
      ),
    ).toBe(false);
    expect(saysNoSuchVoice(400, JSON.stringify({ detail: "voice_not_found" }))).toBe(false);
    expect(saysNoSuchVoice(400, "Bad Request")).toBe(false);
    expect(saysNoSuchVoice(401, NOT_FOUND)).toBe(false);
    expect(saysNoSuchVoice(500, NOT_FOUND)).toBe(false);
  });
});
