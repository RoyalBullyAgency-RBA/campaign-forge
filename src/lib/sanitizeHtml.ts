import DOMPurify from "dompurify";

/**
 * Sanitize HTML that did not originate from this application's own code.
 *
 * Two untrusted sources exist in this app:
 *  - AI model output stored with `format: "html"` on custom/standalone assets.
 *    Reference files and user messages are untrusted data, so a prompt-injected
 *    model could emit `<script>` or `onerror=` markup.
 *  - HTML converted from user-uploaded documents (e.g. DOCX via mammoth).
 *
 * Both are rendered through `dangerouslySetInnerHTML`, so they must pass through
 * here first. Markdown rendered by react-markdown does not need this: raw HTML
 * is disabled there (no rehype-raw plugin is configured).
 */
export function sanitizeHtml(dirty: string): string {
  return DOMPurify.sanitize(dirty, {
    // Block every scripting vector: no <script>, no inline event handlers,
    // no javascript: URLs, no <iframe>/<object>/<embed>.
    USE_PROFILES: { html: true },
    FORBID_TAGS: ["script", "style", "iframe", "object", "embed", "form", "input", "button"],
    FORBID_ATTR: ["style", "srcdoc", "formaction", "form"],
    ALLOW_DATA_ATTR: false,
  });
}
