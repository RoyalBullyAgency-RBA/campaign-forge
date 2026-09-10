import { describe, it, expect } from "vitest";
import { cn } from "@/lib/utils";
import {
  assetTypeRequiresImages,
  getExpectedImageCount,
} from "@/lib/assetStatus";

describe("cn (className merger)", () => {
  it("joins class names", () => {
    expect(cn("a", "b")).toBe("a b");
  });

  it("dedupes conflicting tailwind classes (last wins)", () => {
    expect(cn("p-2", "p-4")).toBe("p-4");
  });

  it("skips falsy values", () => {
    expect(cn("a", false, null, undefined, "", "b")).toBe("a b");
  });

  it("supports conditional object syntax via clsx", () => {
    expect(cn("base", { active: true, hidden: false })).toBe("base active");
  });
});

describe("assetTypeRequiresImages", () => {
  it("returns true for known image asset types", () => {
    expect(assetTypeRequiresImages("ad_copy")).toBe(true);
    expect(assetTypeRequiresImages("banner_graphics")).toBe(true);
    expect(assetTypeRequiresImages("image_prompts")).toBe(true);
  });

  it("returns false for non-image types and nullish input", () => {
    expect(assetTypeRequiresImages("brief")).toBe(false);
    expect(assetTypeRequiresImages(null)).toBe(false);
    expect(assetTypeRequiresImages(undefined)).toBe(false);
    expect(assetTypeRequiresImages("")).toBe(false);
  });
});

describe("getExpectedImageCount", () => {
  it("returns 0 for assets that don't require images", () => {
    expect(getExpectedImageCount({ asset_type: "brief" })).toBe(0);
    expect(getExpectedImageCount(null)).toBe(0);
  });

  it("returns 1 as a baseline when structured content is missing", () => {
    expect(getExpectedImageCount({ asset_type: "ad_copy" })).toBe(1);
  });

  it("counts banner_items for banner_graphics", () => {
    expect(
      getExpectedImageCount({
        asset_type: "banner_graphics",
        content: { structured: { banner_items: [{}, {}, {}] } },
      }),
    ).toBe(3);
  });

  it("never returns less than 1 for image-required types with empty arrays", () => {
    expect(
      getExpectedImageCount({
        asset_type: "banner_graphics",
        content: { structured: { banner_items: [] } },
      }),
    ).toBe(1);
  });
});
