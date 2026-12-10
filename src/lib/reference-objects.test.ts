import { describe, expect, it } from "vitest";

import { objectForm, photoCount } from "./reference-objects";

describe("objectForm", () => {
  const photo = new File([new Uint8Array([1])], "rack-top.png", { type: "image/png" });

  it("sends a new object to its client, with the files picked", () => {
    const form = objectForm({ client: "c1" }, { name: "Ladder rack", kept: [], added: [photo] });
    expect(form.get("client")).toBe("c1");
    expect(form.has("id")).toBe(false);
    expect(form.get("name")).toBe("Ladder rack");
    expect(form.get("kept")).toBe("[]");
    expect(form.getAll("photo")).toEqual([photo]);
  });

  it("sends a saved object over the version read, with the photos it keeps, in order", () => {
    const form = objectForm(
      { id: "o1", version: 3 },
      { name: "Chimney cricket", kept: ["c1/b", "c1/a"], added: [] },
    );
    expect(form.get("id")).toBe("o1");
    expect(form.get("version")).toBe("3");
    expect(form.has("client")).toBe(false);
    expect(form.get("kept")).toBe('["c1/b","c1/a"]');
    expect(form.getAll("photo")).toEqual([]);
  });
});

describe("photoCount", () => {
  it("says how many photos, or that there are none yet", () => {
    expect([0, 1, 2].map(photoCount)).toEqual(["No photos yet.", "1 photo", "2 photos"]);
  });
});
