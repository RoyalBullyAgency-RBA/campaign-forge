import { createFileRoute } from "@tanstack/react-router";

// Every page of one client. The frame finds the client from this route's address, and shows
// that client's pages in the sidebar and its name in the switcher.
export const Route = createFileRoute("/_team/clients/$client")({});
