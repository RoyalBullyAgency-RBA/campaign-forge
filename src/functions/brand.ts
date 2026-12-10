// A client's Brand: its logo for light backgrounds and its logo for dark, and its colours with
// their roles. Anyone on the team saves it, over the version they read, as they do the client's
// business facts. The database holds who may (supabase/migrations/).
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { asLogo, COLOURS, headOf, logoName, SHADES, type Shade } from "@/lib/brand";
import { failure, success, type Result } from "@/lib/result";
import { maybe } from "@/server/db";
import { BRAND_COLUMNS, keepLogo, removeLogos } from "@/server/logos";
import { someone } from "@/server/session";

/** Where a save puts a logo, as brandForm() in src/lib/brand.ts sends it. */
const PLACED = z.union([z.enum(["light", "dark", "none"]), z.instanceof(File)]);

/** The colours, sent as JSON text beside the files. */
const COLOURS_SENT = z.string().transform((text, context): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    context.addIssue({ code: "custom", message: "The colours aren't JSON." });
    return z.NEVER;
  }
});

const BRAND_SAVE = z.object({
  id: z.uuid(),
  version: z
    .string()
    .transform((text) => Number(text))
    .pipe(z.number().int()),
  light: PLACED,
  dark: PLACED,
  colours: COLOURS_SENT.pipe(COLOURS),
});

/** What a save made over a version someone else has already saved over is told. */
const SAVED_FIRST = "Someone else saved this client first. Reload the page to see their changes.";

type Kept = { file: string; name: string } | null;

export const saveBrand = createServerFn({ method: "POST" })
  .validator(
    z
      .instanceof(FormData)
      .transform((form) => Object.fromEntries(form))
      .pipe(BRAND_SAVE),
  )
  .handler(async ({ data }): Promise<Result<null>> => {
    const person = await someone();
    const held = maybe(
      await person.db
        .from("clients")
        .select(BRAND_COLUMNS)
        .eq("id", data.id)
        .eq("version", data.version)
        .maybeSingle(),
    );
    if (!held) return failure(SAVED_FIRST);
    const holds: Record<Shade, Kept> = {
      light:
        held.logo_light_file !== null && held.logo_light_name !== null
          ? { file: held.logo_light_file, name: held.logo_light_name }
          : null,
      dark:
        held.logo_dark_file !== null && held.logo_dark_name !== null
          ? { file: held.logo_dark_file, name: held.logo_dark_name }
          : null,
    };

    // Every picked file is checked before any is kept, so a refused one keeps nothing.
    const picked: { shade: Shade; file: File; type: string }[] = [];
    for (const shade of SHADES) {
      const file = data[shade];
      if (!(file instanceof File)) continue;
      const checked = asLogo(file.name, file.size, await headOf(file));
      if (!checked.ok) return failure(checked.error);
      picked.push({ shade, file, type: checked.value });
    }

    const placed: Record<Shade, Kept> = { light: null, dark: null };
    for (const shade of SHADES) {
      const choice = data[shade];
      if (choice === "light" || choice === "dark") placed[shade] = holds[choice];
    }
    const uploaded: string[] = [];
    for (const { shade, file, type } of picked) {
      const path = await keepLogo(person.db, data.id, file, type);
      uploaded.push(path);
      placed[shade] = { file: path, name: logoName(file.name) };
    }

    const saved = maybe(
      await person.db
        .from("clients")
        .update({
          logo_light_file: placed.light?.file ?? null,
          logo_light_name: placed.light?.name ?? null,
          logo_dark_file: placed.dark?.file ?? null,
          logo_dark_name: placed.dark?.name ?? null,
          colours: data.colours,
          version: data.version + 1,
        })
        .eq("id", data.id)
        .eq("version", data.version)
        .select("id")
        .maybeSingle(),
    );
    if (!saved) {
      await removeLogos(person.db, uploaded);
      return failure(SAVED_FIRST);
    }
    // The logos it no longer holds go with the save.
    const kept = new Set(SHADES.map((shade) => placed[shade]?.file));
    await removeLogos(
      person.db,
      SHADES.flatMap((shade) => {
        const file = holds[shade]?.file;
        return file !== undefined && !kept.has(file) ? [file] : [];
      }),
    );
    return success(null);
  });
