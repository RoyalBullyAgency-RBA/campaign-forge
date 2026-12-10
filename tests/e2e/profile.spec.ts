// One client's Profile, past its business facts: its Brand, a logo for light backgrounds and one
// for dark, and its colours, each with its role.
import { newClient, ownName } from "../clients";
import { newTeammate } from "../team";
import { expect, test } from "./fixtures";
import { logos, notAnImage, pickFiles } from "./files";
import { pageHeading, section, signIn, toasted } from "./steps";

/** What the Brand card lists once the journey below has saved it. */
const SAVED = [
  /^lakeview-logo-light\.png\s*Light$/,
  /^lakeview-logo-dark\.png\s*Dark$/,
  /^#0E7490\s*Main$/,
  /^#F97316\s*Accent$/,
];

test("An owner adds a light and a dark logo and colours with their roles to a client's brand", async ({
  page,
  shot,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  const name = ownName("Lakeview Plumbing");
  const id = await newClient(owner, name);
  await page.goto(`/clients/${id}/profile`);
  await signIn(page, owner);
  await expect(pageHeading(page)).toHaveText(new RegExp(`^${name}`));
  const brand = section(page, "Brand");
  await expect(brand.getByText("Not added", { exact: true })).toHaveCount(2);
  await brand.getByRole("heading", { name: "Brand" }).scrollIntoViewIfNeeded();
  await shot("brand-empty");

  await brand.getByRole("button", { name: "Edit" }).click();
  await pickFiles(
    page,
    brand.getByRole("button", { name: "Add logo", exact: true }),
    logos("lakeview-logo-light.png", "lakeview-logo-dark.png"),
  );
  // The first logo picked is for light backgrounds and the next for dark, each until changed.
  await expect(
    brand.getByRole("combobox", { name: "Role for lakeview-logo-light.png" }),
  ).toHaveText("Light");
  await expect(brand.getByRole("combobox", { name: "Role for lakeview-logo-dark.png" })).toHaveText(
    "Dark",
  );
  await brand.getByRole("button", { name: "Add color" }).click();
  await brand.getByRole("textbox", { name: "Color 1", exact: true }).fill("#0E7490");
  await brand.getByRole("textbox", { name: "Role for #0E7490", exact: true }).fill("Main");
  await brand.getByRole("button", { name: "Add color" }).click();
  await brand.getByRole("textbox", { name: "Color 2", exact: true }).fill("#F97316");
  await brand.getByRole("textbox", { name: "Role for #F97316", exact: true }).fill("Accent");
  await brand.getByRole("heading", { name: "Brand" }).scrollIntoViewIfNeeded();
  await shot("brand-filled");

  await brand.getByRole("button", { name: "Save brand" }).click();
  await toasted(page, "Brand saved");
  await expect(brand.getByRole("listitem")).toHaveText(SAVED);
  // Each logo is the file that was picked, read back from where it's kept.
  await expect(brand.getByRole("img")).toHaveCount(2);
  for (const shade of ["light", "dark"]) {
    const logo = brand.getByRole("img", { name: `Logo for ${shade} backgrounds` });
    await expect(logo).toHaveJSProperty("naturalWidth", 96);
  }
  await expect(page.getByText(/Last edited just now by Stefan/)).toBeVisible();
  await brand.getByRole("heading", { name: "Brand" }).scrollIntoViewIfNeeded();
  await shot("brand-saved");

  // It's all there when the Profile is loaded again.
  await page.reload();
  await expect(brand.getByRole("listitem")).toHaveText(SAVED);
  await expect(brand.getByRole("img")).toHaveCount(2);
  for (const shade of ["light", "dark"]) {
    const logo = brand.getByRole("img", { name: `Logo for ${shade} backgrounds` });
    await expect(logo).toHaveJSProperty("naturalWidth", 96);
  }
});

test("An owner who picks a file that isn't an image for a logo is told it isn't one", async ({
  page,
  shot,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  const id = await newClient(owner, ownName("Lakeview Plumbing"));
  await page.goto(`/clients/${id}/profile`);
  await signIn(page, owner);
  const brand = section(page, "Brand");
  await brand.getByRole("button", { name: "Edit" }).click();
  await pickFiles(page, brand.getByRole("button", { name: "Add logo", exact: true }), [
    notAnImage("price-list.pdf"),
  ]);
  await expect(brand.getByRole("alert")).toHaveText(
    "price-list.pdf isn't an image. A logo is a PNG, JPEG, WebP or SVG file.",
  );
  await expect(brand.getByRole("combobox", { name: /^Role for/ })).toHaveCount(0);
  await brand.getByRole("heading", { name: "Brand" }).scrollIntoViewIfNeeded();
  await shot("not-an-image");
});
