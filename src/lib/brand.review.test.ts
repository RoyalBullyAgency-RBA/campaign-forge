import { describe, expect, it } from "vitest";

import { asLogo, HEAD_BYTES } from "./brand";

// How Adobe Illustrator's SVG export begins when it keeps its own namespaces: a DOCTYPE with an
// internal subset of ENTITY declarations before the <svg> tag.
const ILLUSTRATOR = `<?xml version="1.0" encoding="utf-8"?>
<!-- Generator: Adobe Illustrator 16.0.0, SVG Export Plug-In . SVG Version: 6.00 Build 0)  -->
<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd" [
	<!ENTITY ns_extend "http://ns.adobe.com/Extensibility/1.0/">
	<!ENTITY ns_ai "http://ns.adobe.com/AdobeIllustrator/10.0/">
	<!ENTITY ns_graphs "http://ns.adobe.com/Graphs/1.0/">
]>
<svg version="1.1" xmlns:x="&ns_extend;" xmlns:i="&ns_ai;" xmlns:graph="&ns_graphs;"
	 xmlns="http://www.w3.org/2000/svg" width="120px" height="40px" viewBox="0 0 120 40">
<rect width="120" height="40" fill="#0E7490"/>
</svg>
`;

describe("a logo saved as an SVG", () => {
  it("is taken when Illustrator wrote it with ENTITY declarations in its DOCTYPE", () => {
    const bytes = new TextEncoder().encode(ILLUSTRATOR);
    expect(asLogo("lakeview-logo.svg", bytes.length, bytes.slice(0, HEAD_BYTES))).toEqual({
      ok: true,
      value: "image/svg+xml",
    });
  });
});
