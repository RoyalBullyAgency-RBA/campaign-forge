// A client's People as the browser sends a person to be saved: their name, their title if they're
// introduced by one, their voice, how their name is said, the photos they keep and the files
// picked to add. And the line Hear it reads aloud to say their name.

/** The longest a person's name is, as the database holds it. */
export const PERSON_NAME_LENGTH = 80;

/** The longest a person's title is, as the database holds it. */
export const TITLE_LENGTH = 80;

/** The longest a name typed the way it sounds is, as the database holds it. */
export const SAY_AS_LENGTH = 120;

/**
 * The line Hear it reads aloud in a person's voice: their name, or how it sounds when that's been
 * typed, in place of it. "This is Dale Whitaker.", "This is dayl WIT-uh-ker."
 */
export function nameLine(name: string, sayAs: string): string {
  return `This is ${sayAs.trim() || name.trim()}.`;
}

/** A person as a save sends them. */
export type PersonSave = {
  name: string;
  title: string;
  /** ElevenLabs' id for their voice. */
  voice: string;
  /** Their name typed the way it sounds, or "" when it's read as written. */
  sayAs: string;
  /** The photos they had that they keep, by where each is kept, in order. */
  kept: string[];
  /** The files picked to add, after the photos kept. */
  added: File[];
};

/** A person's save as the browser sends it: a form, as files travel in one. */
export function personForm(
  to: { client: string } | { id: string; version: number },
  save: PersonSave,
): FormData {
  const form = new FormData();
  if ("client" in to) form.set("client", to.client);
  else {
    form.set("id", to.id);
    form.set("version", String(to.version));
  }
  form.set("name", save.name);
  form.set("title", save.title);
  form.set("voice", save.voice);
  form.set("sayAs", save.sayAs);
  form.set("kept", JSON.stringify(save.kept));
  for (const file of save.added) form.append("photo", file);
  return form;
}
