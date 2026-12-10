import { describe, expect, it } from "vitest";

import { asLogo, hexOf, logoType, LOGO_BYTES } from "./brand";

const bytes = (...values: number[]) => Uint8Array.from(values);
const text = (written: string) => new TextEncoder().encode(written);

describe("logoType", () => {
  it("tells each kind of image a logo can be from its first bytes", () => {
    expect(logoType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0))).toBe("image/png");
    expect(logoType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(logoType(text("RIFF\x10\x00\x00\x00WEBPVP8 "))).toBe("image/webp");
    expect(logoType(text('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBe("image/svg+xml");
    expect(
      logoType(
        text(
          '<?xml version="1.0"?>\n<!-- Made by hand -->\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN">\n<svg>',
        ),
      ),
    ).toBe("image/svg+xml");
    // Saved with a byte order mark before it.
    expect(logoType(bytes(0xef, 0xbb, 0xbf, ...text("<svg/>")))).toBe("image/svg+xml");
  });

  it("reads past all an SVG can have before its <svg> tag", () => {
    // Adobe Illustrator's export: ENTITY declarations in the doctype's internal subset.
    const illustrator = `<?xml version="1.0" encoding="utf-8"?>
<!-- Generator: Adobe Illustrator 15.0.0, SVG Export Plug-In . SVG Version: 6.00 Build 0)  -->
<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd" [
	<!ENTITY ns_extend "http://ns.adobe.com/Extensibility/1.0/">
	<!ENTITY ns_ai "http://ns.adobe.com/AdobeIllustrator/10.0/">
	<!ENTITY ns_graphs "http://ns.adobe.com/Graphs/1.0/">
	<!ENTITY ns_vars "http://ns.adobe.com/Variables/1.0/">
	<!ENTITY ns_imrep "http://ns.adobe.com/ImageReplacement/1.0/">
	<!ENTITY ns_sfw "http://ns.adobe.com/SaveForWeb/1.0/">
	<!ENTITY ns_custom "http://ns.adobe.com/GenericCustomNamespace/1.0/">
	<!ENTITY ns_adobe_xpath "http://ns.adobe.com/XPath/1.0/">
]>
<svg version="1.1" xmlns="http://www.w3.org/2000/svg">`;
    expect(logoType(text(illustrator))).toBe("image/svg+xml");
    // A subset whose literals, comments and processing instructions hold a > or a ].
    expect(
      logoType(
        text(
          `<!DOCTYPE svg [\n<!ENTITY arrow "a > b ] c">\n<!-- ]> -->\n<?note ]> ?>\n<!ENTITY tick '>'>\n]>\n<svg>`,
        ),
      ),
    ).toBe("image/svg+xml");
    // A licence in a comment longer than a kilobyte.
    const licence = "Licensed to Lakeview Roofing. ".repeat(80);
    expect(logoType(text(`<!--\n${licence}\n-->\n<svg>`))).toBe("image/svg+xml");
  });

  it("finds no image in a file that isn't one, whatever it's called", () => {
    expect(logoType(text("%PDF-1.7\n"))).toBeNull();
    expect(logoType(text("<html><body><svg></svg></body></html>"))).toBeNull();
    expect(
      logoType(text('<!DOCTYPE html [ <!ENTITY a "<svg>"> ]>\n<html><svg></svg></html>')),
    ).toBeNull();
    expect(logoType(text("<!DOCTYPE svg [ <!-- never closed\n<svg>"))).toBeNull();
    expect(logoType(text('<?xml version="1.0"?>\n<svgfont/>'))).toBeNull();
    expect(logoType(text("RIFF\x10\x00\x00\x00WAVEfmt "))).toBeNull();
    expect(logoType(bytes())).toBeNull();
  });
});

describe("asLogo", () => {
  const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);

  it("tells the person a file isn't an image, or is too large, by its name", () => {
    expect(asLogo("price-list.pdf", 30, text("%PDF-1.7"))).toEqual({
      ok: false,
      error: "price-list.pdf isn't an image. A logo is a PNG, JPEG, WebP or SVG file.",
    });
    expect(asLogo("price-list.png", 30, text("%PDF-1.7"))).toEqual({
      ok: false,
      error: "price-list.png isn't an image. A logo is a PNG, JPEG, WebP or SVG file.",
    });
    expect(asLogo("huge.png", LOGO_BYTES + 1, png)).toEqual({
      ok: false,
      error: "huge.png is larger than 5 MB. A logo is at most 5 MB.",
    });
  });

  it("takes an image of up to 5 MB as the kind it is", () => {
    expect(asLogo("logo.png", LOGO_BYTES, png)).toEqual({ ok: true, value: "image/png" });
  });
});

describe("hexOf", () => {
  it("writes a colour as #RRGGBB in capitals, however it was typed", () => {
    expect(hexOf("#0E7490")).toBe("#0E7490");
    expect(hexOf(" 0e7490 ")).toBe("#0E7490");
    expect(hexOf("#0e7")).toBe("#00EE77");
  });

  it("finds no colour in what isn't one", () => {
    expect(hexOf("teal")).toBeNull();
    expect(hexOf("#0E749")).toBeNull();
    expect(hexOf("")).toBeNull();
  });
});
