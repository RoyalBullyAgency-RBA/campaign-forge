// Reference objects a test puts on a client of its own, as a teammate would have added them on its
// Profile: a name, and photos kept in the photos bucket.
import { admin, keptPhotos, type Photo } from "./people";

/** An object on this client, added after any it already has. Its id. */
export async function newObject(client: string, name: string, photos: Photo[]): Promise<string> {
  const { data, error } = await admin()
    .from("reference_objects")
    .insert({ client_id: client, name, photos: await keptPhotos(client, photos) })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return data.id;
}
