export interface JobIssueLike {
  status: string;
  last_error?: string | null;
}

const HTML_ERROR_RE = /<!doctype html|<html[\s>]|<head[\s>]|<body[\s>]|cloudflare|bad gateway|text\/html/i;

function unwrapNestedError(raw: string): string {
  let text = raw.trim();

  for (let i = 0; i < 2; i += 1) {
    try {
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === "object" && typeof (parsed as { error?: unknown }).error === "string") {
        text = ((parsed as { error: string }).error || "").trim();
        continue;
      }
    } catch {
      const jsonStart = text.indexOf("{");
      if (jsonStart >= 0) {
        try {
          const parsed = JSON.parse(text.slice(jsonStart));
          if (parsed && typeof parsed === "object" && typeof (parsed as { error?: unknown }).error === "string") {
            text = ((parsed as { error: string }).error || "").trim();
            continue;
          }
        } catch {
          // ignore malformed nested payloads
        }
      }
    }

    break;
  }

  return text;
}

export function sanitizeIssueText(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;

  let text = unwrapNestedError(value);
  if (!text) return null;

  if (/insufficient credits|credits exhausted|ai gateway error 402/i.test(text)) {
    return "AI credits exhausted. Please add funds in Settings > Workspace > Usage.";
  }

  if (/rate limit|too many requests|ai gateway error 429/i.test(text)) {
    return "Rate limit exceeded. Please try again in a moment.";
  }

  if (/stopped by user|cancelled by user/i.test(text)) {
    return "Stopped by user";
  }

  if (HTML_ERROR_RE.test(text) || /ai gateway error 5\d\d/i.test(text)) {
    return "AI service temporarily unavailable. Please try again in a few minutes.";
  }

  text = text
    .replace(/^[a-z-]+\s+returned\s+\d+:\s*/i, "")
    .replace(/^ai gateway error\s+\d+:\s*/i, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!text) return null;
  return text.length > 220 ? `${text.slice(0, 217)}...` : text;
}

const hasErrorText = (value: string | null | undefined) => sanitizeIssueText(value) !== null;

export function hasUnresolvedJobIssue(job: JobIssueLike): boolean {
  if (job.status === "failed" || job.status === "dead_letter") return true;
  return (job.status === "queued" || job.status === "running") && hasErrorText(job.last_error);
}

export function getVisibleJobError(job: JobIssueLike): string | null {
  if (!hasUnresolvedJobIssue(job)) return null;
  return sanitizeIssueText(job.last_error) ?? "Issue detected";
}
