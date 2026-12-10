// When a client is ready for content, and how the app says what it still needs, which facts are
// marked Not sure, and when it was last edited. A client is ready once it has its name as content
// writes it and a phone number.
import type { ClientSummary } from "@/functions/clients";
import type { Doubt, FactKey } from "@/lib/business-facts";

import { formatAgo } from "./time";

/** The facts a client needs before it's ready. Null until someone adds them. */
export type ReadyFacts = { businessName: string | null; phone: string | null };

type Missing = { name: boolean; phone: boolean };

const missing = (client: ReadyFacts): Missing => ({
  name: !client.businessName?.trim(),
  phone: !client.phone?.trim(),
});

/** Whether the client has all it needs for content. */
export const isReady = (client: ReadyFacts): boolean => {
  const { name, phone } = missing(client);
  return !name && !phone;
};

/** What the client still needs, in a sentence: "Needs the name in content and a phone number". */
export function needs(client: ReadyFacts): string | null {
  const { name, phone } = missing(client);
  if (name && phone) return "Needs the name in content and a phone number";
  if (name) return "Needs the name in content";
  if (phone) return "Needs a phone number";
  return null;
}

/** What the client still needs, short enough for a badge: "Needs name and phone". */
export function needsInShort(client: ReadyFacts): string | null {
  const { name, phone } = missing(client);
  if (name && phone) return "Needs name and phone";
  if (name) return "Needs name";
  if (phone) return "Needs phone";
  return null;
}

/** "just now by Stefan", or only the time once the teammate who edited it has left the team. */
export function editedAgo(
  client: Pick<ClientSummary, "editedAt" | "editedBy">,
  readAt: string,
  timeZone: string,
): string {
  const ago = formatAgo(new Date(client.editedAt), new Date(readAt), timeZone);
  return client.editedBy ? `${ago} by ${client.editedBy}` : ago;
}

/** What the Profile, the Dashboard and the rest call each business fact. */
export const FACT_LABEL: Record<FactKey, string> = {
  businessName: "Business name",
  phone: "Phone",
  email: "Email",
  website: "Website",
  address: "Address",
};

/** A Not sure mark in a sentence: "Not sure: Might be the old office line. Source: 2019 flyer". */
export function doubtText(doubt: Doubt): string {
  const said = [doubt.note && `${doubt.note}.`, doubt.source && `Source: ${doubt.source}`];
  const told = said.filter(Boolean).join(" ");
  return told ? `Not sure: ${told}` : "Not sure";
}
