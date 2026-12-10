// What a client's page shows when its address names no client: a mistyped one, or one deleted.
import { notFound } from "@tanstack/react-router";

/** Shows the page for an address with nothing at it, in place of a client's page. */
export function noSuchClient(): never {
  notFound({ throw: true });
  throw new Error("notFound() throws when it's asked to.");
}
