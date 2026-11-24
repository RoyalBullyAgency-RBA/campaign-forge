import { displayName } from "./fields";
import * as store from "./store";
import { DataError, type Client, type ClientImage, type ClientInput } from "./types";
import { cleaned, clientIssues, imageProblem } from "./validation";

// Image files by image id: those just chosen and those read from the browser. An id's file never
// changes, so its address is made once and reused.
const files = new Map<string, { file: Blob; url: string }>();

function keep(id: string, file: Blob): string {
  const kept = files.get(id);
  if (kept) return kept.url;
  const url = URL.createObjectURL(file);
  files.set(id, { file, url });
  return url;
}

function fromStore({ files: stored, ...client }: store.StoredClient): Client {
  const shown: Client = { ...client };
  for (const field of store.IMAGE_FIELDS) {
    shown[field] = client[field].map((image) => ({ ...image, url: keep(image.id, stored[image.id]) }));
  }
  return shown;
}

function toStore(client: Client): store.StoredClient {
  const record: store.StoredClient = { ...client, files: {} };
  for (const field of store.IMAGE_FIELDS) {
    record[field] = client[field].map((image) => {
      const kept = files.get(image.id);
      if (!kept) {
        const message = `${image.name} is no longer available. Add it again.`;
        throw new DataError("invalid", message, [{ field, message }]);
      }
      record.files[image.id] = kept.file;
      return { ...image, url: "" };
    });
  }
  return record;
}

function checked(input: ClientInput): ClientInput {
  const issues = clientIssues(input);
  if (issues.length) throw new DataError("invalid", issues[0].message, issues);
  return cleaned(input);
}

const gone = () =>
  new DataError("not-found", "This client doesn't exist. It may have been deleted.");

/**
 * Checks a chosen file and turns it into an image for a draft. Rejects with the reason when it's
 * the wrong type, too large, or can't be opened. Nothing is saved until the client is.
 */
export async function prepareImage(file: File): Promise<ClientImage> {
  const refused = imageProblem(file);
  if (refused) throw new DataError("invalid", refused);
  try {
    (await createImageBitmap(file)).close();
  } catch {
    throw new DataError("invalid", `${file.name} can't be opened as an image.`);
  }
  const id = crypto.randomUUID();
  return { id, name: file.name, type: file.type, size: file.size, url: keep(id, file) };
}

/** Every client, by name. */
export async function listClients(): Promise<Client[]> {
  const clients = (await store.readAll()).map(fromStore);
  return clients.sort((a, b) => displayName(a).localeCompare(displayName(b)));
}

/** One client, or null when it doesn't exist. */
export async function getClient(id: string): Promise<Client | null> {
  const record = await store.readOne(id);
  return record ? fromStore(record) : null;
}

export async function createClient(input: ClientInput): Promise<Client> {
  const now = new Date().toISOString();
  const client = { ...checked(input), id: crypto.randomUUID(), createdAt: now, updatedAt: now };
  await store.write(toStore(client));
  return client;
}

export async function updateClient(id: string, input: ClientInput): Promise<Client> {
  const fields = checked(input);
  const existing = await store.readOne(id);
  if (!existing) throw gone();
  const updatedAt = new Date().toISOString();
  const client = { ...fields, id, createdAt: existing.createdAt, updatedAt };
  await store.write(toStore(client));
  return client;
}

export async function deleteClient(id: string): Promise<void> {
  if (!(await store.readOne(id))) throw gone();
  await store.remove(id);
}
