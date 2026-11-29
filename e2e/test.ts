import { expect, test as base, type BrowserContext, type ConsoleMessage, type Page } from "@playwright/test";
import { FakeBackend } from "./fake/backend";
import { FAKE_SESSION_KEY } from "./fake/host";
import { asAccount, type SeedUser } from "./seed";

interface Fixtures {
  backend: FakeBackend;
  /** The signed-in user, who has no data unless the test makes some. */
  user: SeedUser;
  /** A page signed in as `user`. */
  app: Page;
  /** Console errors the test brings about on purpose. Each must be printed. */
  consoleErrors: string[];
  /** Errors the page throws today. Each must be thrown. */
  pageErrors: string[];
}

const LIMIT = 300;
const shorten = (message: string) => (message.length > LIMIT ? `${message.slice(0, LIMIT)}…` : message);

/** Each message once, with how often it came. */
function counted(messages: string[]): string[] {
  const counts = new Map<string, number>();
  for (const message of messages) counts.set(message, (counts.get(message) ?? 0) + 1);
  return [...counts].map(([message, count]) => (count === 1 ? message : `${message} (${String(count)} times)`));
}

/**
 * Lets each open page run what it already queued, such as a callback that throws, so that its error
 * reaches the listeners before the test is judged: a page answers only after the timers queued first.
 */
async function drain(context: BrowserContext): Promise<void> {
  await Promise.all(
    context.pages().map(async (page) => {
      try {
        await page.evaluate(
          () =>
            new Promise<void>((done) => {
              setTimeout(done);
            }),
        );
      } catch {
        // A page that closed or went away has nothing left to report.
      }
    }),
  );
}

function unexpected(kind: string, happened: string[], expected: string[]): string[] {
  return [
    ...counted(happened.filter((message) => !expected.includes(message))).map((message) => `${kind}: ${message}`),
    ...expected.filter((message) => !happened.includes(message)).map((message) => `missing ${kind}: ${message}`),
  ];
}

export const test = base.extend<Fixtures>({
  consoleErrors: async ({ backend }, provide) => {
    await provide(backend.consoleErrors);
  },

  pageErrors: async ({ backend }, provide) => {
    await provide(backend.pageErrors);
  },

  backend: [
    async ({ context, baseURL }, provide) => {
      const backend = new FakeBackend(new URL(baseURL ?? ""));
      const printed: string[] = [];
      const thrown: string[] = [];
      await backend.attach(context);
      context.on("console", (message: ConsoleMessage) => {
        if (message.type() === "error") printed.push(shorten(message.text()));
      });
      context.on("weberror", (error) => {
        thrown.push(shorten(String(error.error())));
      });

      await provide(backend);
      await backend.settle();
      await drain(context);

      // What the fake does not know comes first: the errors in the page only follow from it.
      const problems =
        backend.problems.length > 0
          ? backend.problems
          : [
              ...unexpected("page error", thrown, backend.pageErrors),
              ...unexpected("console error", printed, backend.consoleErrors),
            ];
      const shown = problems.slice(0, 5).map(shorten);
      if (problems.length > shown.length) shown.push(`and ${String(problems.length - shown.length)} more`);
      if (shown.length > 0) throw new Error(shown.join("\n"));
    },
    // A test that does not ask for it is watched too.
    { auto: true },
  ],

  user: async ({ backend }, provide) => {
    await provide(asAccount(backend, { email: "ada@example.com", full_name: "Ada Lovelace" }));
  },

  app: async ({ backend, page, user }, provide) => {
    await signIn(page, backend, user.id);
    await provide(page);
  },
});

/** Starts the page signed in, as if the user had signed in before. */
export async function signIn(page: Page, backend: FakeBackend, userId: string): Promise<void> {
  const session = JSON.stringify(backend.auth.session(userId));
  await page.addInitScript(
    ({ key, value }) => {
      // Only the first time, so that a page that signs out stays signed out.
      if (sessionStorage.getItem("signed in") !== null) return;
      sessionStorage.setItem("signed in", "once");
      localStorage.setItem(key, value);
    },
    { key: FAKE_SESSION_KEY, value: session },
  );
}

/** What the browser prints for a request that fails with a status. */
export const failedRequest = (status: number, reason: string) =>
  `Failed to load resource: the server responded with a status of ${String(status)} (${reason})`;

/** A toast with exactly this text. */
export const toast = (page: Page, message: string) =>
  page.locator("[data-sonner-toast]").getByText(message, { exact: true });

export { expect };
