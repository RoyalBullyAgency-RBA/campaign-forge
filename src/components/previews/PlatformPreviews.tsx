import { useState } from "react"; 
import { ChevronLeft, ChevronRight, ThumbsUp, MessageCircle, Share2, Send, Heart, Bookmark, MoreHorizontal, Globe, Repeat2, ImageIcon, RefreshCw, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/shared/CopyButton";
import { cn } from "@/lib/utils";
import { sanitizeIssueText } from "@/lib/jobIssues";

// ─── Types ────────────────────────────────────────────────────────────
export interface AssetImage {
  id: string;
  variation_index: number;
  public_url: string | null;
  file_path: string | null;
  status: string;
  prompt?: string;
  error_message?: string;
  campaign_asset_id?: string;
  campaign_id?: string;
}

// ─── Parser ───────────────────────────────────────────────────────────
interface ParsedVariation {
  platform: string;
  variationLabel: string;
  headline?: string;
  subject?: string;
  previewText?: string;
  body: string;
  cta?: string;
  image?: AssetImage;
}

/** Strip markdown symbols like **, ###, *, _, `, etc. and return clean text */
export function stripMarkdown(text: string): string {
  return text
    .replace(/#{1,6}\s+/g, "")       // ### headings
    .replace(/\*\*\*(.+?)\*\*\*/g, "$1") // ***bold italic***
    .replace(/\*\*(.+?)\*\*/g, "$1")  // **bold**
    .replace(/__(.+?)__/g, "$1")      // __bold__
    .replace(/\*(.+?)\*/g, "$1")      // *italic*
    .replace(/_(.+?)_/g, "$1")        // _italic_
    .replace(/~~(.+?)~~/g, "$1")      // ~~strikethrough~~
    .replace(/`(.+?)`/g, "$1")        // `code`
    .replace(/^\s*[-*+]\s+/gm, "• ")  // bullet lists → •
    .replace(/^\s*>\s+/gm, "")        // > blockquotes
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1") // [link](url) → link
    .replace(/\[([^\]]+)\]/g, "$1")          // [Learn More] → Learn More
    .replace(/^\*+|\*+$/g, "")        // lone leading/trailing asterisks
    .trim();
}

export function parseVariations(text: string | null | undefined): ParsedVariation[] {
  if (!text) return [];
  const variations: ParsedVariation[] = [];
  const lines = text.split("\n");
  let currentPlatform = "";
  let current: Partial<ParsedVariation> | null = null;
  let bodyLines: string[] = [];

  const flush = () => {
    if (current && bodyLines.length > 0) {
      // Trim trailing empty lines
      while (bodyLines.length > 0 && bodyLines[bodyLines.length - 1] === "") {
        bodyLines.pop();
      }
      // For email variations without an explicit subject, use the first non-empty body line as subject
      let inferredSubject = current.subject;
      const platform = normalizePlatform(current.platform || "");
      if (!inferredSubject && platform === "email" && bodyLines.length > 0) {
        const firstLine = bodyLines[0].trim();
        // Use first line as subject if it's short enough and looks like a subject
        if (firstLine.length > 0 && firstLine.length < 120) {
          inferredSubject = firstLine;
          bodyLines.shift();
          // Remove leading empty line after extracting subject
          while (bodyLines.length > 0 && bodyLines[0] === "") {
            bodyLines.shift();
          }
        }
      }
      variations.push({
        platform: current.platform || "general",
        variationLabel: current.variationLabel || `Variation ${variations.length + 1}`,
        headline: current.headline ? stripMarkdown(current.headline) : undefined,
        subject: inferredSubject ? stripMarkdown(inferredSubject) : undefined,
        previewText: current.previewText ? stripMarkdown(current.previewText) : undefined,
        body: stripMarkdown(bodyLines.join("\n").trim()),
        cta: current.cta ? stripMarkdown(current.cta) : undefined,
      });
    }
    current = null;
    bodyLines = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();

    // Separator: *** or --- or ___
    if (/^(\*{3,}|-{3,}|_{3,})$/.test(trimmed)) {
      flush();
      continue;
    }

    // Platform/variation header: ### Email 1: ..., ### Facebook Ads, etc.
    const platformMatch = trimmed.match(/^###\s+(.+)/);
    if (platformMatch) {
      flush();
      const headerText = platformMatch[1].trim();
      // If it looks like "Email 1: ...", treat as a variation within "email" platform
      const emailVariationMatch = headerText.match(/^(Email)\s+(\d+)[:\s]*(.*)/i);
      if (emailVariationMatch) {
        currentPlatform = "email";
        current = { platform: "email", variationLabel: stripMarkdown(`${emailVariationMatch[1]} ${emailVariationMatch[2]}${emailVariationMatch[3] ? ': ' + emailVariationMatch[3] : ''}`) };
      } else {
        currentPlatform = headerText;
      }
      continue;
    }

    // Variation header: **Variation 1: ...**  or  **Email 1: ...**  or  **Option 1: ...**
    const varMatch = trimmed.match(/^\*\*(.+?)(?:\*\*)?$/);
    if (varMatch && (trimmed.includes("Variation") || trimmed.includes("Email ") || trimmed.includes("Option ") || trimmed.includes("Headline:") || /^\*\*\d+\./.test(trimmed))) {
      flush();
      current = { platform: currentPlatform, variationLabel: varMatch[1].replace(/\*\*/g, "").trim() };
      continue;
    }

    // "Option N:" header (not bold): Option 1: The "High-Velocity" Angle (LinkedIn)
    const optionMatch = trimmed.match(/^Option\s+(\d+)[:\s]+(.+)/i);
    if (optionMatch) {
      flush();
      // Try to extract platform from parenthetical
      const platformHint = optionMatch[2].match(/\(([^)]+)\)\s*$/);
      const label = optionMatch[2].trim();
      if (platformHint) {
        currentPlatform = platformHint[1].trim();
      }
      current = { platform: currentPlatform || "social", variationLabel: `Option ${optionMatch[1]}: ${label}` };
      continue;
    }

    // Numbered post: "1. Some text..." — treat as a new variation
    const numberedMatch = trimmed.match(/^(\d+)\.\s+(.+)/);
    if (numberedMatch) {
      flush();
      current = { platform: currentPlatform, variationLabel: `Post ${numberedMatch[1]}` };
      bodyLines.push(numberedMatch[2]);
      continue;
    }

    // Field lines within a variation
    if (current) {
      const headlineMatch = trimmed.match(/^\*?\s*\*?\*?Headline:\*?\*?\s*(.*)/i);
      const subjectMatch = trimmed.match(/^\*?\s*\*?\*?Subject(?:\s*Line)?:\*?\*?\s*(.*)/i);
      const previewMatch = trimmed.match(/^\*?\s*\*?\*?Preview(?:\s*Text)?:\*?\*?\s*(.*)/i);
      const ctaMatch = trimmed.match(/^\*?\s*\*?\*?CTA:\*?\*?\s*(.*)/i);
      const bodyMatch = trimmed.match(/^\*?\s*\*?\*?Body(?:\s*(?:Text|Copy))?:\*?\*?\s*(.*)/i);

      if (headlineMatch) { current.headline = headlineMatch[1].trim(); continue; }
      if (subjectMatch) { current.subject = subjectMatch[1].trim(); continue; }
      if (previewMatch) { current.previewText = previewMatch[1].trim(); continue; }
      if (ctaMatch) { current.cta = ctaMatch[1].trim(); continue; }
      if (bodyMatch) { bodyLines.push(bodyMatch[1].trim()); continue; }

      if (trimmed === "---") { flush(); continue; }
      // Preserve empty lines as paragraph breaks within body content
      if (trimmed) {
        bodyLines.push(trimmed);
      } else if (bodyLines.length > 0) {
        bodyLines.push("");
      }
    } else if (trimmed && trimmed !== "---") {
      // Start a new variation implicitly
      current = { platform: currentPlatform, variationLabel: `Post ${variations.length + 1}` };
      bodyLines.push(trimmed);
    }
  }
  flush();
  return variations;
}

function normalizePlatform(platform: string): string {
  const p = platform.toLowerCase();
  if (p.includes("facebook")) return "facebook";
  if (p.includes("instagram")) return "instagram";
  if (p.includes("linkedin")) return "linkedin";
  if (p.includes("twitter") || p.includes("x ")) return "twitter";
  if (p.includes("email")) return "email";
  if (p.includes("general")) return "email";
  if (p.includes("tiktok")) return "tiktok";
  return "generic";
}

// ─── Carousel wrapper ─────────────────────────────────────────────────
function VariationCarousel({ variations, renderCard, currentIndex, onIndexChange }: {
  variations: ParsedVariation[];
  renderCard: (v: ParsedVariation, index: number) => React.ReactNode;
  currentIndex?: number;
  onIndexChange?: (index: number) => void;
}) {
  const [internalIdx, setInternalIdx] = useState(0);
  const isControlled = typeof currentIndex === "number";
  const rawIdx = isControlled ? (currentIndex as number) : internalIdx;
  const idx = variations.length > 0 ? Math.min(Math.max(rawIdx, 0), variations.length - 1) : 0;
  const setIdx = (next: number) => {
    if (!isControlled) setInternalIdx(next);
    onIndexChange?.(next);
  };
  if (variations.length === 0) return null;
  const v = variations[idx];

  return (
    <div className="space-y-3">
      {renderCard(v, idx)}
      {variations.length > 1 && (
        <div className="flex items-center justify-center gap-3">
          <Button variant="outline" size="icon" className="h-8 w-8 border-border"
            disabled={idx === 0} onClick={() => setIdx(idx - 1)}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="text-xs text-muted-foreground font-medium">
            {idx + 1} / {variations.length}
          </span>
          <Button variant="outline" size="icon" className="h-8 w-8 border-border"
            disabled={idx === variations.length - 1} onClick={() => setIdx(idx + 1)}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      )}
    </div>
  );
}

// Resolve which image to show for a social post at a given index.
// Priority: explicit association → positional variation_index → first completed image.
function resolveSocialPostImage(
  postIndex: number,
  images: AssetImage[],
  imageAssociations?: Record<string, string> | null,
  imagePool?: AssetImage[],
): AssetImage | undefined {
  const associatedId = imageAssociations?.[String(postIndex)];
  if (associatedId) {
    const byId = images.find((img) => img.id === associatedId);
    if (byId) return byId;
    const byIdInPool = imagePool?.find((img) => img.id === associatedId);
    if (byIdInPool) return byIdInPool;
  }
  const byIndex = images.find((img) => img.variation_index === postIndex);
  if (byIndex) return byIndex;
  return images.find((img) => img.status === "completed" && img.public_url);
}

// ─── Image placeholder / actual image ─────────────────────────────────
function AdImageArea({ image, aspectClass = "aspect-video", headline, placeholderLabel = "Ad Creative" }: {
  image?: AssetImage;
  aspectClass?: string;
  headline?: string;
  placeholderLabel?: string;
}) {
  if (image?.status === 'completed' && image.public_url) {
    return (
      <div className="relative overflow-hidden bg-muted">
        <img src={image.public_url} alt={headline || "Generated"} className="w-full h-auto block" />
      </div>
    );
  }
  if (image?.status === 'generating') {
    return (
      <div className={cn(aspectClass, "flex items-center justify-center bg-muted/50 border-y border-border/50")}>
        <div className="text-center">
          <Loader2 className="h-6 w-6 animate-spin text-primary mx-auto mb-1" />
          <p className="text-xs text-muted-foreground">Generating image...</p>
        </div>
      </div>
    );
  }
  return (
    <div className={cn("bg-gradient-to-br from-primary/10 via-primary/5 to-accent/10", aspectClass, "flex items-center justify-center border-y border-border/50")}>
      <div className="text-center px-6">
        <p className="text-xs text-muted-foreground uppercase tracking-widest mb-1">{placeholderLabel}</p>
        {headline && <p className="text-base font-bold text-foreground">{headline}</p>}
      </div>
    </div>
  );
}

// ─── Facebook Ad Preview ──────────────────────────────────────────────
function FacebookAdPreview({ v }: { v: ParsedVariation }) {
  return (
    <div className="bg-card border border-border rounded-xl overflow-hidden max-w-[420px] mx-auto shadow-sm">
      {/* Page header */}
      <div className="flex items-center gap-2.5 p-3 pb-2">
        <div className="h-10 w-10 rounded-full bg-primary/20 flex items-center justify-center text-primary font-bold text-sm">M</div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-foreground">MaxCass Plus</p>
          <p className="text-[11px] text-muted-foreground flex items-center gap-1">
            Sponsored · <Globe className="h-3 w-3" />
          </p>
        </div>
        <MoreHorizontal className="h-5 w-5 text-muted-foreground" />
      </div>
      {/* Body text */}
      <div className="px-3 pb-2">
        <p className="text-sm text-foreground leading-relaxed whitespace-pre-wrap">{v.body}</p>
      </div>
      {/* Image */}
      <AdImageArea image={v.image} headline={v.headline} placeholderLabel="Ad Creative" />
      {/* CTA bar */}
      <div className="px-3 py-2.5 flex items-center justify-between border-b border-border/50">
        <div className="min-w-0">
          <p className="text-[11px] text-muted-foreground uppercase tracking-wide truncate">anchorcomputersoftware.com</p>
          {v.headline && <p className="text-sm font-semibold text-foreground truncate">{v.headline}</p>}
        </div>
        {v.cta && (
          <button className="shrink-0 ml-3 px-4 py-1.5 text-xs font-semibold bg-primary text-primary-foreground rounded-md">
            {v.cta}
          </button>
        )}
      </div>
      {/* Reactions bar */}
      <div className="px-3 py-2 flex items-center justify-between text-muted-foreground">
        <div className="flex items-center gap-4 text-xs font-medium">
          <span className="flex items-center gap-1 hover:text-primary cursor-pointer"><ThumbsUp className="h-4 w-4" /> Like</span>
          <span className="flex items-center gap-1 hover:text-primary cursor-pointer"><MessageCircle className="h-4 w-4" /> Comment</span>
          <span className="flex items-center gap-1 hover:text-primary cursor-pointer"><Share2 className="h-4 w-4" /> Share</span>
        </div>
      </div>
    </div>
  );
}

// ─── Instagram Preview ────────────────────────────────────────────────
function InstagramPreview({ v }: { v: ParsedVariation }) {
  return (
    <div className="bg-card border border-border rounded-xl overflow-hidden max-w-[420px] mx-auto shadow-sm">
      <div className="flex items-center gap-2.5 p-3">
        <div className="h-8 w-8 rounded-full bg-gradient-to-tr from-yellow-400 via-pink-500 to-purple-600 p-[2px]">
          <div className="h-full w-full rounded-full bg-card flex items-center justify-center text-[10px] font-bold text-foreground">M</div>
        </div>
        <p className="text-sm font-semibold text-foreground flex-1">maxcass_plus</p>
        <MoreHorizontal className="h-5 w-5 text-muted-foreground" />
      </div>
      <AdImageArea image={v.image} aspectClass="aspect-[4/5]" headline={v.headline} placeholderLabel="Visual Content" />
      <div className="px-3 py-2 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Heart className="h-6 w-6 text-muted-foreground hover:text-destructive cursor-pointer" />
          <MessageCircle className="h-6 w-6 text-muted-foreground hover:text-foreground cursor-pointer" />
          <Send className="h-6 w-6 text-muted-foreground hover:text-foreground cursor-pointer" />
        </div>
        <Bookmark className="h-6 w-6 text-muted-foreground hover:text-foreground cursor-pointer" />
      </div>
      <div className="px-3 pb-3">
        <p className="text-sm text-foreground leading-relaxed">
          <span className="font-semibold mr-1">maxcass_plus</span>
          {v.body}
        </p>
      </div>
    </div>
  );
}

// ─── LinkedIn Preview ─────────────────────────────────────────────────
function LinkedInPreview({ v }: { v: ParsedVariation }) {
  return (
    <div className="bg-card border border-border rounded-xl overflow-hidden max-w-[420px] mx-auto shadow-sm">
      <div className="flex items-center gap-2.5 p-3">
        <div className="h-12 w-12 rounded-full bg-[#0A66C2]/15 flex items-center justify-center text-[#0A66C2] font-bold text-sm">M</div>
        <div className="flex-1">
          <p className="text-sm font-semibold text-foreground">MaxCass Plus</p>
          <p className="text-[11px] text-muted-foreground">Promoted</p>
        </div>
        <MoreHorizontal className="h-5 w-5 text-muted-foreground" />
      </div>
      <div className="px-3 pb-2">
        <p className="text-sm text-foreground leading-relaxed whitespace-pre-wrap">{v.body}</p>
      </div>
      <AdImageArea image={v.image} headline={v.headline} placeholderLabel="LinkedIn Creative" />
      {v.cta && (
        <div className="px-3 py-2.5 border-b border-border/50 flex items-center justify-between">
          <p className="text-sm font-semibold text-foreground truncate">{v.headline || "Learn More"}</p>
          <button className="shrink-0 ml-3 px-4 py-1.5 text-xs font-semibold border border-[#0A66C2] text-[#0A66C2] rounded-full">
            {v.cta}
          </button>
        </div>
      )}
      <div className="px-3 py-2 flex items-center gap-6 text-muted-foreground text-xs font-medium">
        <span className="flex items-center gap-1 hover:text-[#0A66C2] cursor-pointer"><ThumbsUp className="h-4 w-4" /> Like</span>
        <span className="flex items-center gap-1 hover:text-[#0A66C2] cursor-pointer"><MessageCircle className="h-4 w-4" /> Comment</span>
        <span className="flex items-center gap-1 hover:text-[#0A66C2] cursor-pointer"><Repeat2 className="h-4 w-4" /> Repost</span>
        <span className="flex items-center gap-1 hover:text-[#0A66C2] cursor-pointer"><Send className="h-4 w-4" /> Send</span>
      </div>
    </div>
  );
}

// ─── Twitter/X Preview ────────────────────────────────────────────────
function TwitterPreview({ v }: { v: ParsedVariation }) {
  return (
    <div className="bg-card border border-border rounded-xl overflow-hidden max-w-[420px] mx-auto shadow-sm">
      <div className="flex gap-2.5 p-3">
        <div className="h-10 w-10 rounded-full bg-foreground/10 flex items-center justify-center text-foreground font-bold text-sm shrink-0">M</div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <p className="text-sm font-bold text-foreground">MaxCass Plus</p>
            <p className="text-sm text-muted-foreground">@maxcass_plus</p>
          </div>
          <p className="text-sm text-foreground leading-relaxed mt-1 whitespace-pre-wrap">{v.body}</p>
          <div className="mt-2 border border-border rounded-xl overflow-hidden bg-muted">
            {v.image?.status === 'completed' && v.image.public_url ? (
              <img src={v.image.public_url} alt={v.headline || "Tweet image"} className="w-full h-auto block" />
            ) : (
              <div className="bg-gradient-to-br from-muted to-accent/10 aspect-video flex items-center justify-center">
                {v.image?.status === 'generating' ? (
                  <Loader2 className="h-5 w-5 animate-spin text-primary" />
                ) : (
                  <p className="text-sm font-semibold text-foreground px-4 text-center">{v.headline}</p>
                )}
              </div>
            )}
          </div>
          <div className="flex items-center justify-between mt-2 text-muted-foreground max-w-[280px]">
            <MessageCircle className="h-4 w-4 hover:text-primary cursor-pointer" />
            <Repeat2 className="h-4 w-4 hover:text-success cursor-pointer" />
            <Heart className="h-4 w-4 hover:text-destructive cursor-pointer" />
            <Share2 className="h-4 w-4 hover:text-primary cursor-pointer" />
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Email Preview ────────────────────────────────────────────────────
function EmailPreview({ v }: { v: ParsedVariation }) {
  return (
    <div className="bg-card border border-border rounded-xl overflow-hidden max-w-[480px] mx-auto shadow-sm">
      {/* Email header */}
      <div className="border-b border-border/50 p-4 bg-muted/30 space-y-1.5">
        {v.subject && (
          <div className="flex items-start gap-2">
            <span className="text-xs text-muted-foreground shrink-0 w-12 pt-0.5">Subject</span>
            <span className="text-sm font-semibold text-foreground">{v.subject}</span>
          </div>
        )}
        <div className="flex items-start gap-2">
          <span className="text-xs text-muted-foreground shrink-0 w-12 pt-0.5">From</span>
          <span className="text-sm text-foreground">MaxCass Plus &lt;hello@maxcass.com&gt;</span>
        </div>
        <div className="flex items-start gap-2">
          <span className="text-xs text-muted-foreground shrink-0 w-12 pt-0.5">To</span>
          <span className="text-sm text-foreground">john@example.com</span>
        </div>
        {v.previewText && (
          <div className="flex items-start gap-2">
            <span className="text-xs text-muted-foreground shrink-0 w-12 pt-0.5">Preview</span>
            <span className="text-xs text-muted-foreground italic">{v.previewText}</span>
          </div>
        )}
      </div>
      {/* Email body */}
      <div className="p-5 space-y-4">
        <p className="text-sm text-foreground leading-relaxed whitespace-pre-wrap">{v.body}</p>
        {v.cta && (
          <div className="pt-2">
            <button className="px-6 py-2.5 bg-primary text-primary-foreground text-sm font-semibold rounded-lg">
              {v.cta} →
            </button>
          </div>
        )}
      </div>
      {/* Footer */}
      <div className="border-t border-border/50 px-5 py-3 bg-muted/20">
        <p className="text-[10px] text-muted-foreground text-center">
          MaxCass Plus · 123 Business Ave · You received this because you signed up.
        </p>
      </div>
    </div>
  );
}

// ─── Generic Preview ──────────────────────────────────────────────────
function GenericPreview({ v }: { v: ParsedVariation }) {
  return (
    <div className="bg-card border border-border rounded-xl overflow-hidden max-w-[420px] mx-auto shadow-sm p-4 space-y-2">
      <p className="text-xs text-muted-foreground uppercase tracking-wider font-semibold">{v.platform || "Content"}</p>
      {v.headline && <p className="text-base font-bold text-foreground">{v.headline}</p>}
      {v.subject && <p className="text-sm font-semibold text-foreground">{v.subject}</p>}
      <p className="text-sm text-foreground leading-relaxed whitespace-pre-wrap">{v.body}</p>
      {v.cta && (
        <button className="mt-2 px-4 py-1.5 text-xs font-semibold bg-primary text-primary-foreground rounded-md">
          {v.cta}
        </button>
      )}
    </div>
  );
}

// ─── Social Captions Preview (numbered posts) ─────────────────────────
function SocialCaptionPreview({ v }: { v: ParsedVariation }) {
  return (
    <div className="bg-card border border-border rounded-xl overflow-hidden max-w-[420px] mx-auto shadow-sm">
      <div className="flex items-center gap-2.5 p-3">
        <div className="h-10 w-10 rounded-full bg-primary/20 flex items-center justify-center text-primary font-bold text-sm">M</div>
        <div className="flex-1">
          <p className="text-sm font-semibold text-foreground">MaxCass Plus</p>
          <p className="text-[11px] text-muted-foreground">Just now</p>
        </div>
      </div>
      <div className="px-3 pb-3">
        <p className="text-sm text-foreground leading-relaxed whitespace-pre-wrap">{v.body}</p>
      </div>
      <div className="px-3 py-2 border-t border-border/50 flex items-center gap-4 text-muted-foreground text-xs font-medium">
        <span className="flex items-center gap-1"><Heart className="h-4 w-4" /> Like</span>
        <span className="flex items-center gap-1"><MessageCircle className="h-4 w-4" /> Reply</span>
        <span className="flex items-center gap-1"><Share2 className="h-4 w-4" /> Share</span>
      </div>
    </div>
  );
}

// ─── Social Captions with Platform Preview ────────────────────────────
function SocialCaptionsPlatformPreview({ textContent, images = [], imageAssociations, imagePool, currentPostIndex, onPostIndexChange }: {
  textContent: string;
  images?: AssetImage[];
  imageAssociations?: Record<string, string> | null;
  imagePool?: AssetImage[];
  currentPostIndex?: number;
  onPostIndexChange?: (index: number) => void;
}) {
  const [selectedPlatform, setSelectedPlatform] = useState("facebook");

  const posts = parseVariations(textContent)
    .filter((variation) => variation.body.trim().length > 0)
    .map((variation, index) => {
      const platformFromLabel = variation.variationLabel.match(/\(([^)]+)\)\s*$/)?.[1]?.trim();

      return {
        ...variation,
        platform: platformFromLabel || variation.platform || "social",
        variationLabel: variation.variationLabel || `Post ${index + 1}`,
      };
    });

  // Attach images using association → positional → fallback priority
  for (let i = 0; i < posts.length; i++) {
    posts[i].image = resolveSocialPostImage(i, images, imageAssociations, imagePool);
  }

  if (posts.length === 0) return null;

  const platforms = [
    { key: "facebook", label: "Facebook" },
    { key: "instagram", label: "Instagram" },
    { key: "twitter", label: "X" },
    { key: "linkedin", label: "LinkedIn" },
    { key: "tiktok", label: "TikTok" },
  ];

  const renderForPlatform = (v: ParsedVariation) => {
    switch (selectedPlatform) {
      case "facebook": return <FacebookAdPreview v={v} />;
      case "instagram": return <InstagramPreview v={v} />;
      case "twitter": return <TwitterPreview v={v} />;
      case "linkedin": return <LinkedInPreview v={v} />;
      default: return <SocialCaptionPreview v={v} />;
    }
  };

  return (
    <div className="space-y-4">
      {/* Platform selector */}
      <div className="flex flex-wrap gap-1.5">
        {platforms.map((p) => (
          <button
            key={p.key}
            onClick={() => setSelectedPlatform(p.key)}
            className={cn(
              "px-3 py-1.5 text-xs font-medium rounded-lg transition-all",
              selectedPlatform === p.key
                ? "bg-primary text-primary-foreground"
                : "bg-muted text-muted-foreground hover:text-foreground"
            )}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Carousel */}
      <VariationCarousel
        variations={posts}
        renderCard={renderForPlatform}
        currentIndex={currentPostIndex}
        onIndexChange={onPostIndexChange}
      />
    </div>
  );
}

/** Render inline markdown (bold, italic) as React elements */
function renderInlineMarkdown(text: string): React.ReactNode {
  const parts: React.ReactNode[] = [];
  const regex = /(\*\*\*(.+?)\*\*\*|\*\*(.+?)\*\*|\*(.+?)\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    if (match[2]) {
      parts.push(<strong key={key++} className="font-bold italic">{match[2]}</strong>);
    } else if (match[3]) {
      parts.push(<strong key={key++} className="font-semibold">{match[3]}</strong>);
    } else if (match[4]) {
      parts.push(<em key={key++}>{match[4]}</em>);
    }
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts.length > 0 ? <>{parts}</> : text;
}

// ─── Landing Page Preview (long-form) ─────────────────────────────────
function LandingPagePreview({ textContent, assetType = "landing_page_copy" }: { textContent: string; assetType?: string }) {
  const labelMap: Record<string, string> = {
    landing_page_copy: "Landing Page Copy",
    campaign_brief: "Campaign Brief",
    video_script: "Video Script",
    metadata: "Metadata",
    cta_variations: "CTA Variations",
    blog_post: "Blog Post",
  };
  const label = labelMap[assetType] || assetType.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase());
  const lines = textContent.split("\n");
  const elements: React.ReactNode[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) {
      elements.push(<div key={i} className="h-3" />);
      continue;
    }

    // H1: # heading
    const h1Match = trimmed.match(/^#\s+(.+)/);
    if (h1Match) {
      elements.push(<h1 key={i} className="text-2xl font-bold text-foreground mt-6 mb-2">{stripMarkdown(h1Match[1])}</h1>);
      continue;
    }
    // H2: ## heading
    const h2Match = trimmed.match(/^##\s+(.+)/);
    if (h2Match) {
      elements.push(<h2 key={i} className="text-xl font-bold text-foreground mt-5 mb-2">{stripMarkdown(h2Match[1])}</h2>);
      continue;
    }
    // H3: ### heading
    const h3Match = trimmed.match(/^###\s+(.+)/);
    if (h3Match) {
      elements.push(<h3 key={i} className="text-lg font-semibold text-foreground mt-4 mb-1.5">{stripMarkdown(h3Match[1])}</h3>);
      continue;
    }
    // H4: #### heading
    const h4Match = trimmed.match(/^####\s+(.+)/);
    if (h4Match) {
      elements.push(<h4 key={i} className="text-base font-semibold text-foreground mt-3 mb-1">{stripMarkdown(h4Match[1])}</h4>);
      continue;
    }

    // Separator
    if (/^(\*{3,}|-{3,}|_{3,})$/.test(trimmed)) {
      elements.push(<hr key={i} className="border-border/50 my-4" />);
      continue;
    }

    // Bullet point: * item or - item
    const bulletMatch = trimmed.match(/^[-*+]\s+(.+)/);
    if (bulletMatch) {
      elements.push(
        <p key={i} className="text-sm text-foreground/90 leading-relaxed pl-4 flex gap-2">
          <span className="text-primary shrink-0">•</span>
          <span>{renderInlineMarkdown(bulletMatch[1])}</span>
        </p>
      );
      continue;
    }

    // Bold line (standalone **text**)
    const boldMatch = trimmed.match(/^\*\*(.+?)\*\*$/);
    if (boldMatch) {
      elements.push(<p key={i} className="text-base font-bold text-foreground mt-3 mb-1">{stripMarkdown(boldMatch[1])}</p>);
      continue;
    }

    // Numbered item as sub-heading: "1. Title"
    const numberedMatch = trimmed.match(/^(\d+)\.\s+(.+)/);
    if (numberedMatch && numberedMatch[2].length < 80 && !trimmed.includes('.') || (numberedMatch && /^[A-Z]/.test(numberedMatch[2]) && numberedMatch[2].split(' ').length < 12)) {
      elements.push(
        <h4 key={i} className="text-base font-semibold text-foreground mt-4 mb-1">
          {numberedMatch[1]}. {stripMarkdown(numberedMatch[2])}
        </h4>
      );
      continue;
    }

    // Regular paragraph with inline formatting
    elements.push(<p key={i} className="text-sm text-foreground/90 leading-relaxed">{renderInlineMarkdown(trimmed)}</p>);
  }

  return (
    <div className="bg-card border border-border rounded-xl overflow-hidden max-w-[640px] mx-auto shadow-sm">
      <div className="border-b border-border/50 px-5 py-3 bg-muted/30">
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">{label}</p>
      </div>
      <div className="px-5 py-4 max-h-[600px] overflow-y-auto">
        {elements}
      </div>
    </div>
  );
}

// ─── Banner Graphics Preview (carousel with image + prompt) ───────────
function parseBannerVariations(text: string): { title: string; details: string }[] {
  const variations: { title: string; details: string }[] = [];

  // Try splitting by ### headings first
  let sections = text.split(/(?=^###\s)/m).filter(s => s.trim());

  // If only 1 section, try splitting by banner size patterns like "728x90 | Leaderboard"
  if (sections.length <= 1) {
    sections = text.split(/(?=^\*{0,2}\d+x\d+\s*\|)/m).filter(s => s.trim());
  }

  // If still 1 section, try splitting by numbered items like "1." or bold headings "**Banner"
  if (sections.length <= 1) {
    sections = text.split(/(?=^\d+\.\s+\*{0,2}|^\*\*(?:Banner|Ad|Size)\s)/m).filter(s => s.trim());
  }

  // Fallback: split by --- separators
  if (sections.length <= 1) {
    sections = text.split(/\n-{3,}\n/).filter(s => s.trim());
  }

  for (const section of sections) {
    const lines = section.split("\n").map(l => l.trim()).filter(Boolean);
    if (lines.length === 0) continue;

    const titleMatch = lines[0].match(/^###\s+(.+)/);
    const title = titleMatch ? stripMarkdown(titleMatch[1]) : stripMarkdown(lines[0]);

    const detailLines = (titleMatch ? lines.slice(1) : lines.slice(1))
      .filter(l => l !== "---" && !/^(\*{3,}|-{3,}|_{3,})$/.test(l))
      .map(l => stripMarkdown(l));

    variations.push({ title, details: detailLines.join("\n") });
  }

  return variations;
}

// ─── Image Prompts Preview (prompt-by-prompt with image on top) ────────
function parseImagePromptsList(text: string): string[] {
  const prompts: string[] = [];
  const lines = text.split("\n");
  let currentPrompt: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || /^#{1,6}\s/.test(trimmed) || /^(\*{3,}|-{3,}|_{3,})$/.test(trimmed)) {
      if (currentPrompt.length > 0) {
        prompts.push(currentPrompt.join(" ").trim());
        currentPrompt = [];
      }
      continue;
    }
    const numbered = trimmed.match(/^\d+\.\s*(.*)/);
    if (numbered) {
      if (currentPrompt.length > 0) {
        prompts.push(currentPrompt.join(" ").trim());
      }
      currentPrompt = [numbered[1].replace(/\*\*/g, "").replace(/\*/g, "").trim()];
      continue;
    }
    if (/^\*\*/.test(trimmed)) {
      if (currentPrompt.length > 0) {
        prompts.push(currentPrompt.join(" ").trim());
      }
      currentPrompt = [trimmed.replace(/\*\*/g, "").trim()];
      continue;
    }
    currentPrompt.push(trimmed.replace(/\*\*/g, "").replace(/\*/g, "").trim());
  }
  if (currentPrompt.length > 0) {
    prompts.push(currentPrompt.join(" ").trim());
  }
  return prompts.filter(p => p.length > 20);
}

function ImagePromptsPreview({ textContent, images }: { textContent: string; images: AssetImage[] }) {
  const prompts = parseImagePromptsList(textContent);
  const [currentIdx, setCurrentIdx] = useState(0);

  if (prompts.length === 0) {
    return (
      <div className="glass-panel rounded-xl p-6 text-center">
        <p className="text-sm text-muted-foreground">No image prompts found.</p>
      </div>
    );
  }

  const prompt = prompts[currentIdx];
  const image = images.find(img => img.variation_index === currentIdx);

  return (
    <div className="space-y-3">
      <div className="bg-card border border-border rounded-xl overflow-hidden shadow-sm max-w-[560px] mx-auto">
        {/* Image area */}
        {image?.status === "completed" && image.public_url ? (
          <div className="relative overflow-hidden bg-muted">
            <img src={image.public_url} alt={`Prompt ${currentIdx + 1}`} className="w-full h-auto block" />
          </div>
        ) : image?.status === "generating" || image?.status === "queued" ? (
          <div className="aspect-video flex items-center justify-center bg-muted/50">
            <div className="text-center">
              <Loader2 className="h-6 w-6 animate-spin text-primary mx-auto mb-1" />
              <p className="text-xs text-muted-foreground">
                {image?.status === "generating" ? "Generating..." : "Queued..."}
              </p>
            </div>
          </div>
        ) : image?.status === "failed" ? (
          <div className="aspect-video flex items-center justify-center bg-destructive/5 border-b border-border/50">
            <div className="text-center px-6">
              <ImageIcon className="h-8 w-8 text-destructive/60 mx-auto mb-2" />
              <p className="text-xs text-destructive">Failed: {sanitizeIssueText(image.error_message) || "Unknown error"}</p>
            </div>
          </div>
        ) : (
          <div className="aspect-video flex items-center justify-center bg-gradient-to-br from-primary/10 via-primary/5 to-accent/10 border-b border-border/50">
            <div className="text-center px-6">
              <ImageIcon className="h-8 w-8 text-muted-foreground mx-auto mb-2" />
              <p className="text-xs text-muted-foreground">Image not generated yet</p>
            </div>
          </div>
        )}

        {/* Prompt text */}
        <div className="p-4 space-y-1">
          <p className="text-xs font-semibold text-primary uppercase tracking-wider">Prompt {currentIdx + 1} of {prompts.length}</p>
          <p className="text-sm text-foreground leading-relaxed">{prompt}</p>
        </div>
      </div>

      {/* Navigation */}
      {prompts.length > 1 && (
        <div className="flex items-center justify-center gap-3">
          <Button variant="outline" size="icon" className="h-8 w-8 border-border"
            disabled={currentIdx === 0} onClick={() => setCurrentIdx(currentIdx - 1)}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="text-xs text-muted-foreground font-medium">
            {currentIdx + 1} / {prompts.length}
          </span>
          <Button variant="outline" size="icon" className="h-8 w-8 border-border"
            disabled={currentIdx === prompts.length - 1} onClick={() => setCurrentIdx(currentIdx + 1)}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      )}
    </div>
  );
}

function BannerGraphicsPreview({ textContent, images }: { textContent: string; images: AssetImage[] }) {
  const bannerVariations = parseBannerVariations(textContent);
  const [currentIdx, setCurrentIdx] = useState(0);

  if (bannerVariations.length === 0) {
    return (
      <div className="glass-panel rounded-xl p-6 text-center">
        <p className="text-sm text-muted-foreground">No banner variations found.</p>
      </div>
    );
  }

  const banner = bannerVariations[currentIdx];
  const image = images.find(img => img.variation_index === currentIdx);

  return (
    <div className="space-y-3">
      <div className="bg-card border border-border rounded-xl overflow-hidden shadow-sm max-w-[560px] mx-auto">
        {/* Image area */}
        {image?.status === 'completed' && image.public_url ? (
          <div className="relative overflow-hidden bg-muted">
            <img src={image.public_url} alt={banner.title} className="w-full h-auto block" />
          </div>
        ) : image?.status === 'generating' || image?.status === 'queued' ? (
          <div className="aspect-video flex items-center justify-center bg-muted/50">
            <div className="text-center">
              <Loader2 className="h-6 w-6 animate-spin text-primary mx-auto mb-1" />
              <p className="text-xs text-muted-foreground">
                {image?.status === 'generating' ? 'Generating...' : 'Queued...'}
              </p>
            </div>
          </div>
        ) : image?.status === 'failed' ? (
          <div className="aspect-video flex items-center justify-center bg-destructive/5 border-b border-border/50">
            <div className="text-center px-6">
              <ImageIcon className="h-8 w-8 text-destructive/60 mx-auto mb-2" />
              <p className="text-xs text-destructive">Failed: {sanitizeIssueText(image.error_message) || "Unknown error"}</p>
            </div>
          </div>
        ) : (
          <div className="aspect-video flex items-center justify-center bg-gradient-to-br from-primary/10 via-primary/5 to-accent/10 border-b border-border/50">
            <div className="text-center px-6">
              <ImageIcon className="h-8 w-8 text-muted-foreground mx-auto mb-2" />
              <p className="text-xs text-muted-foreground">Image not generated yet</p>
            </div>
          </div>
        )}

        {/* Banner details */}
        <div className="p-4 space-y-2">
          <p className="text-xs font-semibold text-primary uppercase tracking-wider">Banner {currentIdx + 1} of {bannerVariations.length}</p>
          <h4 className="text-sm font-semibold text-foreground">{banner.title}</h4>
          {banner.details && (
            <p className="text-xs text-muted-foreground leading-relaxed whitespace-pre-wrap">{banner.details}</p>
          )}
        </div>
      </div>

      {/* Navigation */}
      {bannerVariations.length > 1 && (
        <div className="flex items-center justify-center gap-3">
          <Button variant="outline" size="icon" className="h-8 w-8 border-border"
            disabled={currentIdx === 0} onClick={() => setCurrentIdx(currentIdx - 1)}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="text-xs text-muted-foreground font-medium">
            {currentIdx + 1} / {bannerVariations.length}
          </span>
          <Button variant="outline" size="icon" className="h-8 w-8 border-border"
            disabled={currentIdx === bannerVariations.length - 1} onClick={() => setCurrentIdx(currentIdx + 1)}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      )}
    </div>
  );
}

// ─── Offer Variations Preview (2-col grid of angles) ──────────────────
function parseOfferAngles(text: string): { title: string; body: string }[] {
  const angles: { title: string; body: string }[] = [];
  // Split by ## or ### headings, or bold **Angle/Variation/Offer/Option N** patterns
  const sections = text.split(/(?=^#{2,3}\s|^\*\*(?:Angle|Variation|Offer|Option)\s)/m).filter(s => s.trim());

  for (const section of sections) {
    const lines = section.split("\n").map(l => l.trim()).filter(Boolean);
    if (lines.length === 0) continue;

    // Extract title from heading or bold line
    let title = lines[0];
    const headingMatch = title.match(/^#{2,3}\s+(.+)/);
    if (headingMatch) title = headingMatch[1];
    title = stripMarkdown(title);

    // Rest is body
    const bodyLines = lines.slice(1)
      .filter(l => !/^(\*{3,}|-{3,}|_{3,})$/.test(l))
      .map(l => stripMarkdown(l));

    if (bodyLines.length > 0 || title) {
      angles.push({ title, body: bodyLines.join("\n") });
    }
  }

  // Fallback: if no sections found, split by --- separators
  if (angles.length <= 1) {
    const chunks = text.split(/\n-{3,}\n/).filter(s => s.trim());
    if (chunks.length > 1) {
      angles.length = 0;
      for (const chunk of chunks) {
        const lines = chunk.split("\n").map(l => l.trim()).filter(Boolean);
        if (lines.length === 0) continue;
        angles.push({
          title: stripMarkdown(lines[0]),
          body: lines.slice(1).map(l => stripMarkdown(l)).join("\n"),
        });
      }
    }
  }

  return angles;
}

// ─── Video Script Preview (scene-by-scene) ────────────────────────────
function parseScenes(text: string): { title: string; body: string }[] {
  const scenes: { title: string; body: string }[] = [];

  // Split by: ### Scene, **Scene, plain "SCENE X", "Scene X:", or bold timestamps like **0:00 - 0:08**
  const splitRegex = /(?=^#{2,3}\s+[Ss]cene|^\*\*[Ss]cene|^SCENE\s+\d|^Scene\s+\d|^\*\*\d+:\d+\s*[-–—]\s*\d+:\d+\*\*)/m;
  const sections = text.split(splitRegex).filter(s => s.trim());

  for (const section of sections) {
    const lines = section.split("\n").map(l => l.trim()).filter(Boolean);
    if (lines.length === 0) continue;

    let title = lines[0];
    // Strip markdown heading prefix
    const headingMatch = title.match(/^#{2,3}\s+(.+)/);
    if (headingMatch) title = headingMatch[1];
    title = stripMarkdown(title);

    // Skip preamble sections (duration, music, sound design headers)
    const isMetadata = /^(duration|music|sound\s*design|video\s*script)/i.test(title);
    
    const bodyLines = lines.slice(1)
      .filter(l => !/^(\*{3,}|-{3,}|_{3,})$/.test(l))
      .map(l => stripMarkdown(l));

    if (isMetadata) {
      // Don't add metadata sections as scenes
      continue;
    }

    if (title || bodyLines.length > 0) {
      scenes.push({ title, body: bodyLines.join("\n") });
    }
  }

  // Fallback: split by --- separators
  if (scenes.length <= 1) {
    const chunks = text.split(/\n-{3,}\n/).filter(s => s.trim());
    if (chunks.length > 1) {
      scenes.length = 0;
      for (const chunk of chunks) {
        const lines = chunk.split("\n").map(l => l.trim()).filter(Boolean);
        if (lines.length === 0) continue;
        const title = stripMarkdown(lines[0]);
        const isMetadata = /^(duration|music|sound\s*design|video\s*script)/i.test(title);
        if (isMetadata) continue;
        scenes.push({
          title,
          body: lines.slice(1).map(l => stripMarkdown(l)).join("\n"),
        });
      }
    }
  }

  return scenes;
}

function VideoScriptPreview({ textContent }: { textContent: string }) {
  const scenes = parseScenes(textContent);

  if (scenes.length === 0) {
    return <LandingPagePreview textContent={textContent} assetType="video_script" />;
  }

  return (
    <div className="space-y-0 max-w-[560px] mx-auto">
      <div className="border border-border rounded-t-xl bg-muted/30 px-5 py-3">
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Video Script</p>
      </div>
      {scenes.map((scene, idx) => (
        <div key={idx} className="relative flex gap-5 bg-card border-x border-border last:border-b last:rounded-b-xl px-5 py-5">
          {/* Step number circle + connector */}
          <div className="flex flex-col items-center shrink-0">
            <div className="h-10 w-10 rounded-full bg-primary/15 border-2 border-primary flex items-center justify-center">
              <span className="text-sm font-bold text-primary">{String(idx + 1).padStart(2, "0")}</span>
            </div>
            {idx < scenes.length - 1 && (
              <div className="w-0.5 flex-1 bg-border mt-2" />
            )}
          </div>
          {/* Content */}
          <div className="flex-1 min-w-0 pt-1">
            <h4 className="text-sm font-semibold text-foreground mb-2">{scene.title}</h4>
            <p className="text-xs text-muted-foreground leading-relaxed whitespace-pre-wrap">{scene.body}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

function OfferVariationsPreview({ textContent }: { textContent: string }) {
  const angles = parseOfferAngles(textContent);

  if (angles.length === 0) {
    return (
      <div className="glass-panel rounded-xl p-6 text-center">
        <p className="text-sm text-muted-foreground">No offer variations found.</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {angles.map((angle, i) => (
        <div key={i} className="bg-card border border-border rounded-xl overflow-hidden shadow-sm flex flex-col">
          <div className="border-b border-border/50 px-4 py-3 bg-muted/30">
            <p className="text-sm font-semibold text-foreground">{angle.title}</p>
          </div>
          <div className="px-4 py-3 flex-1">
            <p className="text-xs text-foreground/90 leading-relaxed whitespace-pre-wrap">{angle.body}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── Structured JSON renderers ────────────────────────────────────────

function StructuredAdCopyPreview({ data, images }: { data: any; images: AssetImage[] }) {
  const allVariations: ParsedVariation[] = [];
  for (const ch of (data.channels || [])) {
    for (const v of (ch.variations || [])) {
      allVariations.push({
        platform: ch.channel_label || ch.channel_key || "general",
        variationLabel: `${ch.channel_label} - Variation ${v.index}`,
        headline: v.headline,
        body: v.body_text,
        cta: v.call_to_action,
      });
    }
  }
  const fallbackImage = images.find(img => img.status === 'completed' && img.public_url);
  for (let i = 0; i < allVariations.length; i++) {
    allVariations[i].image = images.find(img => img.variation_index === i) || fallbackImage || undefined;
  }

  const groups: Record<string, ParsedVariation[]> = {};
  for (const v of allVariations) {
    const key = normalizePlatform(v.platform);
    if (!groups[key]) groups[key] = [];
    groups[key].push(v);
  }

  const sortedKeys = Object.keys(groups).sort();
  const [activePlatform, setActivePlatform] = useState(sortedKeys[0] ?? "generic");
  const platformLabels: Record<string, string> = { facebook: "Facebook", instagram: "Instagram", linkedin: "LinkedIn", twitter: "X / Twitter", email: "Email", tiktok: "TikTok", generic: "Other" };

  const renderCard = (platform: string) => (v: ParsedVariation) => {
    switch (platform) {
      case "facebook": return <FacebookAdPreview v={v} />;
      case "instagram": return <InstagramPreview v={v} />;
      case "linkedin": return <LinkedInPreview v={v} />;
      case "twitter": return <TwitterPreview v={v} />;
      case "email": return <EmailPreview v={{
        ...v,
        subject: v.headline,
        previewText: undefined,
      }} />;
      default: return <GenericPreview v={v} />;
    }
  };

  return (
    <div className="space-y-4">
      {sortedKeys.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {sortedKeys.map((key) => (
            <button key={key} onClick={() => setActivePlatform(key)}
              className={cn("px-3 py-1.5 text-xs font-medium rounded-lg transition-all",
                activePlatform === key ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground")}>
              {platformLabels[key] || key} ({groups[key].length})
            </button>
          ))}
        </div>
      )}
      {groups[activePlatform] && <VariationCarousel variations={groups[activePlatform]} renderCard={renderCard(activePlatform)} />}
    </div>
  );
}

function StructuredBannerPreview({ data, images }: { data: any; images: AssetImage[] }) {
  const items: any[] = data?.banner_items || [];

  // Build a unified list of cells: one per banner item, plus any extra image rows that don't map to an item.
  type Cell = { key: string; banner: any | null; image: AssetImage | undefined; index: number };
  const cells: Cell[] = items.map((b, i) => ({
    key: `item-${i}`,
    banner: b,
    image: images.find((img) => img.variation_index === i),
    index: i,
  }));

  // Append orphan images (no matching banner item) so nothing is hidden.
  images.forEach((img, i) => {
    const vi = img.variation_index ?? -1;
    if (vi < 0 || vi >= items.length) {
      cells.push({ key: `img-${img.id ?? i}`, banner: null, image: img, index: vi >= 0 ? vi : items.length + i });
    }
  });

  if (cells.length === 0) {
    return (
      <div className="text-sm text-muted-foreground text-center p-6">
        No banner images generated yet.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {cells.map((cell, i) => {
        const b = cell.banner;
        const image = cell.image;
        const headline = b?.headline || `Banner ${cell.index + 1}`;
        const prompt = image?.prompt;
        return (
          <div key={cell.key} className="rounded-lg border border-border bg-card/40 overflow-hidden flex flex-col">
            <div className="aspect-video bg-muted flex items-center justify-center overflow-hidden">
              {image?.status === 'completed' && image.public_url ? (
                <img src={image.public_url} alt={headline} className="h-full w-full object-contain" />
              ) : image?.status === 'generating' || image?.status === 'queued' ? (
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
              ) : image?.status === 'failed' ? (
                <div className="text-center px-4">
                  <ImageIcon className="h-6 w-6 text-destructive mx-auto mb-1" />
                  <p className="text-xs text-destructive">Image failed</p>
                </div>
              ) : (
                <div className="text-center px-4">
                  <ImageIcon className="h-6 w-6 text-muted-foreground mx-auto mb-1" />
                  <p className="text-xs text-muted-foreground">Not generated yet</p>
                </div>
              )}
            </div>
            <div className="p-3 space-y-2 flex-1">
              {b?.size && (
                <p className="text-[10px] font-semibold text-primary uppercase tracking-wider">
                  Banner {cell.index + 1}{items.length ? ` of ${items.length}` : ''} — {b.size}
                </p>
              )}
              <p className="text-sm font-medium text-foreground break-words">{headline}</p>
              {b?.body_text && (
                <p className="text-xs text-muted-foreground break-words">{b.body_text}</p>
              )}
              {b?.cta_text && (
                <p className="text-xs text-foreground"><span className="font-semibold">CTA:</span> {b.cta_text}</p>
              )}
              <div className="pt-2 border-t border-border/50">
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">Image prompt</p>
                <p className="text-xs text-muted-foreground whitespace-pre-wrap break-words">
                  {prompt || "No image prompt saved."}
                </p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function StructuredEmailPreview({ data }: { data: any }) {
  const emails = data.emails || [];
  const [currentIdx, setCurrentIdx] = useState(0);
  if (emails.length === 0) return <div className="text-sm text-muted-foreground text-center p-6">No email variations found.</div>;
  const e = emails[currentIdx];

  return (
    <div className="space-y-3">
      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider text-center">{e.email_label}</p>
      <EmailPreview v={{ platform: "email", variationLabel: e.email_label, subject: e.subject_line, previewText: e.preview_text, body: e.body_copy, cta: e.primary_cta_text }} />
      {emails.length > 1 && (
        <div className="flex items-center justify-center gap-3">
          <Button variant="outline" size="icon" className="h-8 w-8 border-border"
            disabled={currentIdx === 0} onClick={() => setCurrentIdx(currentIdx - 1)}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="text-xs text-muted-foreground font-medium">
            {currentIdx + 1} / {emails.length}
          </span>
          <Button variant="outline" size="icon" className="h-8 w-8 border-border"
            disabled={currentIdx === emails.length - 1} onClick={() => setCurrentIdx(currentIdx + 1)}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      )}
    </div>
  );
}

function StructuredSocialCaptionsPreview({ data, images, imageAssociations, imagePool, currentPostIndex, onPostIndexChange }: {
  data: any;
  images: AssetImage[];
  imageAssociations?: Record<string, string> | null;
  imagePool?: AssetImage[];
  currentPostIndex?: number;
  onPostIndexChange?: (index: number) => void;
}) {
  const [selectedPlatform, setSelectedPlatform] = useState("facebook");
  const captions = (data.captions || []).map((c: any, i: number) => ({
    platform: (c.platform_fit?.[0]) || "social",
    variationLabel: `Caption ${c.index}`,
    body: `${c.caption_text}\n\n${c.cta_text}\n\n${(c.hashtags || []).join(' ')}`,
    image: resolveSocialPostImage(i, images, imageAssociations, imagePool),
  } as ParsedVariation));

  const platforms = [
    { key: "facebook", label: "Facebook" }, { key: "instagram", label: "Instagram" },
    { key: "twitter", label: "X" }, { key: "linkedin", label: "LinkedIn" },
  ];

  const renderForPlatform = (v: ParsedVariation) => {
    switch (selectedPlatform) {
      case "facebook": return <FacebookAdPreview v={v} />;
      case "instagram": return <InstagramPreview v={v} />;
      case "twitter": return <TwitterPreview v={v} />;
      case "linkedin": return <LinkedInPreview v={v} />;
      default: return <SocialCaptionPreview v={v} />;
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5">
        {platforms.map((p) => (
          <button key={p.key} onClick={() => setSelectedPlatform(p.key)}
            className={cn("px-3 py-1.5 text-xs font-medium rounded-lg transition-all",
              selectedPlatform === p.key ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground")}>
            {p.label}
          </button>
        ))}
      </div>
      <VariationCarousel
        variations={captions}
        renderCard={renderForPlatform}
        currentIndex={currentPostIndex}
        onIndexChange={onPostIndexChange}
      />
    </div>
  );
}

function StructuredImagePromptsPreview({ data, images }: { data: any; images: AssetImage[] }) {
  const prompts = data.image_prompts || [];
  const [currentIdx, setCurrentIdx] = useState(0);
  if (prompts.length === 0) return <div className="text-sm text-muted-foreground text-center p-6">No image prompts found.</div>;
  const p = prompts[currentIdx];
  const image = images.find(img => img.variation_index === currentIdx);

  return (
    <div className="space-y-3">
      <div className="bg-card border border-border rounded-xl overflow-hidden shadow-sm max-w-[560px] mx-auto">
        {image?.status === 'completed' && image.public_url ? (
          <div className="relative overflow-hidden bg-muted"><img src={image.public_url} alt={`Prompt ${currentIdx + 1}`} className="w-full h-auto block" /></div>
        ) : image?.status === 'generating' || image?.status === 'queued' ? (
          <div className="aspect-video flex items-center justify-center bg-muted/50"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
        ) : (
          <div className="aspect-video flex items-center justify-center bg-gradient-to-br from-primary/10 via-primary/5 to-accent/10 border-b border-border/50">
            <ImageIcon className="h-8 w-8 text-muted-foreground" />
          </div>
        )}
        <div className="p-4 space-y-1">
          <p className="text-xs font-semibold text-primary uppercase tracking-wider">Prompt {p.index} — {p.category_label} ({p.orientation}, {p.recommended_aspect_ratio})</p>
          <p className="text-sm text-foreground leading-relaxed">{p.prompt_text}</p>
        </div>
      </div>
      {prompts.length > 1 && (
        <div className="flex items-center justify-center gap-3">
          <Button variant="outline" size="icon" className="h-8 w-8" disabled={currentIdx === 0} onClick={() => setCurrentIdx(currentIdx - 1)}><ChevronLeft className="h-4 w-4" /></Button>
          <span className="text-xs text-muted-foreground font-medium">{currentIdx + 1} / {prompts.length}</span>
          <Button variant="outline" size="icon" className="h-8 w-8" disabled={currentIdx === prompts.length - 1} onClick={() => setCurrentIdx(currentIdx + 1)}><ChevronRight className="h-4 w-4" /></Button>
        </div>
      )}
    </div>
  );
}

function StructuredOfferVariationsPreview({ data }: { data: any }) {
  const offers = data.offer_variations || [];
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {offers.map((o: any) => (
        <div key={o.index} className="bg-card border border-border rounded-xl overflow-hidden shadow-sm flex flex-col">
          <div className="border-b border-border/50 px-4 py-3 bg-muted/30">
            <p className="text-sm font-semibold text-foreground">{o.offer_name}</p>
            <p className="text-xs text-muted-foreground">{o.core_angle}</p>
          </div>
          <div className="px-4 py-3 flex-1 space-y-1 text-xs text-foreground/90">
            <p><strong>Hook:</strong> {o.primary_hook}</p>
            <p><strong>Value Prop:</strong> {o.value_proposition_framing}</p>
            <p><strong>Pain Point:</strong> {o.target_pain_point_or_desire}</p>
            <p><strong>Urgency:</strong> {o.urgency_mechanism_or_alternative}</p>
            <p><strong>CTA:</strong> {o.cta_direction}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

function StructuredVideoScriptPreview({ data }: { data: any }) {
  const scenes = data.scenes || [];
  return (
    <div className="space-y-0 max-w-[560px] mx-auto">
      <div className="border border-border rounded-t-xl bg-muted/30 px-5 py-3">
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Video Script — {data.video_title}</p>
        <p className="text-xs text-muted-foreground">{data.duration_seconds}s | Music: {data.music_direction}</p>
      </div>
      {scenes.map((scene: any, idx: number) => (
        <div key={idx} className="relative flex gap-5 bg-card border-x border-border last:border-b last:rounded-b-xl px-5 py-5">
          <div className="flex flex-col items-center shrink-0">
            <div className="h-10 w-10 rounded-full bg-primary/15 border-2 border-primary flex items-center justify-center">
              <span className="text-sm font-bold text-primary">{String(scene.index).padStart(2, "0")}</span>
            </div>
            {idx < scenes.length - 1 && <div className="w-0.5 flex-1 bg-border mt-2" />}
          </div>
          <div className="flex-1 min-w-0 pt-1 space-y-1">
            <h4 className="text-sm font-semibold text-foreground">{scene.scene_role} ({scene.duration_seconds}s)</h4>
            <p className="text-xs text-muted-foreground"><strong>Visual:</strong> {scene.visual_direction}</p>
            <p className="text-xs text-foreground/90"><strong>VO:</strong> {scene.voiceover}</p>
            {scene.on_screen_text?.filter((t: string) => t).length > 0 && (
              <p className="text-xs text-muted-foreground"><strong>On-screen:</strong> {scene.on_screen_text.join(' | ')}</p>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── Structured Campaign Brief ────────────────────────────────────────
function SectionCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-card border border-border rounded-xl overflow-hidden shadow-sm">
      <div className="border-b border-border/50 px-5 py-3 bg-muted/30">
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      </div>
      <div className="px-5 py-4 space-y-3 text-sm text-foreground/90 leading-relaxed">{children}</div>
    </div>
  );
}

function TagList({ items }: { items: string[] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((item, i) => (
        <span key={i} className="px-2 py-0.5 text-xs rounded-md bg-muted text-muted-foreground">{item}</span>
      ))}
    </div>
  );
}

function StructuredCampaignBriefPreview({ data }: { data: any }) {
  return (
    <div className="space-y-4 max-w-[640px] mx-auto">
      <SectionCard title="Campaign Overview">
        <p>{data.campaign_overview}</p>
      </SectionCard>

      {data.campaign_objective && (
        <SectionCard title="Campaign Objective">
          <p><strong>Primary Goal:</strong> {data.campaign_objective.primary_goal}</p>
          <p><strong>Desired Action:</strong> {data.campaign_objective.desired_audience_action}</p>
          <p><strong>Success Definition:</strong> {data.campaign_objective.qualitative_success_definition}</p>
        </SectionCard>
      )}

      <SectionCard title="Target Audience">
        <p>{data.target_audience_summary}</p>
        {data.audience_insight && <p className="text-muted-foreground italic">{data.audience_insight}</p>}
      </SectionCard>

      <SectionCard title="Positioning & Value Proposition">
        {data.product_positioning && <p><strong>Positioning:</strong> {data.product_positioning}</p>}
        {data.value_proposition && <p><strong>Value Proposition:</strong> {data.value_proposition}</p>}
      </SectionCard>

      {data.key_messaging_pillars?.length > 0 && (
        <SectionCard title="Key Messaging Pillars">
          <div className="space-y-3">
            {data.key_messaging_pillars.map((p: any) => (
              <div key={p.index} className="border-l-2 border-primary/30 pl-3 space-y-0.5">
                <p className="font-semibold text-foreground">{p.pillar_name}</p>
                <p className="text-xs text-muted-foreground">{p.strategic_purpose}</p>
                <p>{p.core_message}</p>
                <p className="text-xs text-muted-foreground italic">Addresses: {p.audience_driver_addressed}</p>
              </div>
            ))}
          </div>
        </SectionCard>
      )}

      {data.objections_and_response_strategy?.length > 0 && (
        <SectionCard title="Objections & Response Strategy">
          <div className="space-y-3">
            {data.objections_and_response_strategy.map((o: any) => (
              <div key={o.index} className="border-l-2 border-destructive/30 pl-3 space-y-0.5">
                <p className="font-semibold text-foreground">{o.objection}</p>
                <p className="text-xs text-muted-foreground">Why it matters: {o.why_it_matters}</p>
                <p>Response: {o.recommended_response_angle}</p>
              </div>
            ))}
          </div>
        </SectionCard>
      )}

      {data.tone_and_voice_guidelines && (
        <SectionCard title="Tone & Voice Guidelines">
          <div className="space-y-2">
            <div><p className="text-xs font-medium text-muted-foreground mb-1">Emphasize</p><TagList items={data.tone_and_voice_guidelines.tone_to_emphasize || []} /></div>
            <div><p className="text-xs font-medium text-muted-foreground mb-1">Avoid</p><TagList items={data.tone_and_voice_guidelines.tone_to_avoid || []} /></div>
            {data.tone_and_voice_guidelines.brand_expression_guidance && <p>{data.tone_and_voice_guidelines.brand_expression_guidance}</p>}
          </div>
        </SectionCard>
      )}

      {data.creative_direction && (
        <SectionCard title="Creative Direction">
          <p><strong>Messaging Feel:</strong> {data.creative_direction.overall_messaging_feel}</p>
          <p><strong>Creative Mood:</strong> {data.creative_direction.creative_mood}</p>
          {data.creative_direction.value_presentation_guidance && <p>{data.creative_direction.value_presentation_guidance}</p>}
          {data.creative_direction.visual_themes?.length > 0 && <div><p className="text-xs font-medium text-muted-foreground mb-1">Visual Themes</p><TagList items={data.creative_direction.visual_themes} /></div>}
          {data.creative_direction.effective_creative_approaches?.length > 0 && <div><p className="text-xs font-medium text-muted-foreground mb-1">Effective Approaches</p><TagList items={data.creative_direction.effective_creative_approaches} /></div>}
          {data.creative_direction.avoid?.length > 0 && <div><p className="text-xs font-medium text-muted-foreground mb-1">Avoid</p><TagList items={data.creative_direction.avoid} /></div>}
        </SectionCard>
      )}

      {data.channel_strategy?.length > 0 && (
        <SectionCard title="Channel Strategy">
          <div className="space-y-3">
            {data.channel_strategy.map((ch: any) => (
              <div key={ch.index} className="border-l-2 border-primary/30 pl-3 space-y-0.5">
                <p className="font-semibold text-foreground">{ch.channel_label}</p>
                <p className="text-xs text-muted-foreground">Role: {ch.role_in_campaign}</p>
                <p>Style: {ch.message_style}</p>
                <p className="text-xs text-muted-foreground">CTA: {ch.cta_intensity_guidance}</p>
              </div>
            ))}
          </div>
        </SectionCard>
      )}

      {data.cta_strategy && (
        <SectionCard title="CTA Strategy">
          <p><strong>Ideal Next Step:</strong> {data.cta_strategy.ideal_next_step}</p>
          <p><strong>Friction Level:</strong> {data.cta_strategy.cta_friction_level}</p>
          <p><strong>Cold Audience:</strong> {data.cta_strategy.cold_audience_cta_guidance}</p>
          <p><strong>Warm Audience:</strong> {data.cta_strategy.warm_audience_cta_guidance}</p>
        </SectionCard>
      )}

      {data.success_metrics && (
        <SectionCard title="Success Metrics">
          {data.success_metrics.performance_indicators?.length > 0 && <div><p className="text-xs font-medium text-muted-foreground mb-1">Performance Indicators</p><TagList items={data.success_metrics.performance_indicators} /></div>}
          {data.success_metrics.positive_quality_signals?.length > 0 && <div><p className="text-xs font-medium text-muted-foreground mb-1">Quality Signals</p><TagList items={data.success_metrics.positive_quality_signals} /></div>}
          {data.success_metrics.warning_signs?.length > 0 && <div><p className="text-xs font-medium text-muted-foreground mb-1">Warning Signs</p><TagList items={data.success_metrics.warning_signs} /></div>}
        </SectionCard>
      )}

      {data.execution_notes && (
        <SectionCard title="Execution Notes">
          {data.execution_notes.important_constraints?.length > 0 && <div><p className="text-xs font-medium text-muted-foreground mb-1">Constraints</p><ul className="list-disc list-inside text-xs space-y-0.5">{data.execution_notes.important_constraints.map((n: string, i: number) => <li key={i}>{n}</li>)}</ul></div>}
          {data.execution_notes.consistency_reminders?.length > 0 && <div><p className="text-xs font-medium text-muted-foreground mb-1">Consistency Reminders</p><ul className="list-disc list-inside text-xs space-y-0.5">{data.execution_notes.consistency_reminders.map((n: string, i: number) => <li key={i}>{n}</li>)}</ul></div>}
          {data.execution_notes.overstatement_risks?.length > 0 && <div><p className="text-xs font-medium text-muted-foreground mb-1">Overstatement Risks</p><ul className="list-disc list-inside text-xs space-y-0.5">{data.execution_notes.overstatement_risks.map((n: string, i: number) => <li key={i}>{n}</li>)}</ul></div>}
        </SectionCard>
      )}
    </div>
  );
}

// ─── Structured Metadata Preview ──────────────────────────────────────
function StructuredMetadataPreview({ data }: { data: any }) {
  return (
    <div className="space-y-4 max-w-[640px] mx-auto">
      <SectionCard title="SEO Meta">
        <p><strong>Title:</strong> {data.meta_title}</p>
        <p><strong>Description:</strong> {data.meta_description}</p>
      </SectionCard>

      {data.og_tags && (
        <SectionCard title="Open Graph Tags">
          <p><strong>OG Title:</strong> {data.og_tags.og_title}</p>
          <p><strong>OG Description:</strong> {data.og_tags.og_description}</p>
          <p><strong>OG Type:</strong> {data.og_tags.og_type}</p>
          <p><strong>OG Image Alt:</strong> {data.og_tags.og_image_alt}</p>
        </SectionCard>
      )}

      {data.utm_parameters?.length > 0 && (
        <SectionCard title="UTM Parameters">
          <div className="space-y-3">
            {data.utm_parameters.map((u: any) => (
              <div key={u.index} className="border-l-2 border-primary/30 pl-3 space-y-0.5 text-xs">
                <p className="font-semibold text-foreground text-sm">{u.channel_label}</p>
                <p><span className="text-muted-foreground">source:</span> {u.utm_source} · <span className="text-muted-foreground">medium:</span> {u.utm_medium}</p>
                <p><span className="text-muted-foreground">campaign:</span> {u.utm_campaign} · <span className="text-muted-foreground">content:</span> {u.utm_content}</p>
                {u.utm_term && <p><span className="text-muted-foreground">term:</span> {u.utm_term}</p>}
              </div>
            ))}
          </div>
        </SectionCard>
      )}

      {data.tracking_event_names?.length > 0 && (
        <SectionCard title="Tracking Events">
          <TagList items={data.tracking_event_names} />
        </SectionCard>
      )}

      {data.ab_test_hypotheses?.length > 0 && (
        <SectionCard title="A/B Test Hypotheses">
          <div className="space-y-3">
            {data.ab_test_hypotheses.map((h: any) => (
              <div key={h.index} className="border-l-2 border-primary/30 pl-3 space-y-0.5">
                <p className="font-semibold text-foreground">{h.test_variable}</p>
                <p className="text-xs">A: {h.variation_a} · B: {h.variation_b}</p>
                <p className="text-xs text-muted-foreground">{h.hypothesis}</p>
                <p className="text-xs text-muted-foreground italic">Metric: {h.expected_influence_metric}</p>
              </div>
            ))}
          </div>
        </SectionCard>
      )}
    </div>
  );
}

// ─── Structured CTA Variations Preview ────────────────────────────────
function StructuredCtaVariationsPreview({ data }: { data: any }) {
  const groups = data.intent_groups || [];
  const [activeGroup, setActiveGroup] = useState(0);

  if (groups.length === 0) return <div className="text-sm text-muted-foreground text-center p-6">No CTA variations found.</div>;

  const group = groups[activeGroup];

  return (
    <div className="space-y-4 max-w-[640px] mx-auto">
      {groups.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {groups.map((g: any, i: number) => (
            <button key={i} onClick={() => setActiveGroup(i)}
              className={cn("px-3 py-1.5 text-xs font-medium rounded-lg transition-all",
                activeGroup === i ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground")}>
              {g.intent_label}
            </button>
          ))}
        </div>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {(group.variations || []).map((v: any) => (
          <div key={v.index} className="bg-card border border-border rounded-xl overflow-hidden shadow-sm flex flex-col">
            <div className="border-b border-border/50 px-4 py-3 bg-muted/30 flex items-center justify-between">
              <button className="px-4 py-1.5 text-xs font-semibold bg-primary text-primary-foreground rounded-md">{v.button_text}</button>
              <span className="text-[10px] text-muted-foreground uppercase">{v.funnel_stage_fit}</span>
            </div>
            <div className="px-4 py-3 flex-1 space-y-1 text-xs">
              <p className="text-foreground/90">{v.surrounding_context_copy}</p>
              <p className="text-muted-foreground italic">Angle: {v.primary_angle}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Main export: grouped by platform ─────────────────────────────────
export function PlatformPreviewPanel({ textContent, assetType, images = [], content, socialPostIndex, onSocialPostIndexChange, imagePool }: { textContent: string | null | undefined; assetType: string; images?: AssetImage[]; content?: any; socialPostIndex?: number; onSocialPostIndexChange?: (index: number) => void; imagePool?: AssetImage[] }) {
  const imageAssociations = (content?.image_associations ?? null) as Record<string, string> | null;
  // Hooks must be called before any early returns
  let structured = content?.structured;
  
  // If no structured data but text_content looks like JSON, try to parse it
  if (!structured && textContent) {
    const trimmed = textContent.trim();
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed && typeof parsed === 'object' && parsed.asset_type) {
          structured = parsed;
        }
      } catch {
        // not valid JSON, continue with text rendering
      }
    }
  }
  
  const skipParse = assetType === "landing_page_copy" || assetType === "banner_graphics" || assetType === "image_prompts";
  const variations = skipParse ? [] : parseVariations(textContent);

  const fallbackImage = images.find(img => img.status === 'completed' && img.public_url);
  for (let i = 0; i < variations.length; i++) {
    const img = images.find(img => img.variation_index === i);
    variations[i].image = img || fallbackImage || undefined;
  }

  const groups: Record<string, ParsedVariation[]> = {};
  for (const v of variations) {
    const key = normalizePlatform(v.platform);
    if (!groups[key]) groups[key] = [];
    groups[key].push(v);
  }

  const platformOrder = ["facebook", "instagram", "linkedin", "twitter", "email", "tiktok", "generic"];
  const sortedKeys = Object.keys(groups).sort((a, b) => platformOrder.indexOf(a) - platformOrder.indexOf(b));

  const [activePlatform, setActivePlatform] = useState(sortedKeys[0] ?? "generic");

  // Now handle structured JSON rendering
  let body: React.ReactNode = null;

  if (structured && typeof structured === 'object' && Object.keys(structured).length > 0) {
    switch (assetType) {
      case 'ad_copy': body = <StructuredAdCopyPreview data={structured} images={images} />; break;
      case 'banner_graphics': body = <StructuredBannerPreview data={structured} images={images} />; break;
      case 'email_copy': body = <StructuredEmailPreview data={structured} />; break;
      case 'social_captions': body = <StructuredSocialCaptionsPreview data={structured} images={images} imageAssociations={imageAssociations} imagePool={imagePool} currentPostIndex={socialPostIndex} onPostIndexChange={onSocialPostIndexChange} />; break;
      case 'image_prompts': body = <StructuredImagePromptsPreview data={structured} images={images} />; break;
      case 'offer_variations': body = <StructuredOfferVariationsPreview data={structured} />; break;
      case 'video_script': body = <StructuredVideoScriptPreview data={structured} />; break;
      case 'landing_page_copy': {
        const md = structured.full_page_markdown;
        if (md && typeof md === 'string' && md.length > 50) {
          body = <LandingPagePreview textContent={md} assetType={assetType} />;
        }
        break;
      }
      case 'blog_post': {
        const md = structured.body_markdown;
        if (md && typeof md === 'string' && md.length > 50) {
          body = <LandingPagePreview textContent={md} assetType={assetType} />;
        }
        break;
      }
      case 'campaign_brief': body = <StructuredCampaignBriefPreview data={structured} />; break;
      case 'metadata': body = <StructuredMetadataPreview data={structured} />; break;
      case 'cta_variations': body = <StructuredCtaVariationsPreview data={structured} />; break;
    }
  }

  if (!body) {
    const LONG_FORM_TYPES = ["landing_page_copy", "campaign_brief", "metadata", "cta_variations", "blog_post"];
    if (LONG_FORM_TYPES.includes(assetType) && textContent) {
      body = <LandingPagePreview textContent={textContent} assetType={assetType} />;
    } else if (assetType === "email_copy" && textContent) {
      const emailVariations = variations.length > 0 ? variations : parseVariations(textContent);
      if (emailVariations.length === 0) {
        body = <LandingPagePreview textContent={textContent} assetType="email_copy" />;
      } else {
        body = (
          <VariationCarousel
            variations={emailVariations}
            renderCard={(v) => (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider text-center">{v.variationLabel}</p>
                <EmailPreview v={v} />
              </div>
            )}
          />
        );
      }
    } else if (assetType === "image_prompts" && textContent) {
      body = <ImagePromptsPreview textContent={textContent} images={images} />;
    } else if (assetType === "video_script" && textContent) {
      body = <VideoScriptPreview textContent={textContent} />;
    } else if (assetType === "offer_variations" && textContent) {
      body = <OfferVariationsPreview textContent={textContent} />;
    } else if (assetType === "banner_graphics" && textContent) {
      body = <BannerGraphicsPreview textContent={textContent} images={images} />;
    } else if (assetType === "social_captions" && textContent) {
      body = <SocialCaptionsPlatformPreview textContent={textContent} images={images} imageAssociations={imageAssociations} imagePool={imagePool} currentPostIndex={socialPostIndex} onPostIndexChange={onSocialPostIndexChange} />;
    } else if (variations.length === 0 && textContent) {
      body = <SocialCaptionsPlatformPreview textContent={textContent} images={images} imageAssociations={imageAssociations} imagePool={imagePool} currentPostIndex={socialPostIndex} onPostIndexChange={onSocialPostIndexChange} />;
    } else if (variations.length === 0) {
      body = (
        <div className="glass-panel rounded-xl p-6 text-center">
          <p className="text-sm text-muted-foreground">No preview available. Generate content first.</p>
        </div>
      );
    } else {
      const renderCard = (platform: string) => (v: ParsedVariation) => {
        switch (platform) {
          case "facebook": return <FacebookAdPreview v={v} />;
          case "instagram": return <InstagramPreview v={v} />;
          case "linkedin": return <LinkedInPreview v={v} />;
          case "twitter": return <TwitterPreview v={v} />;
          case "email": return <EmailPreview v={v} />;
          default: return <GenericPreview v={v} />;
        }
      };
      const platformLabels: Record<string, string> = {
        facebook: "Facebook", instagram: "Instagram", linkedin: "LinkedIn",
        twitter: "X / Twitter", email: "Email", tiktok: "TikTok", generic: "Other",
      };
      body = (
        <div className="space-y-4">
          {sortedKeys.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              {sortedKeys.map((key) => (
                <button key={key} onClick={() => setActivePlatform(key)}
                  className={cn("px-3 py-1.5 text-xs font-medium rounded-lg transition-all",
                    activePlatform === key ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground")}>
                  {platformLabels[key] || key} ({groups[key].length})
                </button>
              ))}
            </div>
          )}
          {groups[activePlatform] && (
            <VariationCarousel variations={groups[activePlatform]} renderCard={renderCard(activePlatform)} />
          )}
        </div>
      );
    }
  }

  // Compute the visible/copyable text for the current preview
  const getCopyText = () => {
    if (assetType === "email_copy" && groups["email"]?.length) {
      return groups["email"].map(v => [v.subject && `Subject: ${v.subject}`, v.body, v.cta && `CTA: ${v.cta}`].filter(Boolean).join("\n")).join("\n\n---\n\n");
    }
    if (variations.length > 0 && groups[activePlatform]) {
      return groups[activePlatform].map(v => [v.headline, v.subject, v.body, v.cta].filter(Boolean).join("\n")).join("\n\n---\n\n");
    }
    return textContent ?? "";
  };

  return (
    <div className="relative">
      <div className="absolute top-2 right-2 z-10">
        <CopyButton getText={getCopyText} size="icon" variant="outline" />
      </div>
      {body}
    </div>
  );
}
