// The client a page shows, and which of its cards is being edited.
import { createContext, useContext } from "react";

import { keys, useWrite } from "@/data/queries";
import type { Client, Photo } from "@/domain/clients";

import type { DraftPhoto } from "./photos";

// ---- The loaded client, for every part of its pages ----

type Loaded = { client: Client; urls: Record<string, string> };
export const ClientCtx = createContext<Loaded | null>(null);

export function useLoaded(): Loaded {
  const v = useContext(ClientCtx);
  if (!v) throw new Error("useLoaded outside a client page");
  return v;
}

// ---- One card in edit mode at a time, across the whole profile ----

type EditLock = { editing: string | null; start: (id: string) => void; stop: () => void };
export const EditCtx = createContext<EditLock>({
  editing: null,
  start: () => undefined,
  stop: () => undefined,
});
export const useEditLock = () => useContext(EditCtx);

/** Writes to this client, refreshing it and the client list once they succeed. */
export function useClientWrite<A extends unknown[], R>(write: (...args: A) => Promise<R>) {
  const { client } = useLoaded();
  return useWrite(write, () => [keys.client(client.id), keys.clients]);
}

export const storedPhotos = (photos: Photo[], urls: Record<string, string>): DraftPhoto[] =>
  photos.map((p) => ({
    key: p.id,
    name: p.fileName,
    url: urls[p.storagePath],
    input: { kind: "stored", storagePath: p.storagePath, fileName: p.fileName },
  }));
