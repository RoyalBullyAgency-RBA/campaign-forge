// The photos of a person or a reference object on a client's Profile: each a square tile, and, on
// an open card, the photos it has and the files just picked, each with Remove, and Add photos.
// Nothing is kept until the card is saved.
import { ImagePlus, X } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { headOf } from "@/lib/brand";
import type { PhotoDraft } from "@/lib/photo-drafts";
import { asPhoto, PHOTO_ACCEPT, PHOTOS_MAX } from "@/lib/photos";
import { cn } from "@/lib/utils";
import { useAction } from "@/ui/use-action";

/** A photo's tile: the photo, square, with its name for a screen reader. */
export function PhotoTile({
  src,
  name,
  size,
  children,
}: {
  src: string;
  name: string;
  size: "sm" | "md";
  children?: ReactNode;
}) {
  return (
    <figure
      className={cn(
        "relative m-0 shrink-0 overflow-hidden rounded-md border bg-muted",
        size === "sm" ? "h-14 w-14" : "h-20 w-20",
      )}
    >
      <img src={src} alt={name} className="h-full w-full object-cover" />
      {children}
    </figure>
  );
}

/**
 * An open card's photos, each with Remove, and Add photos while there's room for another. A picked
 * file that isn't a photo, or one past the most there can be, is refused, and the card says why.
 */
export function PhotosField({
  photos,
  set,
  tooMany,
}: {
  photos: PhotoDraft[];
  set: (photos: PhotoDraft[]) => void;
  /** What the card says when one more photo is picked than it can have. */
  tooMany: string;
}) {
  const [refused, setRefused] = useState<string | null>(null);
  const chooser = useRef<HTMLInputElement>(null);
  const counter = useRef(0);

  // A picked file's preview is a link the browser made for it, let go once the card closes.
  const previews = useRef<string[]>([]);
  useEffect(() => {
    const made = previews.current;
    return () => {
      for (const preview of made) URL.revokeObjectURL(preview);
    };
  }, []);

  const { run: pick, busy: picking } = useAction(async (files: File[]) => {
    setRefused(null);
    const picked: PhotoDraft[] = [];
    for (const file of files) {
      const checked = asPhoto(file.name, file.size, await headOf(file));
      if (!checked.ok) {
        setRefused(checked.error);
        continue;
      }
      if (photos.length + picked.length >= PHOTOS_MAX) {
        setRefused(tooMany);
        break;
      }
      const url = URL.createObjectURL(file);
      previews.current.push(url);
      counter.current += 1;
      picked.push({ key: `new-${counter.current}`, name: file.name, url, source: file });
    }
    set([...photos, ...picked]);
  });

  const onFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])];
    // The same file can be picked again once it's removed.
    event.target.value = "";
    pick(files);
  };

  return (
    <div className="w-full space-y-2 md:max-w-[32rem]">
      <div className="flex flex-wrap gap-2">
        {photos.map((photo) => (
          <PhotoTile key={photo.key} src={photo.url} name={photo.name} size="md">
            <Button
              type="button"
              variant="secondary"
              size="icon"
              aria-label={`Remove ${photo.name}`}
              title="Remove photo"
              className="absolute right-1 top-1 h-6 w-6 rounded-sm"
              onClick={() => set(photos.filter((other) => other.key !== photo.key))}
            >
              <X aria-hidden />
            </Button>
          </PhotoTile>
        ))}
        {photos.length < PHOTOS_MAX && (
          <Button
            type="button"
            variant="outline"
            className="h-20 w-20 flex-col gap-1 border-dashed text-xs font-normal text-muted-foreground"
            disabled={picking}
            onClick={() => chooser.current?.click()}
          >
            <ImagePlus aria-hidden />
            Add photos
          </Button>
        )}
      </div>
      <input
        ref={chooser}
        type="file"
        accept={PHOTO_ACCEPT}
        multiple
        hidden
        tabIndex={-1}
        aria-hidden
        onChange={onFiles}
      />
      {refused !== null && (
        <p role="alert" className="text-sm text-red-400">
          {refused}
        </p>
      )}
    </div>
  );
}
