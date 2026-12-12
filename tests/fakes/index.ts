// Every outside service's fake. A ticket that first talks to a service writes its fake in this
// folder and adds it to this list; that is all the wiring there is. The check, scripts/test.ts and
// scripts/dev.ts then give it a port, serve it, and start the app with the settings it names
// (tests/support/fakes.ts), so the app's door in src/server/services/ calls the fake.
//
// A journey's fake is served in the journey's own process: a test changes the fake's state by
// calling the fake's own functions, and the app reaches it over HTTP. Node runs this file as it
// is, for the scripts, so an import here, and in whatever it imports, names its file with `.ts`
// and uses no `@/` path.
import type { Fake } from "../support/fakes.ts";
import { elevenLabs } from "./elevenlabs.ts";
import { leonardo } from "./leonardo.ts";

export const FAKES: Fake[] = [elevenLabs, leonardo];
