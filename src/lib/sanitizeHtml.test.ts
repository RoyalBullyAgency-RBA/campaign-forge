import { describe, it, expect } from "vitest";
import { sanitizeHtml } from "@/lib/sanitizeHtml";

describe("sanitizeHtml", () => {
  it("keeps benign formatting markup", () => {
    const out = sanitizeHtml('<p>Hello <strong>world</strong> <a href="https://example.com">link</a></p>');
    expect(out).toContain("<strong>world</strong>");
    expect(out).toContain('href="https://example.com"');
  });

  it("strips script tags from AI-authored html blocks", () => {
    const out = sanitizeHtml('<p>ok</p><script>window.stolen=1</script>');
    expect(out).not.toContain("script");
    expect(out).toContain("<p>ok</p>");
  });

  it("strips inline event handlers", () => {
    const out = sanitizeHtml('<img src="x" onerror="alert(1)">');
    expect(out).not.toContain("onerror");
  });

  it("strips javascript: urls", () => {
    const out = sanitizeHtml('<a href="javascript:alert(1)">x</a>');
    expect(out).not.toContain("javascript:");
  });

  it("strips iframes and embedded objects from converted documents", () => {
    const out = sanitizeHtml('<iframe src="https://evil.test"></iframe><object data="x"></object>');
    expect(out).not.toContain("iframe");
    expect(out).not.toContain("object");
  });
});
