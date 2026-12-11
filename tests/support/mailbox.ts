// What the auth server sent. This run's stack has a mailbox of its own that catches every email,
// so none leaves this machine: a journey reads an email here as the person would in theirs.
import { z } from "zod";

import { given } from "./database";

/** An email as its reader sees it: its subject and its page. */
export type Email = { subject: string; html: string };

// Only what's read of the mailbox's answers: Mailpit's API.
const Listed = z.object({ messages: z.array(z.object({ ID: z.string() })) });
const Opened = z.object({ Subject: z.string(), HTML: z.string() });

async function read<T>(path: string, shape: z.ZodType<T>): Promise<T> {
  const answer = await fetch(new URL(path, given("LOCAL_MAILBOX_URL")));
  if (!answer.ok) throw new Error(`The mailbox answered ${answer.status} to ${path}.`);
  return shape.parse(await answer.json());
}

/** The one email sent to this address. Fails when none was sent, or more than one. */
export async function onlyEmailTo(address: string): Promise<Email> {
  const query = encodeURIComponent(`to:"${address}"`);
  const { messages } = await read(`/api/v1/search?query=${query}`, Listed);
  const [only, ...more] = messages;
  if (!only || more.length > 0) {
    throw new Error(`Expected one email to ${address}, and the mailbox has ${messages.length}.`);
  }
  const opened = await read(`/api/v1/message/${only.ID}`, Opened);
  return { subject: opened.Subject, html: opened.HTML };
}

/** Empties the mailbox, as each journey begins: tests/e2e/fixtures.ts. */
export async function emptyMailbox(): Promise<void> {
  const answer = await fetch(new URL("/api/v1/messages", given("LOCAL_MAILBOX_URL")), {
    method: "DELETE",
  });
  if (!answer.ok) throw new Error(`The mailbox answered ${answer.status} to emptying it.`);
}
