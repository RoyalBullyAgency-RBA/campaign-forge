// Where part 1 keeps clients: this browser's IndexedDB, one record per client with its images.
import { DataError, type Client } from "./types";

export const DB_NAME = "campaign-forge-v2";
export const DB_VERSION = 1;
export const STORE = "clients";

export const IMAGE_FIELDS = ["ownerPhotos", "logos", "referenceImages"] as const;

/** A client with every image's `url` left empty and its file beside it, by image id. */
export type StoredClient = Client & { files: Record<string, Blob> };

type Doing = "open" | "save" | "delete";

let opened: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  opened ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: "id" });
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const forget = () => {
        opened = null;
      };
      db.onversionchange = () => {
        db.close();
        forget();
      };
      db.onclose = forget;
      resolve(db);
    };
  }).catch((error: unknown) => {
    opened = null;
    throw error;
  });
  return opened;
}

function problem(error: unknown, doing: Doing): DataError {
  if ((error as Error | null)?.name === "QuotaExceededError") {
    return new DataError(
      "storage-full",
      "This browser has no room left. Remove some images and try again.",
    );
  }
  return new DataError(
    "storage-unavailable",
    doing === "open"
      ? "This browser couldn't open its saved clients. Try again."
      : `This browser couldn't ${doing} the client. Try again.`,
  );
}

async function run<T>(
  doing: Doing,
  work: (store: IDBObjectStore) => IDBRequest<T>,
  /** More to do with the answer, in the same transaction. */
  next?: (store: IDBObjectStore, answer: T) => void,
): Promise<T> {
  try {
    const db = await open();
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE, doing === "open" ? "readonly" : "readwrite");
      const store = transaction.objectStore(STORE);
      const request = work(store);
      if (next) {
        request.onsuccess = () => {
          try {
            next(store, request.result);
          } catch (error) {
            reject(error);
            transaction.abort();
          }
        };
      }
      // Saved only once the whole transaction is, which is also where a full disk shows up.
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error ?? request.error);
    });
  } catch (error) {
    throw problem(error, doing);
  }
}

export const readAll = () => run<StoredClient[]>("open", (store) => store.getAll());
export const readOne = (id: string) =>
  run<StoredClient | undefined>("open", (store) => store.get(id));
export const add = (record: StoredClient) => run("save", (store) => store.add(record));
/** Replaces what's kept, unless it has been deleted. Resolves to what it replaced, if anything. */
export const replace = (record: StoredClient) =>
  run<StoredClient | undefined>(
    "save",
    (store) => store.get(record.id),
    (store, kept) => {
      if (kept) store.put({ ...record, createdAt: kept.createdAt });
    },
  );
export const remove = (id: string) => run("delete", (store) => store.delete(id));
