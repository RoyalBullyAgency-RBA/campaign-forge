// A reel's cover picture: the picker of every picture the cover can use, with a search, whose
// photos and Upload, in a grid of a fixed height that scrolls, so a client with a thousand photos
// is still usable; and the 9:16 frame the picture is dragged and zoomed in.
import { Check, ImageIcon, Search, Upload, ZoomIn, ZoomOut } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Picture } from "@/functions/reels";
import { PHOTO_ACCEPT } from "@/lib/photos";
import {
  dragged,
  NO_CROP,
  samePicture,
  ZOOM,
  zoomed,
  type Crop,
  type HistoryEntry,
  type PictureRef,
} from "@/lib/reels";
import { cn } from "@/lib/utils";
import { ActionButton } from "@/ui/action";
import { HELP } from "@/ui/page";
import { useAction } from "@/ui/use-action";

/** Every picture, under every owner. */
const EVERYONE = "all";

/** A picture's name and whose it is, as its tile is called. */
const pictureTitle = (picture: Picture): string => `${picture.name} (${picture.owner})`;

/**
 * The pictures to pick the cover's from: a search by name or whose it is, Whose photos with how
 * many each has, Upload, which keeps an image for this reel and picks it, and the grid, which
 * scrolls inside its own fixed height.
 */
export function PicturePicker({
  pictures,
  picked,
  onPick,
  upload,
  disabled,
}: {
  pictures: Picture[];
  picked: PictureRef | null;
  onPick: (picture: Picture) => void;
  /** Keeps this file for the reel and picks it. */
  upload: (file: File) => Promise<void>;
  disabled: boolean;
}) {
  const [search, setSearch] = useState("");
  const [whose, setWhose] = useState(EVERYONE);
  const chooser = useRef<HTMLInputElement>(null);
  const { run: uploadNow, busy: uploading } = useAction(upload);

  const owners = [...new Set(pictures.map((picture) => picture.owner))];
  const words = search.trim().toLowerCase();
  const shown = pictures.filter(
    (picture) =>
      (whose === EVERYONE || picture.owner === whose) &&
      (words === "" || `${picture.name} ${picture.owner}`.toLowerCase().includes(words)),
  );
  const label = "Image to use as the picture";

  const onFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // The same file can be picked again.
    event.target.value = "";
    if (file) uploadNow(file);
  };

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-3 gap-2">
        <div className="relative min-w-0">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            aria-label={`Search: ${label}`}
            placeholder="Search"
            className="h-8 w-full pl-8"
            disabled={disabled}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <Select value={whose} onValueChange={setWhose} disabled={disabled}>
          <SelectTrigger aria-label="Whose photos" className="h-8 w-full min-w-0">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={EVERYONE}>All ({pictures.length})</SelectItem>
            {owners.map((owner) => (
              <SelectItem key={owner} value={owner}>
                {owner} ({pictures.filter((picture) => picture.owner === owner).length})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 min-w-0"
          disabled={disabled || uploading}
          onClick={() => chooser.current?.click()}
        >
          <Upload aria-hidden /> {uploading ? "Uploading…" : "Upload"}
        </Button>
        <input
          ref={chooser}
          type="file"
          accept={PHOTO_ACCEPT}
          hidden
          tabIndex={-1}
          aria-hidden
          onChange={onFile}
        />
      </div>
      <div className="h-[min(20rem,40vh)] overflow-y-auto rounded-md border bg-background/40 p-2">
        {shown.length === 0 ? (
          <p className={cn(HELP, "px-2 py-6 text-center")}>
            {pictures.length === 0
              ? "No photos on the Profile yet. Upload an image for this reel."
              : "No photos match."}
          </p>
        ) : (
          <div
            role="radiogroup"
            aria-label={label}
            className="grid grid-cols-[repeat(auto-fill,minmax(5.25rem,1fr))] gap-2"
          >
            {shown.map((picture) => {
              const on = samePicture(picture.ref, picked);
              const title = pictureTitle(picture);
              return (
                <ActionButton
                  key={`${picture.ref.from}:${picture.ref.file}`}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  aria-label={title}
                  title={title}
                  disabled={disabled}
                  onClick={() => onPick(picture)}
                  className={cn(
                    "min-w-0 overflow-hidden rounded-md border text-left outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default",
                    on ? "border-foreground ring-1 ring-foreground" : "hover:border-foreground/40",
                  )}
                >
                  <span className="relative flex aspect-square items-center justify-center bg-muted">
                    <ImageIcon className="h-5 w-5 text-muted-foreground" aria-hidden />
                    <img
                      src={picture.url}
                      alt=""
                      className="absolute inset-0 h-full w-full object-cover"
                    />
                    {on && (
                      <span className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-foreground text-background">
                        <Check className="h-3 w-3" strokeWidth={3} aria-hidden />
                      </span>
                    )}
                  </span>
                  <span className="block truncate px-1.5 py-1 text-[0.6875rem] text-muted-foreground">
                    {picture.owner}
                  </span>
                </ActionButton>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * The cover's History: every picture generated for the reel and every picture its cover was saved
 * with, each tagged Generated, Saved, or Generated · saved, the one in use ticked. One click puts
 * a picture back in use, as it sat when it was last saved. Nothing until there's one; a picture no
 * longer on the Profile isn't shown, as it can't be used.
 */
export function CoverHistory({
  entries,
  pictures,
  picked,
  onUse,
  disabled,
}: {
  entries: HistoryEntry[];
  /** Every picture the cover can use. */
  pictures: Picture[];
  picked: PictureRef | null;
  onUse: (entry: HistoryEntry) => void;
  disabled: boolean;
}) {
  const shown = entries.flatMap((entry) => {
    const picture = pictures.find((one) => samePicture(one.ref, entry.picture));
    return picture ? [{ entry, picture }] : [];
  });
  if (shown.length === 0) return null;
  return (
    <div className="space-y-1.5">
      <h4 className="text-xs font-medium text-muted-foreground">History</h4>
      <div className="max-h-[13.5rem] overflow-y-auto rounded-md border bg-background/40 p-2">
        <div
          role="radiogroup"
          aria-label="Pictures this reel generated or saved"
          className="grid grid-cols-[repeat(auto-fill,minmax(5.25rem,1fr))] gap-2"
        >
          {shown.map(({ entry, picture }) => {
            const on = samePicture(picture.ref, picked);
            // A generated picture's own name says it was generated.
            const title = picture.ref.from === "generated" ? picture.name : pictureTitle(picture);
            return (
              <ActionButton
                key={`${picture.ref.from}:${picture.ref.file}`}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={`${title}, ${entry.tag}`}
                title={title}
                disabled={disabled}
                onClick={() => onUse(entry)}
                className={cn(
                  "min-w-0 overflow-hidden rounded-md border text-left outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default",
                  on ? "border-foreground ring-1 ring-foreground" : "hover:border-foreground/40",
                )}
              >
                <span className="relative flex aspect-square items-center justify-center overflow-hidden bg-muted">
                  <ImageIcon className="h-5 w-5 text-muted-foreground" aria-hidden />
                  <img
                    src={picture.url}
                    alt=""
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                  <span className="absolute bottom-1 left-1 max-w-[calc(100%-0.5rem)] rounded bg-black/75 px-1 py-px text-[0.5625rem] font-medium uppercase leading-tight text-white">
                    {entry.tag}
                  </span>
                  {on && (
                    <span className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-foreground text-background">
                      <Check className="h-3 w-3" strokeWidth={3} aria-hidden />
                    </span>
                  )}
                </span>
                <span className="block truncate px-1.5 py-1 text-[0.6875rem] text-muted-foreground">
                  {picture.ref.from === "generated" ? picture.name : picture.owner}
                </span>
              </ActionButton>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** A picture filling its 9:16 frame as its crop has it. */
export function CroppedImage({ src, crop }: { src: string; crop: Crop }) {
  return (
    <img
      src={src}
      alt=""
      draggable={false}
      className="pointer-events-none absolute inset-0 h-full w-full select-none object-cover"
      style={{
        objectPosition: `${crop.x}% ${crop.y}%`,
        transform: `scale(${crop.zoom})`,
        transformOrigin: `${crop.x}% ${crop.y}%`,
      }}
    />
  );
}

/** How far one press of an arrow key moves the picture, as a part of the frame's width. */
const ARROW_STEP = 0.05;

/** How much one press of + or -, or of the zoom buttons, zooms. */
const ZOOM_STEP = 0.1;

/** How much the picture zooms for each pixel the wheel scrolls. */
const WHEEL_ZOOM = 0.0015;

/**
 * The picture in the cover's 9:16 frame: dragged to move it, scrolled or the slider to zoom it,
 * arrow keys and + or - too, and Reset to put it back centred and filling the frame. What's laid on
 * top of it, the hook, sits over the frame beside the picture, never inside it, so each is moved on
 * its own.
 */
export function CropFrame({
  src,
  name,
  crop,
  onChange,
  disabled,
  overlay,
}: {
  src: string;
  name: string;
  crop: Crop;
  onChange: (crop: Crop) => void;
  disabled: boolean;
  /** What's laid on the picture, placed in % of the frame, or nothing. */
  overlay?: ReactNode;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const latest = useRef({ crop, onChange, disabled });
  latest.current = { crop, onChange, disabled };
  const grab = useRef<{ x: number; y: number; from: Crop } | null>(null);

  // Scrolling over the picture zooms it rather than the page, which a listener React adds can't
  // stop: its wheel listeners are passive.
  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      const shown = latest.current;
      if (shown.disabled) return;
      event.preventDefault();
      shown.onChange({ ...shown.crop, zoom: zoomed(shown.crop.zoom - event.deltaY * WHEEL_ZOOM) });
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, []);

  const width = () => frame.current?.clientWidth || 1;
  const zoomBy = (by: number) => onChange({ ...crop, zoom: zoomed(crop.zoom + by) });
  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [ARROW_STEP, 0],
      ArrowRight: [-ARROW_STEP, 0],
      ArrowUp: [0, ARROW_STEP],
      ArrowDown: [0, -ARROW_STEP],
    };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      onChange(dragged(crop, move[0], move[1]));
    } else if (event.key === "+" || event.key === "=") {
      zoomBy(ZOOM_STEP);
    } else if (event.key === "-") {
      zoomBy(-ZOOM_STEP);
    }
  };
  const moved = crop.x !== NO_CROP.x || crop.y !== NO_CROP.y || crop.zoom !== NO_CROP.zoom;

  return (
    <div className="space-y-2">
      <div className="relative mx-auto aspect-[9/16] w-full">
        <div
          ref={frame}
          tabIndex={0}
          // Moved and zoomed by the keys a slider takes, so it's one, its value how it sits.
          role="slider"
          aria-label={`${name} in the cover. Drag to move it, scroll to zoom. Arrow keys and + or - work too.`}
          aria-valuemin={ZOOM.least}
          aria-valuemax={ZOOM.most}
          aria-valuenow={crop.zoom}
          aria-valuetext={`Zoom ${crop.zoom}, ${crop.x}% across and ${crop.y}% down in the frame`}
          onPointerDown={(event) => {
            if (disabled) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            grab.current = { x: event.clientX, y: event.clientY, from: crop };
          }}
          onPointerMove={(event) => {
            const from = grab.current;
            if (!from) return;
            onChange(
              dragged(
                from.from,
                (event.clientX - from.x) / width(),
                (event.clientY - from.y) / width(),
              ),
            );
          }}
          onPointerUp={() => {
            grab.current = null;
          }}
          onPointerCancel={() => {
            grab.current = null;
          }}
          onKeyDown={onKey}
          className="absolute inset-0 cursor-grab touch-none select-none overflow-hidden rounded-xl border bg-muted shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
        >
          <CroppedImage src={src} crop={crop} />
        </div>
        {overlay && (
          <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl">
            {overlay}
          </div>
        )}
      </div>
      <div className="flex items-center gap-2">
        <Button
          size="icon"
          variant="ghost"
          className="h-7 w-7 shrink-0"
          aria-label="Zoom out"
          disabled={disabled || crop.zoom <= ZOOM.least}
          onClick={() => zoomBy(-ZOOM_STEP)}
        >
          <ZoomOut aria-hidden />
        </Button>
        <input
          type="range"
          aria-label="Zoom"
          min={ZOOM.least}
          max={ZOOM.most}
          step={0.05}
          disabled={disabled}
          value={crop.zoom}
          onChange={(event) => onChange({ ...crop, zoom: zoomed(Number(event.target.value)) })}
          className="h-7 min-w-0 flex-1 accent-[hsl(var(--foreground))]"
        />
        <Button
          size="icon"
          variant="ghost"
          className="h-7 w-7 shrink-0"
          aria-label="Zoom in"
          disabled={disabled || crop.zoom >= ZOOM.most}
          onClick={() => zoomBy(ZOOM_STEP)}
        >
          <ZoomIn aria-hidden />
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="h-7 shrink-0 px-2"
          disabled={disabled || !moved}
          onClick={() => onChange(NO_CROP)}
        >
          Reset
        </Button>
      </div>
      <p className={cn(HELP, "text-center")}>
        Drag the picture to move it, scroll to zoom.
        {overlay ? " Drag the hook to move it, its corner to resize it." : ""}
      </p>
    </div>
  );
}
