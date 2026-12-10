// A client's Reference objects as the browser sends one to be saved: its name, the photos it keeps
// and the files picked to add. Objects appear and never speak, so they have no voice.

/** The longest an object's name is, as the database holds it. */
export const OBJECT_NAME_LENGTH = 80;

/** An object as a save sends it. */
export type ObjectSave = {
  name: string;
  /** The photos it had that it keeps, by where each is kept, in order. */
  kept: string[];
  /** The files picked to add, after the photos kept. */
  added: File[];
};

/** An object's save as the browser sends it: a form, as files travel in one. */
export function objectForm(
  to: { client: string } | { id: string; version: number },
  save: ObjectSave,
): FormData {
  const form = new FormData();
  if ("client" in to) form.set("client", to.client);
  else {
    form.set("id", to.id);
    form.set("version", String(to.version));
  }
  form.set("name", save.name);
  form.set("kept", JSON.stringify(save.kept));
  for (const file of save.added) form.append("photo", file);
  return form;
}

/** How many photos something has, as its row says: "No photos yet.", "1 photo", "2 photos". */
export function photoCount(count: number): string {
  if (count === 0) return "No photos yet.";
  return `${count} photo${count === 1 ? "" : "s"}`;
}
