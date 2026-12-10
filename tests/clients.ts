// Clients a test makes for itself, as a teammate would have added and filled them in.
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";

import type { Database } from "@/database.types";
import type { Doubt } from "@/lib/business-facts";

import { local } from "./support/database";
import type { Account } from "./team";

/** A client that skips row level security, for setting a test's world up. Never the app's. */
function admin() {
  const { url, secretKey } = local();
  return createClient<Database>(url, secretKey, { auth: { persistSession: false } });
}

/**
 * A client's name with a few letters of the test's own after it, so the test finds the client it
 * made and no other test's of the same name: "Riverside Roofing 3f9a".
 */
export const ownName = (name: string): string => `${name} ${randomUUID().slice(0, 4)}`;

/** What a client has been given besides its name. */
export type Facts = {
  businessName?: string;
  phone?: string;
  email?: string;
  website?: string;
  address?: string;
  /** Facts marked Not sure, by the column each fact is held in. */
  doubts?: Partial<Record<"business_name" | "phone" | "email" | "website" | "address", Doubt>>;
};

/** A client of the test's own, added and last edited by this teammate. Its id. */
export async function newClient(by: Account, name: string, facts: Facts = {}): Promise<string> {
  const { data, error } = await admin()
    .from("clients")
    .insert({
      name,
      business_name: facts.businessName ?? null,
      phone: facts.phone ?? null,
      email: facts.email ?? null,
      website: facts.website ?? null,
      address: facts.address ?? null,
      doubts: facts.doubts ?? {},
      edited_by: by.id,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return data.id;
}

/** The ElevenLabs model every voice-over and Hear it for this client uses from now on. */
export async function setVoiceModel(
  client: string,
  model: Database["public"]["Enums"]["voice_model"],
): Promise<void> {
  const { error } = await admin().from("clients").update({ voice_model: model }).eq("id", client);
  if (error) throw new Error(error.message);
}
