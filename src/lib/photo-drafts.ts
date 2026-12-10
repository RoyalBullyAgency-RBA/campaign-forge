// The photos on an open card of a person or a reference object, as they're changed before a save:
// the ones it has, by where each is kept, and the files just picked, in the order they're shown.

/** A photo on an open card: one it has, or a file just picked. */
export type PhotoDraft = {
  key: string;
  name: string;
  url: string;
  source: { kept: string } | File;
};

/** The photos a card has, as it opens. */
export const draftsOf = (photos: { file: string; name: string; url: string }[]): PhotoDraft[] =>
  photos.map((photo) => ({
    key: photo.file,
    name: photo.name,
    url: photo.url,
    source: { kept: photo.file },
  }));

/** The photos it had that it keeps, by where each is kept, in order. */
export const keptOf = (photos: PhotoDraft[]): string[] =>
  photos.flatMap((photo) => (photo.source instanceof File ? [] : [photo.source.kept]));

/** The files picked to add, in order. */
export const addedOf = (photos: PhotoDraft[]): File[] =>
  photos.flatMap((photo) => (photo.source instanceof File ? [photo.source] : []));

/** Whether an open card's photos differ from the ones it has. */
export const photosChanged = (photos: PhotoDraft[], had: { file: string }[]): boolean =>
  addedOf(photos).length > 0 || keptOf(photos).join("\n") !== had.map((p) => p.file).join("\n");
