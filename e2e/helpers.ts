// What the v2 browser tests share besides the fake backend.
import type { Page } from "@playwright/test";
import { emptyClient } from "../src/v2/data/fields";
import { DB_NAME, DB_VERSION, IMAGE_FIELDS, STORE, type StoredClient } from "../src/v2/data/store";
import type { ClientInput } from "../src/v2/data/types";
import { expect } from "./fake-backend";

/** A made-up client to start a test with. Images are added through the screens. */
export type SeedClient = Partial<ClientInput> & { id: string };

/**
 * Puts clients in this browser the way the app keeps them. Run it before the test's first
 * `page.goto`; the app then reads them as if they had been saved earlier.
 */
export async function seedClients(page: Page, clients: SeedClient[]) {
  const records = clients.map(
    (client): StoredClient => ({
      ...emptyClient(),
      createdAt: "2026-11-01T09:00:00.000Z",
      updatedAt: "2026-11-01T09:00:00.000Z",
      ...client,
      files: {},
    }),
  );
  // A blank page at the app's own address, so the app isn't running while its data is written.
  await page.route("**/seed-clients", (route) =>
    route.fulfill({ contentType: "text/html", body: "<title>Seeding</title>" }),
  );
  await page.goto("/seed-clients");
  await page.evaluate(
    ({ name, version, store, rows }) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open(name, version);
        open.onupgradeneeded = () => open.result.createObjectStore(store, { keyPath: "id" });
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const writing = open.result.transaction(store, "readwrite");
          for (const row of rows) writing.objectStore(store).put(row);
          writing.onabort = () => reject(writing.error);
          writing.oncomplete = () => {
            open.result.close();
            resolve();
          };
        };
      }),
    { name: DB_NAME, version: DB_VERSION, store: STORE, rows: records },
  );
}

/** Gives a seeded client one drawn picture in each image field. Run it right after `seedClients`. */
export async function seedImages(page: Page, id: string) {
  await page.evaluate(
    async ({ name, version, store, fields, client }) => {
      const canvas = Object.assign(document.createElement("canvas"), { width: 120, height: 120 });
      const draw = canvas.getContext("2d")!;
      draw.fillStyle = "#f4c95d";
      draw.fillRect(10, 10, 100, 100);
      const file = await new Promise<Blob>((done) => canvas.toBlob((blob) => done(blob!)));
      await new Promise<void>((resolve, reject) => {
        const open = indexedDB.open(name, version);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const writing = open.result.transaction(store, "readwrite");
          const read = writing.objectStore(store).get(client);
          read.onsuccess = () => {
            const record = read.result;
            for (const field of fields) {
              record[field] = [
                { id: field, name: "Sample", type: "image/png", size: file.size, url: "" },
              ];
              record.files[field] = file;
            }
            writing.objectStore(store).put(record);
          };
          writing.onabort = () => reject(writing.error);
          writing.oncomplete = () => {
            open.result.close();
            resolve();
          };
        };
      });
    },
    { name: DB_NAME, version: DB_VERSION, store: STORE, fields: [...IMAGE_FIELDS], client: id },
  );
}

/** Two made-up clients most tests can use. */
export const ACORN: SeedClient = {
  id: "acorn",
  stageName: "Acorn Roofing",
  legalName: "Acorn Sample Roofing LLC",
  facadePhones: [{ id: "p1", platform: "Facebook", phone: "555-0101" }],
  ownPhone: "555-0199",
};
export const BIRCH: SeedClient = { id: "birch", legalName: "Birch Plumbing" };

/**
 * Makes the browser refuse saves and deletes, or reads, from now on and after a reload, until
 * `allowStorage`. "full" is a browser with no room left.
 */
export async function failStorage(page: Page, what: "save" | "read", why: "full" | "broken" = "broken") {
  const fail = ({ methods, error }: { methods: string[]; error: string }) => {
    const proto = IDBObjectStore.prototype as unknown as Record<string, unknown>;
    const win = window as unknown as { storageBefore?: Record<string, unknown> };
    win.storageBefore ??= {};
    for (const method of methods) {
      win.storageBefore[method] ??= proto[method];
      proto[method] = () => {
        throw new DOMException("Made to fail by the test", error);
      };
    }
  };
  const how = {
    methods: what === "save" ? ["put", "add", "delete"] : ["get", "getAll"],
    error: why === "full" ? "QuotaExceededError" : "UnknownError",
  };
  // Lasts over a reload, and stops when allowStorage says so.
  await page.addInitScript(
    `if (!sessionStorage.getItem("storage-allowed")) (${fail.toString()})(${JSON.stringify(how)})`,
  );
  await page.evaluate(() => sessionStorage.removeItem("storage-allowed")).catch(() => {});
  await page.evaluate(fail, how);
}

/** Undoes `failStorage`. */
export async function allowStorage(page: Page) {
  await page.evaluate(() => {
    sessionStorage.setItem("storage-allowed", "yes");
    const before = (window as unknown as { storageBefore?: Record<string, unknown> }).storageBefore;
    Object.assign(IDBObjectStore.prototype, before);
  });
}

/** Deletes a client the way another tab would, right behind the app's next read of one. */
export async function deleteBehindNextRead(page: Page, id: string) {
  await page.evaluate((client) => {
    const { get } = IDBObjectStore.prototype;
    IDBObjectStore.prototype.get = function (key) {
      IDBObjectStore.prototype.get = get;
      const request = get.call(this, key);
      const { name, transaction } = this;
      transaction.db.transaction(name, "readwrite").objectStore(name).delete(client);
      return request;
    };
  }, id);
}

/** Keeps the app's saves waiting until the function it gives back is called. */
export async function holdSaves(page: Page): Promise<() => Promise<void>> {
  await page.evaluate(
    ({ name, version, store }) =>
      new Promise<void>((resolve, reject) => {
        const win = window as unknown as { savesHeld?: boolean };
        win.savesHeld = true;
        const open = indexedDB.open(name, version);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          // A transaction lasts as long as it keeps asking, and the app's wait behind it.
          const held = open.result.transaction(store, "readwrite").objectStore(store);
          const ask = () => {
            held.count().onsuccess = () => {
              resolve();
              if (win.savesHeld) ask();
              else open.result.close();
            };
          };
          ask();
        };
      }),
    { name: DB_NAME, version: DB_VERSION, store: STORE },
  );
  return () =>
    page.evaluate(() => {
      (window as unknown as { savesHeld?: boolean }).savesHeld = false;
    });
}

/** Everything this browser keeps for the app, as one text, to prove what isn't in it. */
export async function everythingStored(page: Page): Promise<string> {
  const cookies = await page.context().cookies();
  const stored = await page.evaluate(async () => {
    const databases: unknown[] = [];
    for (const { name } of await indexedDB.databases()) {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open(name!);
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      for (const store of Array.from(db.objectStoreNames)) {
        databases.push(
          await new Promise((resolve, reject) => {
            const all = db.transaction(store).objectStore(store).getAll();
            all.onsuccess = () => resolve(all.result);
            all.onerror = () => reject(all.error);
          }),
        );
      }
      db.close();
    }
    return { local: { ...localStorage }, session: { ...sessionStorage }, databases };
  });
  return JSON.stringify({ cookies, stored, address: page.url() });
}

export const switcher = (page: Page) => page.getByRole("button", { name: /^Switch client/ });
export const switcherOptions = (page: Page) => page.getByRole("dialog").getByRole("option");
export const sidebar = (page: Page) => page.getByRole("navigation", { name: "Pages" });
export const leaveDialog = (page: Page) =>
  page.getByRole("alertdialog", { name: "Leave without saving?" });

export const DESKTOP = { width: 1440, height: 900 };
export const PHONE = { width: 390, height: 844 };

export async function expectNoSidewaysScroll(page: Page) {
  const { wide, shown } = await page.evaluate(() => ({
    wide: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
    shown: document.documentElement.clientWidth,
  }));
  expect(wide, "page width").toBeLessThanOrEqual(shown);
}

/**
 * Shoots the whole page as it is now, at desktop and phone size, into test-results/screens/ as
 * `<name>-desktop.png` and `<name>-phone.png`. Sticky bars are drawn in their own place.
 */
export async function screenshots(page: Page, name: string) {
  const before = page.viewportSize();
  for (const [size, viewport] of [
    ["desktop", DESKTOP],
    ["phone", PHONE],
  ] as const) {
    await page.setViewportSize(viewport);
    await page.screenshot({
      path: `test-results/screens/${name}-${size}.png`,
      fullPage: true,
      animations: "disabled",
      style: ".sticky { position: static !important; }",
    });
  }
  if (before) await page.setViewportSize(before);
}
