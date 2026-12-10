// A client's logos' files, kept in Storage's logos bucket under the client's id, and the Brand as
// a Profile reads it, with a link signed for each logo. Only teammates reach the bucket
// (supabase/migrations/).
import { COLOURS, type Brand, type Logo } from "@/lib/brand";

import { must, ok, type Db } from "./db";

const BUCKET = "logos";

/** How long a link to a logo, signed for one read of a Profile, keeps working. */
const LINK_SECONDS = 24 * 60 * 60;

/** The Brand's columns, as a client's row holds them. */
export const BRAND_COLUMNS =
  "logo_light_file, logo_light_name, logo_dark_file, logo_dark_name, colours";

export type BrandRow = {
  logo_light_file: string | null;
  logo_light_name: string | null;
  logo_dark_file: string | null;
  logo_dark_name: string | null;
  colours: unknown;
};

/** A client's Brand, with a link signed for each of its logos. */
export async function brandOf(db: Db, row: BrandRow): Promise<Brand> {
  const logo = async (file: string | null, name: string | null): Promise<Logo | null> => {
    if (file === null || name === null) return null;
    const signed = must(await db.storage.from(BUCKET).createSignedUrl(file, LINK_SECONDS));
    return { name, url: signed.signedUrl };
  };
  const [light, dark] = await Promise.all([
    logo(row.logo_light_file, row.logo_light_name),
    logo(row.logo_dark_file, row.logo_dark_name),
  ]);
  return { logos: { light, dark }, colours: COLOURS.parse(row.colours) };
}

/** Keeps a logo's file under its client, and says where. */
export async function keepLogo(db: Db, client: string, file: File, type: string): Promise<string> {
  const path = `${client}/${crypto.randomUUID()}`;
  must(await db.storage.from(BUCKET).upload(path, file, { contentType: type }));
  return path;
}

/** Removes logos' files that no client holds any more. */
export async function removeLogos(db: Db, files: (string | null)[]): Promise<void> {
  const gone = files.filter((file) => file !== null);
  if (gone.length > 0) ok(await db.storage.from(BUCKET).remove(gone));
}
