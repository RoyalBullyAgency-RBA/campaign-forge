// A cover picture generated from a prompt: the image model, the prompt with @ mentions of the
// client's people and objects, the reference photos a mention sends, which can be left out or added
// to, Generate, and the pictures generated for the reel so far. A mention is one only once it's
// picked from the list: a half-typed @name stays plain text and sends no photos.
import { Check, ImageIcon, Plus, Users } from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Made, Picture } from "@/functions/reels";
import {
  FIRST_MODEL,
  IMAGE_MODEL,
  IMAGE_MODELS,
  mentionable,
  mentionQuery,
  mentionsIn,
  modelOf,
  promptText,
  referencesOf,
  type Holder,
  type ImageModel,
  type Mention,
  type PromptPart,
} from "@/lib/prompts";
import { samePicture, type PictureRef } from "@/lib/reels";
import { cn } from "@/lib/utils";
import { ActionButton } from "@/ui/action";
import { HELP } from "@/ui/page";
import { useAction } from "@/ui/use-action";

/** What a picture is generated from: the model, the prompt, and the photos sent, by file. */
export type PictureAsk = { model: ImageModel; prompt: PromptPart[]; references: string[] };

/** The prompt's parts, as its box holds them: text, mentions as their chips, and line breaks. */
function partsIn(box: HTMLElement): PromptPart[] {
  const parts: PromptPart[] = [];
  const text = (words: string) => {
    if (words === "") return;
    const last = parts[parts.length - 1];
    if (last && "text" in last) last.text += words;
    else parts.push({ text: words });
  };
  const walk = (node: Node) => {
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        text(child.textContent ?? "");
      } else if (child instanceof HTMLElement) {
        const { mention, kind } = child.dataset;
        if (mention && (kind === "person" || kind === "object")) {
          parts.push({ mention: { kind, id: mention, name: child.textContent ?? "" } });
        } else if (child.tagName === "BR") {
          text("\n");
        } else {
          if (child.tagName === "DIV" && parts.length > 0) text("\n");
          walk(child);
        }
      }
    }
  };
  walk(box);
  return parts;
}

/** A mention's chip in the prompt box: the name, kept as a link to whoever it is. */
function chip(mention: Mention): HTMLElement {
  const span = document.createElement("span");
  span.contentEditable = "false";
  span.dataset["mention"] = mention.id;
  span.dataset["kind"] = mention.kind;
  span.className =
    "mx-px inline-flex items-center rounded border bg-muted px-1 font-medium text-foreground before:text-muted-foreground before:content-['@']";
  span.textContent = mention.name;
  return span;
}

/**
 * The prompt, typed with @ to mention a person or object from the Profile: the list under the box
 * offers those whose name starts with what's typed, and Enter, Tab or a click picks one, which puts
 * their name in the prompt as a mention.
 */
function PromptBox({
  initial,
  holders,
  onChange,
  disabled,
  describedBy,
}: {
  initial: PromptPart[];
  holders: Holder[];
  onChange: (parts: PromptPart[]) => void;
  disabled: boolean;
  describedBy: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const list = useId();
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const offered = query === null ? [] : mentionable(holders, query);
  const open = offered.length > 0;

  // The box is the browser's to edit, so it starts from the prompt once and is read after each change.
  const first = useRef(initial);
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    element.replaceChildren(
      ...first.current.map((part) =>
        "text" in part ? document.createTextNode(part.text) : chip(part.mention),
      ),
    );
  }, []);

  /** The text just before the caret, when the caret is in a stretch of text in the box. */
  const caret = (): { node: Text; offset: number } | null => {
    const selection = document.getSelection();
    const node = selection?.anchorNode;
    if (!selection || !(node instanceof Text)) return null;
    if (!box.current?.contains(node)) return null;
    return { node, offset: selection.anchorOffset };
  };

  const changed = () => {
    if (!box.current) return;
    onChange(partsIn(box.current));
    const at = caret();
    setQuery(at ? mentionQuery((at.node.textContent ?? "").slice(0, at.offset)) : null);
    setActive(0);
  };

  /** Puts this person or object in the prompt as a mention, in place of the @ typed for them. */
  const pick = (holder: Holder) => {
    const at = caret();
    if (!at || query === null) return;
    const start = at.offset - query.length - 1;
    const typed = at.node.splitText(start);
    const after = typed.splitText(query.length + 1);
    typed.remove();
    if (!(after.textContent ?? "").startsWith(" "))
      after.textContent = ` ${after.textContent ?? ""}`;
    after.before(chip({ kind: holder.kind, id: holder.id, name: holder.name }));
    const selection = document.getSelection();
    selection?.collapse(after, 1);
    setQuery(null);
    if (box.current) onChange(partsIn(box.current));
  };

  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (open) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const by = event.key === "ArrowDown" ? 1 : -1;
        setActive((now) => (now + by + offered.length) % offered.length);
        return;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        event.preventDefault();
        const holder = offered[active];
        if (holder) pick(holder);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        setQuery(null);
        return;
      }
    }
    // A prompt is one paragraph.
    if (event.key === "Enter") event.preventDefault();
  };

  const optionId = (at: number) => `${list}-${at}`;
  return (
    <div className="relative">
      <div
        ref={box}
        role="textbox"
        aria-label="Picture prompt"
        aria-multiline="true"
        aria-describedby={describedBy}
        aria-autocomplete="list"
        aria-controls={open ? list : undefined}
        aria-activedescendant={open ? optionId(active) : undefined}
        aria-disabled={disabled}
        contentEditable={!disabled}
        suppressContentEditableWarning
        tabIndex={0}
        onInput={changed}
        onKeyDown={onKey}
        onKeyUp={(event) => {
          if (event.key === "ArrowLeft" || event.key === "ArrowRight") changed();
        }}
        onBlur={() => setQuery(null)}
        className="min-h-[4.5rem] w-full whitespace-pre-wrap break-words rounded-md border border-input bg-transparent px-3 py-2 text-sm leading-6 shadow-sm outline-none focus-visible:ring-1 focus-visible:ring-ring aria-disabled:opacity-50"
      />
      {open && (
        <ul
          id={list}
          role="listbox"
          aria-label="People and objects"
          className="absolute left-2 top-full z-20 mt-1 min-w-[16rem] max-w-[calc(100%-1rem)] overflow-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-md"
        >
          {offered.map((holder, at) => (
            <li
              key={holder.id}
              id={optionId(at)}
              role="option"
              aria-selected={at === active}
              // Picked with the mouse without the prompt losing the caret.
              onMouseDown={(event: ReactMouseEvent) => {
                event.preventDefault();
                pick(holder);
              }}
              className={cn(
                "flex cursor-pointer items-center justify-between gap-4 rounded-sm px-2 py-1.5 text-sm",
                at === active && "bg-accent text-accent-foreground",
              )}
            >
              <span className="font-medium">{holder.name}</span>
              <span
                className={cn(
                  "text-xs",
                  at === active ? "text-accent-foreground" : "text-muted-foreground",
                )}
              >
                {holder.kind === "person" ? "Person" : "Object"} · {holder.photos.length}{" "}
                {holder.photos.length === 1 ? "photo" : "photos"}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** A photo's tile name: the photo's name and whose it is. */
const photoTitle = (photo: Picture) => `${photo.name}, ${photo.owner}`;

/**
 * The reference photos a prompt sends: each mentioned person's or object's, a click leaving one out
 * or putting it back, and Add a photo for any other on the Profile.
 */
function ReferencePhotos({
  shown,
  sent,
  most,
  photos,
  onToggle,
  onAdd,
  disabled,
}: {
  shown: { owner: string; photos: string[] }[];
  sent: string[];
  most: number;
  /** Every Profile photo, to show and to add. */
  photos: Picture[];
  onToggle: (file: string) => void;
  onAdd: (photo: Picture) => void;
  disabled: boolean;
}) {
  const [adding, setAdding] = useState(false);
  const photoOf = (file: string) => photos.find((one) => one.ref.file === file);
  const showing = shown.flatMap((group) => group.photos);
  const others = photos.filter((one) => !showing.includes(one.ref.file));
  return (
    <section
      aria-label="Reference photos"
      className="space-y-2 rounded-md border border-dashed px-3 py-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded bg-muted px-1.5 py-0.5 text-[0.6875rem] font-semibold uppercase tracking-wide text-muted-foreground">
          <Users className="h-3 w-3" aria-hidden /> Reference photos
        </span>
        <span className="text-xs">
          {sent.length} of {most} sent
        </span>
      </div>
      <p className={HELP}>What someone or something looks like. Not a frame of the video.</p>
      {shown.map((group) => (
        <div key={group.owner} className="space-y-1.5">
          <p className="text-xs text-muted-foreground">{group.owner}</p>
          <div className="flex flex-wrap gap-1.5">
            {group.photos.map((file) => {
              const photo = photoOf(file);
              if (!photo) return null;
              const on = sent.includes(file);
              return (
                <ActionButton
                  key={file}
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  aria-label={photoTitle(photo)}
                  title={photoTitle(photo)}
                  disabled={disabled || (!on && sent.length >= most)}
                  onClick={() => onToggle(file)}
                  className={cn(
                    "relative h-12 w-12 overflow-hidden rounded-md border outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default",
                    on ? "border-foreground/60" : "opacity-40",
                  )}
                >
                  <img src={photo.url} alt="" className="h-full w-full object-cover" />
                  {on && (
                    <span className="absolute bottom-0.5 right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-foreground text-background">
                      <Check className="h-2.5 w-2.5" strokeWidth={3} aria-hidden />
                    </span>
                  )}
                </ActionButton>
              );
            })}
          </div>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-3">
        <Popover open={adding} onOpenChange={setAdding}>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 px-2"
              disabled={disabled || others.length === 0 || sent.length >= most}
            >
              <Plus aria-hidden /> Add a photo
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-80">
            <div
              role="group"
              aria-label="Photos to add"
              className="grid max-h-64 grid-cols-4 gap-1.5 overflow-y-auto"
            >
              {others.map((photo) => (
                <ActionButton
                  key={photo.ref.file}
                  type="button"
                  aria-label={`Add ${photoTitle(photo)}`}
                  title={photoTitle(photo)}
                  onClick={() => {
                    onAdd(photo);
                    setAdding(false);
                  }}
                  className="aspect-square overflow-hidden rounded-md border outline-none hover:border-foreground/40 focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <img src={photo.url} alt="" className="h-full w-full object-cover" />
                </ActionButton>
              ))}
            </div>
          </PopoverContent>
        </Popover>
        <p className={HELP}>
          {shown.length === 0
            ? "Or type @ above to send someone's photos."
            : "Click a photo to leave it out."}
        </p>
      </div>
    </section>
  );
}

/**
 * The pictures generated for the reel, the first made first, each tagged Generated: a click puts
 * one in the cover.
 */
function Generated({
  pictures,
  picked,
  onPick,
  disabled,
}: {
  pictures: Picture[];
  picked: PictureRef | null;
  onPick: (picture: Picture) => void;
  disabled: boolean;
}) {
  if (pictures.length === 0) return null;
  return (
    <section aria-label="History" className="space-y-2">
      <h4 className="text-sm font-medium">History</h4>
      <div
        role="radiogroup"
        aria-label="Generated pictures"
        className="flex flex-wrap gap-2 rounded-md border p-2"
      >
        {pictures.map((picture) => {
          const on = samePicture(picture.ref, picked);
          return (
            <ActionButton
              key={picture.ref.file}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={picture.name}
              disabled={disabled}
              onClick={() => onPick(picture)}
              className={cn(
                "relative w-24 overflow-hidden rounded-md border text-left outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default",
                on ? "border-foreground ring-1 ring-foreground" : "hover:border-foreground/40",
              )}
            >
              <span className="relative flex aspect-[9/16] max-h-28 w-full items-center justify-center overflow-hidden bg-muted">
                <ImageIcon className="h-5 w-5 text-muted-foreground" aria-hidden />
                <img
                  src={picture.url}
                  alt=""
                  className="absolute inset-0 h-full w-full object-cover"
                />
                <span className="absolute left-1 top-1 rounded bg-background/85 px-1 text-[0.625rem] font-semibold uppercase tracking-wide text-foreground">
                  Generated
                </span>
                {on && (
                  <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-foreground text-background">
                    <Check className="h-2.5 w-2.5" strokeWidth={3} aria-hidden />
                  </span>
                )}
              </span>
              <span className="block truncate px-1.5 py-1 text-[0.6875rem] text-muted-foreground">
                {picture.name}
              </span>
            </ActionButton>
          );
        })}
      </div>
    </section>
  );
}

/** How the reference photos start: as the last picture was made, or none. */
function startingPhotos(holders: Holder[], last: Made | null) {
  if (!last) return { added: [], leftOut: [] };
  const mentioned = mentionsIn(last.prompt).flatMap(
    (mention) => holders.find((one) => one.id === mention.id)?.photos ?? [],
  );
  const ownerOf = (file: string) =>
    holders.find((holder) => holder.photos.includes(file))?.name ?? "";
  return {
    added: last.references
      .filter((file) => !mentioned.includes(file))
      .map((file) => ({ owner: ownerOf(file), file })),
    leftOut: mentioned.filter((file) => !last.references.includes(file)),
  };
}

/**
 * Generate it: the image model, the prompt, the reference photos, and Generate, then Generate again
 * once the reel has a picture made. It starts from how the last picture was made.
 */
export function GeneratePicture({
  holders,
  photos,
  generated,
  last,
  picked,
  onPick,
  generate,
  disabled,
}: {
  holders: Holder[];
  /** Every Profile photo. */
  photos: Picture[];
  /** The pictures generated for the reel, the first made first. */
  generated: Picture[];
  /** How the last picture was made, or null before any is. */
  last: Made | null;
  picked: PictureRef | null;
  onPick: (picture: Picture) => void;
  /** Generates a picture and puts it in the cover. */
  generate: (ask: PictureAsk) => Promise<void>;
  disabled: boolean;
}) {
  const help = useId();
  const [model, setModel] = useState<ImageModel>(last?.model ?? FIRST_MODEL);
  const [prompt, setPrompt] = useState<PromptPart[]>(last?.prompt ?? []);
  const [photosAt, setPhotosAt] = useState(() => startingPhotos(holders, last));
  const { run, busy } = useAction(generate);
  const most = modelOf(model).photos;
  const references = referencesOf(
    holders,
    mentionsIn(prompt),
    photosAt.added,
    photosAt.leftOut,
    most,
  );
  const written = promptText(prompt);

  const toggle = (file: string) =>
    setPhotosAt((now) => ({
      ...now,
      leftOut: references.sent.includes(file)
        ? [...now.leftOut, file]
        : now.leftOut.filter((one) => one !== file),
    }));

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <label className="text-sm font-medium" htmlFor={`${help}-model`}>
          Image model
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <Select
            value={model}
            onValueChange={(value) => setModel(IMAGE_MODEL.parse(value))}
            disabled={disabled}
          >
            <SelectTrigger id={`${help}-model`} className="h-9 w-64">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {IMAGE_MODELS.map((one) => (
                <SelectItem key={one.key} value={one.key}>
                  {one.name} <span className="text-muted-foreground">· {one.photos} photos</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className={HELP}>{modelOf(model).about}</p>
        </div>
      </div>
      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-sm font-medium">Describe the picture</p>
          <span className="text-xs tabular-nums text-muted-foreground" aria-hidden>
            {written.length}
          </span>
        </div>
        <PromptBox
          initial={prompt}
          holders={holders}
          onChange={setPrompt}
          disabled={disabled}
          describedBy={help}
        />
        <p id={help} className={HELP}>
          Type @ to mention a person or object from the Profile.
        </p>
      </div>
      <ReferencePhotos
        shown={references.shown}
        sent={references.sent}
        most={most}
        photos={photos}
        onToggle={toggle}
        onAdd={(photo) =>
          setPhotosAt((now) => ({
            added: [...now.added, { owner: photo.owner, file: photo.ref.file }],
            leftOut: now.leftOut.filter((one) => one !== photo.ref.file),
          }))
        }
        disabled={disabled}
      />
      <Button
        type="button"
        disabled={disabled || busy || written === ""}
        onClick={() => run({ model, prompt, references: references.sent })}
      >
        {busy && !disabled
          ? "Making the picture…"
          : generated.length > 0
            ? "Generate again"
            : "Generate"}
      </Button>
      <Generated pictures={generated} picked={picked} onPick={onPick} disabled={disabled} />
    </div>
  );
}
