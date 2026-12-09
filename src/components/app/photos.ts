// Photos and logo files while they are being edited.
import type { FileInput } from "@/data/clients";

/** A photo in an editor: one already stored, or one just picked that's shown from the browser. */
export type DraftPhoto = { key: string; name: string; url: string | undefined; input: FileInput };

export function newDraftPhoto(file: File): DraftPhoto {
  return {
    key: crypto.randomUUID(),
    name: file.name,
    url: URL.createObjectURL(file),
    input: { kind: "new", file },
  };
}
