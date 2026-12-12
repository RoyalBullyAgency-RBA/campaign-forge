// A reel's hook on its cover: its lettering, a see-through layer laid on the picture, trimmed to
// the lettering, dragged into place and resized from its corner; and the Hook panel, with its
// on/off switch, where its lettering comes from, Generate with a look described or an upload, its
// Size, and every look generated for the reel.
import { ImageIcon, Loader2, TriangleAlert, Upload } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import type { HookLettering } from "@/functions/reels";
import {
  HOOK_OFF,
  HOOK_PLACE,
  HOOK_SIZE,
  hookMoved,
  hookPlaced,
  hookResized,
  hookSized,
  letteringBox,
  letteringOf,
  letteringOutOfDate,
  LOOK_LENGTH,
  WHOLE,
  type Box,
  type Hook,
  type HookSource,
} from "@/lib/hook-layer";
import { showError } from "@/lib/show-error";
import { cn } from "@/lib/utils";
import { ActionButton } from "@/ui/action";
import { HELP } from "@/ui/page";
import { useAction } from "@/ui/use-action";

/** What's kept of an image: the box its lettering fills, and that box's width over its height. */
type Trimmed = { box: Box; aspect: number };

/** Each image's lettering, by its link, worked out once. */
const trims = new Map<string, Promise<Trimmed>>();

/**
 * The box an image's lettering fills, from its pixels. It's loaded as any picture on the page is,
 * asking for its pixels to be readable, as the reels bucket allows.
 */
async function trimmed(url: string): Promise<Trimmed> {
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.src = url;
  await image.decode();
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return { box: WHOLE, aspect: width / height };
  context.drawImage(image, 0, 0);
  const box = letteringBox(context.getImageData(0, 0, width, height).data, width, height);
  return { box, aspect: (width * box.width) / (height * box.height) };
}

/** The part of this image its lettering fills, once it's worked out, or null until then. */
function useTrimmed(url: string | null): Trimmed | null {
  const [found, setFound] = useState<{ url: string; trimmed: Trimmed } | null>(null);
  useEffect(() => {
    if (url === null) return;
    let live = true;
    let trim = trims.get(url);
    if (!trim) {
      trim = trimmed(url);
      trims.set(url, trim);
    }
    trim.then((done) => {
      if (live) setFound({ url, trimmed: done });
    }, showError);
    return () => {
      live = false;
    };
  }, [url]);
  return url !== null && found?.url === url ? found.trimmed : null;
}

/** An image showing only the part its lettering fills, as wide as what it's in. */
function Lettering({ url, trimmed }: { url: string; trimmed: Trimmed }) {
  const { box, aspect } = trimmed;
  return (
    <span className="relative block w-full overflow-hidden" style={{ aspectRatio: aspect }}>
      <img
        src={url}
        alt=""
        draggable={false}
        className="pointer-events-none absolute max-w-none select-none"
        style={{
          width: `${100 / box.width}%`,
          height: `${100 / box.height}%`,
          left: `${(-box.x / box.width) * 100}%`,
          top: `${(-box.y / box.height) * 100}%`,
        }}
      />
    </span>
  );
}

/** How far one press of an arrow key moves the hook, and + or - resizes it, in %. */
const ARROW_STEP = 2;
const SIZE_STEP = 4;

/**
 * The hook laid on the cover's frame, where it sits: its lettering only, centred on its place,
 * as wide as its size. With `onChange` it's dragged to move it and resized from its corner, arrow
 * keys and + or - too; without, it's only shown. Nothing while it's off or has no lettering.
 */
export function HookLayer({
  hook,
  url,
  onChange,
  disabled = false,
}: {
  hook: Hook;
  /** A link to the lettering in use, or null when there's none. */
  url: string | null;
  onChange?: (hook: Hook) => void;
  disabled?: boolean;
}) {
  const trim = useTrimmed(hook.on ? url : null);
  const layer = useRef<HTMLSpanElement>(null);
  const grab = useRef<{ x: number; y: number; from: Hook; resize: boolean } | null>(null);
  if (!hook.on || url === null || trim === null) return null;
  const placed = { left: `${hook.x}%`, top: `${hook.y}%`, width: `${hook.size}%` };
  if (!onChange) {
    return (
      <span
        className="pointer-events-none absolute block -translate-x-1/2 -translate-y-1/2"
        style={placed}
      >
        <Lettering url={url} trimmed={trim} />
      </span>
    );
  }

  /** The frame's size on the screen, which a drag is a part of. */
  const frame = () => {
    const box = layer.current?.parentElement?.getBoundingClientRect();
    return { width: box?.width || 1, height: box?.height || 1 };
  };
  const start = (x: number, y: number, resize: boolean) => {
    grab.current = { x, y, from: hook, resize };
  };
  const move = (x: number, y: number) => {
    const from = grab.current;
    if (!from) return;
    const { width, height } = frame();
    onChange(
      from.resize
        ? hookResized(from.from, (x - from.x) / width)
        : hookMoved(from.from, (x - from.x) / width, (y - from.y) / height),
    );
  };
  const onKey = (event: KeyboardEvent<HTMLSpanElement>) => {
    if (disabled) return;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-ARROW_STEP, 0],
      ArrowRight: [ARROW_STEP, 0],
      ArrowUp: [0, -ARROW_STEP],
      ArrowDown: [0, ARROW_STEP],
    };
    const by = moves[event.key];
    if (by) {
      event.preventDefault();
      onChange(hookMoved(hook, by[0] / 100, by[1] / 100));
    } else if (event.key === "+" || event.key === "=") {
      onChange(hookSized(hook, hook.size + SIZE_STEP));
    } else if (event.key === "-") {
      onChange(hookSized(hook, hook.size - SIZE_STEP));
    }
  };

  return (
    <span
      ref={layer}
      tabIndex={disabled ? -1 : 0}
      // Moved and resized by the keys a slider takes, so it's one, its value where it sits.
      role="slider"
      aria-label="The hook. Drag it to move it, drag its corner to resize it; arrow keys and + or - work too."
      aria-valuemin={HOOK_SIZE.least}
      aria-valuemax={HOOK_SIZE.most}
      aria-valuenow={hook.size}
      aria-valuetext={`${hook.x}% across, ${hook.y}% down, ${hook.size}% wide`}
      aria-disabled={disabled || undefined}
      onPointerDown={(event) => {
        if (disabled) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        start(event.clientX, event.clientY, false);
      }}
      onPointerMove={(event) => move(event.clientX, event.clientY)}
      onPointerUp={() => {
        grab.current = null;
      }}
      onPointerCancel={() => {
        grab.current = null;
      }}
      onKeyDown={onKey}
      className="group/hook pointer-events-auto absolute block -translate-x-1/2 -translate-y-1/2 cursor-move touch-none select-none rounded-sm outline-dashed outline-1 outline-white/0 hover:outline-white/80 focus-visible:outline-2 focus-visible:outline-white"
      style={placed}
    >
      <Lettering url={url} trimmed={trim} />
      <span
        aria-hidden
        data-handle="resize"
        onPointerDown={(event) => {
          if (disabled) return;
          // The corner resizes; the layer under it would move it.
          event.stopPropagation();
          event.currentTarget.setPointerCapture(event.pointerId);
          start(event.clientX, event.clientY, true);
        }}
        onPointerMove={(event) => {
          event.stopPropagation();
          move(event.clientX, event.clientY);
        }}
        onPointerUp={(event) => {
          event.stopPropagation();
          grab.current = null;
        }}
        className="absolute -bottom-1.5 -right-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-sm border border-neutral-900 bg-white opacity-0 shadow group-hover/hook:opacity-100 group-focus-visible/hook:opacity-100"
      />
    </span>
  );
}

/** What a PNG or WebP picker offers. */
const SEE_THROUGH_ACCEPT = "image/png,image/webp";

/**
 * The Hook panel: its switch, its words with the way to Words, where its lettering comes from,
 * Generate with a look described or an upload, its Size, and the looks generated for the reel.
 */
export function HookPanel({
  hook,
  words,
  lettering,
  picture,
  onChange,
  generate,
  upload,
  toWords,
  disabled,
}: {
  hook: Hook;
  /** The hook's words, as Words saved them. */
  words: string;
  /** Every lettering made for the reel's hook, the first made first. */
  lettering: HookLettering[];
  /** A link to the cover's picture, which looks are shown on, or null before there's one. */
  picture: string | null;
  onChange: (hook: Hook) => void;
  /** Generates lettering in the look described and puts it on the cover. */
  generate: () => Promise<void>;
  /** Keeps this image as the hook's lettering and puts it on the cover. */
  upload: (file: File) => Promise<void>;
  toWords: () => void;
  disabled: boolean;
}) {
  const { run: generateNow, busy: generating } = useAction(generate);
  const { run: uploadNow, busy: uploading } = useAction(upload);
  const chooser = useRef<HTMLInputElement>(null);
  const looks = lettering.filter((one) => one.source === "generated");
  const inUse = lettering.find((one) => one.file === letteringOf(hook)) ?? null;
  const set = (changed: Partial<Hook>) => onChange({ ...hook, ...changed });
  const busy = disabled || generating || uploading;

  const onFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // The same file can be picked again.
    event.target.value = "";
    if (file) uploadNow(file);
  };

  return (
    <section aria-label="Hook" className="min-w-0 space-y-4 border-t pt-5">
      <div className="flex items-center gap-3">
        <h3 className="text-sm font-semibold">Hook</h3>
        <Switch
          className="ml-auto"
          aria-label="Hook on the cover"
          checked={hook.on}
          disabled={disabled}
          onCheckedChange={(on) => set({ on })}
        />
      </div>
      {!hook.on ? (
        <p className={HELP}>{HOOK_OFF}</p>
      ) : (
        <>
          <p className={HELP}>
            “{words}” ·{" "}
            <Button
              type="button"
              variant="link"
              className="h-auto p-0 text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
              disabled={disabled}
              onClick={toWords}
            >
              Edit in Words
            </Button>
          </p>
          <div
            role="radiogroup"
            aria-label="Where the hook's look comes from"
            className="inline-flex rounded-md border p-0.5"
          >
            {(
              [
                ["generate", "Generate it"],
                ["upload", "Upload an image"],
              ] as const
            ).map(([key, label]: readonly [HookSource, string]) => (
              <Button
                key={key}
                type="button"
                role="radio"
                aria-checked={hook.source === key}
                variant={hook.source === key ? "secondary" : "ghost"}
                size="sm"
                className="h-8"
                disabled={busy}
                onClick={() => set({ source: key })}
              >
                {label}
              </Button>
            ))}
          </div>
          {hook.source === "generate" ? (
            <div className="space-y-3">
              <div className="grid gap-1.5">
                <label htmlFor="hook-look" className="text-sm font-medium">
                  Describe the look{" "}
                  <span className="font-normal text-muted-foreground">optional</span>
                </label>
                <Input
                  id="hook-look"
                  className="h-9"
                  aria-describedby="hook-look-help"
                  autoComplete="off"
                  maxLength={LOOK_LENGTH}
                  placeholder="Big bold white letters, the key word in yellow"
                  disabled={busy}
                  value={hook.look}
                  onChange={(event) => set({ look: event.target.value })}
                />
                <p id="hook-look-help" className={HELP}>
                  GPT Image 2.6 on Leonardo: a see-through layer, made to fit the picture.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  size="sm"
                  variant={looks.length > 0 ? "outline" : "default"}
                  disabled={busy || picture === null}
                  onClick={() => generateNow()}
                >
                  {generating && !disabled ? (
                    <>
                      <Loader2 className="animate-spin" aria-hidden /> Making the hook…
                    </>
                  ) : looks.length > 0 ? (
                    "Generate again"
                  ) : (
                    "Generate"
                  )}
                </Button>
                {picture === null && (
                  <p className={HELP}>
                    Pick or make the picture first: the hook is made to fit it.
                  </p>
                )}
              </div>
              {inUse?.words != null && letteringOutOfDate(inUse.words, words) && (
                <p
                  role="status"
                  className="flex items-start gap-2 rounded-md border border-amber-300/40 bg-amber-300/10 px-3 py-2 text-[0.8125rem] text-amber-200"
                >
                  <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                  <span>
                    Out of date: this lettering says “{inUse.words}”. Generate it again to paint the
                    hook&apos;s new words.
                  </span>
                </p>
              )}
            </div>
          ) : (
            <div className="grid gap-1.5">
              <p className="text-sm font-medium">Hook image</p>
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-describedby="hook-image-help"
                  disabled={busy}
                  onClick={() => chooser.current?.click()}
                >
                  <Upload aria-hidden /> {uploading ? "Uploading…" : "Choose a PNG or WebP"}
                </Button>
                {inUse && <span className={HELP}>{inUse.name}</span>}
              </div>
              <input
                ref={chooser}
                type="file"
                accept={SEE_THROUGH_ACCEPT}
                hidden
                tabIndex={-1}
                aria-hidden
                onChange={onFile}
              />
              <p id="hook-image-help" className={HELP}>
                A PNG or WebP with a see-through background. Only its lettering is kept; drag it on
                the preview to move it, its corner to resize it.
              </p>
            </div>
          )}
          {inUse && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <label htmlFor="hook-size" className="w-10 shrink-0 text-sm font-medium">
                Size
              </label>
              <input
                id="hook-size"
                type="range"
                min={HOOK_SIZE.least}
                max={HOOK_SIZE.most}
                step={1}
                disabled={disabled}
                value={hook.size}
                onChange={(event) => onChange(hookSized(hook, Number(event.target.value)))}
                className="h-7 min-w-0 max-w-[16rem] flex-1 accent-[hsl(var(--foreground))]"
              />
              <span className="w-28 text-xs tabular-nums text-muted-foreground">
                {hook.size}% of the width
              </span>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 px-2"
                disabled={disabled || !hookPlaced(hook)}
                onClick={() => set(HOOK_PLACE)}
              >
                Reset
              </Button>
            </div>
          )}
          <HookLooks
            looks={looks}
            hook={hook}
            picture={picture}
            onUse={(file) => set({ source: "generate", generated: file })}
            disabled={busy}
          />
        </>
      )}
    </section>
  );
}

/**
 * Every look generated for the reel's hook, the latest first, each on the cover's picture, blurred,
 * so the lettering stands out. One click puts it back on the cover.
 */
function HookLooks({
  looks,
  hook,
  picture,
  onUse,
  disabled,
}: {
  looks: HookLettering[];
  hook: Hook;
  picture: string | null;
  onUse: (file: string) => void;
  disabled: boolean;
}) {
  if (looks.length === 0) return null;
  return (
    <section aria-label="Hook history" className="space-y-2">
      <h4 className="text-sm font-medium">History</h4>
      <div
        role="radiogroup"
        aria-label="Hook looks"
        className="flex flex-wrap gap-2 rounded-md border p-2"
      >
        {[...looks].reverse().map((look) => {
          const on = hook.source === "generate" && hook.generated === look.file;
          return (
            <ActionButton
              key={look.file}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={look.name}
              title={look.look ? `${look.name}: ${look.look}` : look.name}
              disabled={disabled}
              onClick={() => onUse(look.file)}
              className={cn(
                "relative w-24 overflow-hidden rounded-md border text-left outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default",
                on ? "border-foreground ring-1 ring-foreground" : "hover:border-foreground/40",
              )}
            >
              <span className="relative flex aspect-[9/16] max-h-28 w-full items-center justify-center overflow-hidden bg-muted">
                {picture ? (
                  <img
                    src={picture}
                    alt=""
                    className="absolute inset-0 h-full w-full scale-110 object-cover blur-[3px] brightness-75"
                  />
                ) : (
                  <ImageIcon className="h-5 w-5 text-muted-foreground" aria-hidden />
                )}
                <LookTile url={look.url} />
                <span className="absolute left-1 top-1 rounded bg-background/85 px-1 text-[0.625rem] font-semibold uppercase tracking-wide text-foreground">
                  Generated
                </span>
              </span>
              <span className="block truncate px-1.5 py-1 text-[0.6875rem] text-muted-foreground">
                {look.name}
              </span>
            </ActionButton>
          );
        })}
      </div>
    </section>
  );
}

/** A look's lettering across its tile. */
function LookTile({ url }: { url: string }) {
  const trim = useTrimmed(url);
  if (!trim) return null;
  return (
    <span className="relative w-[90%]">
      <Lettering url={url} trimmed={trim} />
    </span>
  );
}
