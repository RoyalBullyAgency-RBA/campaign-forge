// The agency's ElevenLabs account as the journeys give it to the fake: a few of ElevenLabs' stock
// voices, two cloned from recordings, one designed from a description, and one added from the
// Voice Library.
import type { FakeVoice } from "./fakes/elevenlabs.ts";

export const ERIC: FakeVoice = {
  voice_id: "cjVigY5qzO86Huf0OWal",
  name: "Eric - Smooth, Trustworthy",
  category: "premade",
  labels: { accent: "american", gender: "male", age: "middle_aged" },
};

export const SARAH: FakeVoice = {
  voice_id: "EXAVITQu4vr4xnSDxMaL",
  name: "Sarah - Mature, Reassuring, Confident",
  category: "premade",
  labels: { accent: "american", gender: "female", age: "young" },
};

export const CALLUM: FakeVoice = {
  voice_id: "N2lVS1w4EtoT3dr4eOWO",
  name: "Callum - Husky Trickster",
  category: "premade",
  labels: { accent: "american", gender: "male", age: "middle_aged" },
};

export const GRUFF: FakeVoice = {
  voice_id: "g6Pe0XvS4kDa9NhJ2mQi",
  name: "Gruff contractor",
  category: "generated",
  labels: { gender: "male", age: "middle aged" },
  description: "Designed from a text description",
};

export const SOUTHERN: FakeVoice = {
  voice_id: "s1Lu8FqB3wTn7GzK5cYo",
  name: "Southern storyteller",
  category: "professional",
  labels: { accent: "Southern US", gender: "male", age: "old" },
  description: "Added from the Voice Library",
};

/** Every voice in the account, in the order ElevenLabs lists them. */
export const ACCOUNT: FakeVoice[] = [
  ERIC,
  SARAH,
  CALLUM,
  {
    voice_id: "r7Qd2VwLk9Tz4HcN1pXa",
    name: "Dale Whitaker (Riverside Roofing)",
    category: "cloned",
    labels: { accent: "American", gender: "male", age: "middle aged" },
    description: "Cloned from a phone recording",
  },
  {
    voice_id: "m2Vb8YcQ0sLe5JtR7wKu",
    name: "Marco Ruiz (Ruiz HVAC)",
    category: "cloned",
    labels: { accent: "American", gender: "male", age: "young" },
  },
  {
    voice_id: "h5Nn1PzA7gXr3DkW9qEs",
    name: "Harlan",
    category: "premade",
    labels: { accent: "American", gender: "male", age: "middle aged" },
    description: "Warm and steady",
  },
  {
    voice_id: "b9Ty4KmE2uQo6LcV0rFa",
    name: "Bea",
    category: "premade",
    labels: { accent: "American", gender: "female", age: "young" },
    description: "Bright and upbeat",
  },
  {
    voice_id: "o3Wc7RjH5nZs1MyB8tLd",
    name: "Otto",
    category: "premade",
    labels: { accent: "British", gender: "male", age: "old" },
    description: "Deep, slow narrator",
  },
  GRUFF,
  SOUTHERN,
];
