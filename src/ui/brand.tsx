// A client's Brand card on its Profile: a logo for light backgrounds and one for dark, and its
// colours, each with its role. Edit opens it to pick logos, say which backgrounds each is for, and
// add, change or remove colours; Save brand keeps it all at once, and Cancel leaves it as it was.
import { useRouter } from "@tanstack/react-router";
import { Pencil, Plus, X } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveBrand } from "@/functions/brand";
import type { ClientProfile } from "@/functions/clients";
import {
  asLogo,
  brandForm,
  COLOURS_MAX,
  headOf,
  hexOf,
  LOGO_ACCEPT,
  ROLE_LENGTH,
  SHADE_LABEL,
  SHADES,
  type Brand,
  type Colour,
  type Placed,
  type Shade,
} from "@/lib/brand";
import { showError } from "@/lib/show-error";
import { cn } from "@/lib/utils";
import { ActionForm } from "@/ui/action";
import { Panel, SettingRow } from "@/ui/page";
import { Picker } from "@/ui/picker";
import { useAction } from "@/ui/use-action";

const BRAND = {
  title: "Brand",
  description: "Files and colors the team can reach for. Nothing here is required.",
};

const LOGOS = { label: "Logos", description: "One for light backgrounds, one for dark." };
const COLOURS = { label: "Colors", description: "Each with its role." };

/** A row's label, with "optional" after it. */
function Optional({ children }: { children: string }) {
  return (
    <>
      {children}
      <span className="ml-1.5 text-xs font-normal text-muted-foreground">optional</span>
    </>
  );
}

const BOX = "w-full rounded-md border px-3 py-1.5 text-sm";

function NotAdded() {
  return <p className={cn(BOX, "border-dashed text-muted-foreground")}>Not added</p>;
}

/** A logo on the background it's for, so a light one shows as it will on white. */
function Thumbnail({ src, shade, alt }: { src: string; shade: Shade; alt: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-8 w-10 shrink-0 items-center justify-center overflow-hidden rounded border",
        shade === "light" ? "bg-white" : "bg-black",
      )}
    >
      <img src={src} alt={alt} className="max-h-full max-w-full object-contain" />
    </span>
  );
}

const logoAlt = (shade: Shade) => `Logo for ${shade} backgrounds`;

/** What a logo or colour is for, on a small badge at the end of its row. */
function RoleBadge({ children }: { children: string }) {
  return (
    <span className="ml-auto shrink-0 rounded-md border px-1.5 py-0.5 text-xs font-medium">
      {children}
    </span>
  );
}

function Swatch({ hex }: { hex: string }) {
  return (
    <span
      aria-hidden
      className="h-5 w-5 shrink-0 rounded border border-white/20"
      style={{ backgroundColor: hex }}
    />
  );
}

export function BrandCard({
  client,
  open,
  show,
}: {
  client: ClientProfile;
  /** The Profile's card that's open, if any. One is open at a time. */
  open: string | null;
  show: (card: "brand" | null) => unknown;
}) {
  if (open === "brand") return <BrandForm client={client} close={() => show(null)} />;
  const { logos, colours } = client.brand;
  const held = SHADES.flatMap((shade) => {
    const logo = logos[shade];
    return logo ? [{ shade, ...logo }] : [];
  });
  return (
    <Panel
      {...BRAND}
      actions={
        open === null && (
          <Button variant="outline" size="sm" onClick={() => show("brand")}>
            <Pencil aria-hidden />
            Edit
          </Button>
        )
      }
    >
      <SettingRow label={<Optional>{LOGOS.label}</Optional>} description={LOGOS.description}>
        <div className="w-full md:max-w-[32rem]">
          {held.length === 0 ? (
            <NotAdded />
          ) : (
            <ul aria-label="Logos" className="space-y-2">
              {held.map((logo) => (
                <li key={logo.shade} className={cn(BOX, "flex items-center gap-3 bg-background")}>
                  <Thumbnail src={logo.url} shade={logo.shade} alt={logoAlt(logo.shade)} />
                  <span className="min-w-0 truncate font-medium">{logo.name}</span>
                  <RoleBadge>{SHADE_LABEL[logo.shade]}</RoleBadge>
                </li>
              ))}
            </ul>
          )}
        </div>
      </SettingRow>
      <SettingRow label={<Optional>{COLOURS.label}</Optional>} description={COLOURS.description}>
        <div className="w-full md:max-w-[32rem]">
          {colours.length === 0 ? (
            <NotAdded />
          ) : (
            <ul aria-label="Colors" className="space-y-2">
              {colours.map((colour, at) => (
                <li
                  // A brand may list one colour twice, in two roles.
                  key={`${at}-${colour.hex}`}
                  className={cn(BOX, "flex items-center gap-3 bg-background")}
                >
                  <Swatch hex={colour.hex} />
                  <span className="font-medium">{colour.hex}</span>
                  <RoleBadge>{colour.role}</RoleBadge>
                </li>
              ))}
            </ul>
          )}
        </div>
      </SettingRow>
    </Panel>
  );
}

/** A logo on the open card: one the client holds, or a file just picked. */
type LogoRow = {
  key: string;
  shade: Shade;
  name: string;
  preview: string;
  /** The held logo's shade when the card opened, or the file picked. */
  source: Shade | File;
};

/** A colour on the open card, as typed. */
type ColourRow = { key: string; hex: string; role: string };

const heldLogos = (brand: Brand): LogoRow[] =>
  SHADES.flatMap((shade) => {
    const logo = brand.logos[shade];
    return logo
      ? [{ key: `held-${shade}`, shade, name: logo.name, preview: logo.url, source: shade }]
      : [];
  });

const heldColours = (brand: Brand): ColourRow[] =>
  brand.colours.map((colour, at) => ({ key: `held-${at}`, ...colour }));

/** The colours as they'd be saved, or null while one isn't a colour or has no role. */
function coloursOf(rows: ColourRow[]): Colour[] | null {
  const colours: Colour[] = [];
  for (const row of rows) {
    const hex = hexOf(row.hex);
    const role = row.role.trim();
    if (hex === null || role === "") return null;
    colours.push({ hex, role });
  }
  return colours;
}

const sameColours = (a: Colour[], b: Colour[]): boolean =>
  a.length === b.length &&
  a.every((colour, at) => colour.hex === b[at]?.hex && colour.role === b[at]?.role);

/** What a save puts in each place, from the logos on the open card. */
function placed(rows: LogoRow[]): Record<Shade, Placed> {
  const place = (shade: Shade): Placed => rows.find((row) => row.shade === shade)?.source ?? "none";
  return { light: place("light"), dark: place("dark") };
}

/** The open Brand card: the logos and colours as they're held, to change and save, or leave. */
function BrandForm({ client, close }: { client: ClientProfile; close: () => unknown }) {
  const router = useRouter();
  // What was held when the card opened: a save is made over it, and Cancel goes back to it.
  const [opened] = useState(() => ({
    logos: heldLogos(client.brand),
    colours: heldColours(client.brand),
    version: client.version,
  }));
  const [logos, setLogos] = useState(opened.logos);
  const [colours, setColours] = useState(opened.colours);
  const [refused, setRefused] = useState<string | null>(null);
  const [unfinished, setUnfinished] = useState(false);
  const chooser = useRef<HTMLInputElement>(null);
  const counter = useRef(0);
  const nextKey = () => {
    counter.current += 1;
    return `new-${counter.current}`;
  };

  // A picked file's preview is a link the browser made for it, let go once the card closes.
  const previews = useRef<string[]>([]);
  useEffect(() => {
    const made = previews.current;
    return () => {
      for (const preview of made) URL.revokeObjectURL(preview);
    };
  }, []);

  const shades = placed(logos);
  const typed = coloursOf(colours);
  const logosChanged = SHADES.some((shade) => shades[shade] !== placed(opened.logos)[shade]);
  const coloursChanged = typed === null || !sameColours(typed, coloursOf(opened.colours) ?? []);
  const changed = logosChanged || coloursChanged;

  const { run: pick, busy: picking } = useAction(async (files: File[]) => {
    setRefused(null);
    const added: LogoRow[] = [];
    const free = SHADES.filter((shade) => !logos.some((row) => row.shade === shade));
    for (const file of files) {
      const checked = asLogo(file.name, file.size, await headOf(file));
      if (!checked.ok) {
        setRefused(checked.error);
        continue;
      }
      const shade = free.shift();
      if (shade === undefined) {
        setRefused(
          "A client has one logo for light backgrounds and one for dark. Remove one to add another.",
        );
        break;
      }
      const preview = URL.createObjectURL(file);
      previews.current.push(preview);
      added.push({ key: nextKey(), shade, name: file.name, preview, source: file });
    }
    setLogos([...logos, ...added]);
  });

  const onFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])];
    // The same file can be picked again once it's removed.
    event.target.value = "";
    pick(files);
  };

  // Picking the other shade for one logo gives the other logo this one's.
  const reshade = (key: string, shade: Shade) =>
    setLogos(
      logos.map((row) => {
        if (row.key === key) return { ...row, shade };
        if (row.shade === shade) return { ...row, shade: shade === "light" ? "dark" : "light" };
        return row;
      }),
    );

  const changeColour = (key: string, change: Partial<ColourRow>) =>
    setColours(colours.map((row) => (row.key === key ? { ...row, ...change } : row)));

  const save = async () => {
    if (typed === null) {
      setUnfinished(true);
      return;
    }
    const saved = await saveBrand({
      data: brandForm({ id: client.id, version: opened.version, ...shades, colours: typed }),
    });
    if (!saved.ok) {
      showError(saved.error);
      return;
    }
    await router.invalidate();
    await close();
    toast.success("Brand saved");
  };

  return (
    <ActionForm onSubmit={save}>
      <Panel
        {...BRAND}
        actions={
          <>
            <Button type="button" variant="ghost" size="sm" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={!changed}>
              Save brand
            </Button>
          </>
        }
      >
        <SettingRow label={<Optional>{LOGOS.label}</Optional>} description={LOGOS.description}>
          <div className="w-full space-y-2 md:max-w-[32rem]">
            {logos.length > 0 && (
              <ul aria-label="Logos" className="space-y-2">
                {logos.map((row) => (
                  <li key={row.key} className="flex items-center gap-3">
                    <Thumbnail src={row.preview} shade={row.shade} alt={logoAlt(row.shade)} />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{row.name}</span>
                    <Picker
                      name={`Role for ${row.name}`}
                      value={row.shade}
                      choices={SHADES.map((shade) => ({ value: shade, label: SHADE_LABEL[shade] }))}
                      onPick={(shade) => reshade(row.key, shade)}
                      className="w-28"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove ${row.name}`}
                      title="Remove logo"
                      className="h-9 w-9 shrink-0 text-muted-foreground"
                      onClick={() => setLogos(logos.filter((other) => other.key !== row.key))}
                    >
                      <X aria-hidden />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            {logos.length < SHADES.length && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={picking}
                onClick={() => chooser.current?.click()}
              >
                <Plus aria-hidden />
                Add logo
              </Button>
            )}
            <input
              ref={chooser}
              type="file"
              accept={LOGO_ACCEPT}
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
        </SettingRow>
        <SettingRow label={<Optional>{COLOURS.label}</Optional>} description={COLOURS.description}>
          <div className="w-full space-y-2 md:max-w-[32rem]">
            {colours.length > 0 && (
              <ul aria-label="Colors" className="space-y-2">
                {colours.map((row, at) => {
                  const hex = hexOf(row.hex);
                  const name = `Color ${at + 1}`;
                  return (
                    <li key={row.key} className="flex items-center gap-2">
                      <input
                        type="color"
                        aria-label={`Pick ${name.toLowerCase()}`}
                        className="h-9 w-9 shrink-0 cursor-pointer rounded-md border bg-transparent p-1"
                        value={(hex ?? "#000000").toLowerCase()}
                        onChange={(event) =>
                          changeColour(row.key, { hex: event.target.value.toUpperCase() })
                        }
                      />
                      <Input
                        aria-label={name}
                        aria-invalid={unfinished && hex === null}
                        className="h-9 w-32 shrink-0"
                        autoComplete="off"
                        spellCheck={false}
                        maxLength={7}
                        placeholder="#0E7490"
                        value={row.hex}
                        onChange={(event) => changeColour(row.key, { hex: event.target.value })}
                      />
                      <Input
                        aria-label={`Role for ${hex ?? name.toLowerCase()}`}
                        aria-invalid={unfinished && row.role.trim() === ""}
                        className="h-9 min-w-0 flex-1"
                        autoComplete="off"
                        maxLength={ROLE_LENGTH}
                        placeholder="Main, Accent"
                        value={row.role}
                        onChange={(event) => changeColour(row.key, { role: event.target.value })}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove ${name.toLowerCase()}`}
                        title="Remove color"
                        className="h-9 w-9 shrink-0 text-muted-foreground"
                        onClick={() => setColours(colours.filter((other) => other.key !== row.key))}
                      >
                        <X aria-hidden />
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
            {colours.length < COLOURS_MAX && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setColours([...colours, { key: nextKey(), hex: "", role: "" }])}
              >
                <Plus aria-hidden />
                Add color
              </Button>
            )}
            {unfinished && typed === null && (
              <p role="alert" className="text-sm text-red-400">
                Write each color as # and six digits, like #0E7490, and give it a role.
              </p>
            )}
          </div>
        </SettingRow>
      </Panel>
    </ActionForm>
  );
}
