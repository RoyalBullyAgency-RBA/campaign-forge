// PROTOTYPE, throwaway. A client's reels: a list, and one reel as seven steps. Each step is kept, or steered
// (redone with a note), and a step waits until every step before it is kept. Every model here is a timer;
// the log says what the real app would have sent.
import { useState, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Check, CircleAlert, Clock, Copy, Download, Eye, Image as ImageIcon, Loader2, Play, Plus, Trash2, Wand2 } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { KIND_LABEL, kindOf, voiceModel, type Client } from "./data";
import { ClientHeader, useCurrentClient } from "./ClientPages";
import { MentionInput, PromptView } from "./MentionInput";
import {
  IMAGE_MODEL,
  MIN_SECONDS,
  POSTED_RANGE,
  STEPS,
  STEP_KEYS,
  VIDEO_MODELS,
  currentStep,
  isFinished,
  isWaiting,
  missingIn,
  mockScript,
  proseOf,
  readSeconds,
  reelTitle,
  referenceSlots,
  videoModel,
  type Prompt,
  type Reel,
  type StepKey,
  type VideoModelId,
} from "./reelData";
import { useStore } from "./store";
import { Badge, Card, Hint, PageHeader, Section, Tag, speak, timeAgo } from "./ui";

const reelsPath = (c: Client) => `/v2/clients/${c.id}/reels`;

// ---- Where a reel is, in words ----

type View = "waiting" | "draft" | "working" | "review" | "kept" | "stale";

function viewOf(r: Reel, key: StepKey | "finished"): View {
  if (key === "finished") return isWaiting(r, "finished") ? "waiting" : "kept";
  if (isWaiting(r, key)) return "waiting";
  const s = r.steps[key];
  if (s.status === "working") return "working";
  if (s.status === "review" && s.stale) return "stale";
  return s.status;
}

const VIEW_TAG: Record<View, { label: string; icon: typeof Check; tone?: "warning" }> = {
  waiting: { label: "Waiting", icon: Clock },
  draft: { label: "To do", icon: Wand2 },
  working: { label: "Working", icon: Loader2 },
  review: { label: "To review", icon: Eye },
  kept: { label: "Kept", icon: Check },
  stale: { label: "Out of date", icon: CircleAlert, tone: "warning" },
};

function StepTag({ view, finished }: { view: View; finished?: boolean }) {
  const t = VIEW_TAG[view];
  return (
    <Tag tone={t.tone} icon={t.icon} className={cn(view === "working" && "[&>svg]:animate-spin", (view === "review" || view === "draft") && "border-foreground/30 text-foreground")}>
      {finished && view === "kept" ? "Done" : t.label}
    </Tag>
  );
}

function whereText(r: Reel) {
  if (isFinished(r)) return "Finished";
  const i = currentStep(r);
  const key = STEP_KEYS[i];
  return `Step ${i + 1} of ${STEPS.length}: ${STEPS[i].title}, ${VIEW_TAG[viewOf(r, key)].label.toLowerCase()}`;
}

// ---- Reels list ----

export function ReelsPage() {
  const c = useCurrentClient();
  const { reels, createReel } = useStore();
  const navigate = useNavigate();
  if (!c) return <Navigate to="/v2/clients" replace />;
  const mine = reels.filter((r) => r.clientId === c.id).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return (
    <>
      <ClientHeader c={c} />
      <div className="max-w-[64rem]">
        <Section
          title="Reels"
          description="Short vertical videos, made one step at a time. Nothing is posted from here: you download the finished reel and post it yourself."
          actions={
            <Button size="sm" onClick={() => navigate(`${reelsPath(c)}/${createReel(c)}`)}>
              <Plus aria-hidden /> New reel
            </Button>
          }
        >
          {mine.length === 0 ? (
            <Card padded className="text-center">
              <div className="py-4">
                <p className="text-sm font-medium">No reels for {c.name} yet.</p>
                <Hint className="mt-1">A reel starts from a topic. The script, frame, video and voice follow, each one checked before the next.</Hint>
              </div>
            </Card>
          ) : (
            <div className="overflow-hidden rounded-lg border bg-card">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="pl-4">Reel</TableHead>
                    <TableHead>Where it is</TableHead>
                    <TableHead className="pr-4">Last edited</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {mine.map((r) => (
                    <TableRow key={r.id} className="cursor-pointer" onClick={() => navigate(`${reelsPath(c)}/${r.id}`)}>
                      <TableCell className="py-2.5 pl-4">
                        <Link to={`${reelsPath(c)}/${r.id}`} onClick={(e) => e.stopPropagation()} className="font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
                          {reelTitle(r)}
                        </Link>
                      </TableCell>
                      <TableCell>{isFinished(r) ? <Badge><Check className="h-3 w-3" aria-hidden /> Finished</Badge> : <span className="text-muted-foreground">{whereText(r)}</span>}</TableCell>
                      <TableCell className="whitespace-nowrap pr-4 text-muted-foreground">{timeAgo(r.updatedAt)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </Section>
      </div>
    </>
  );
}

// ---- One reel ----

export function ReelPage() {
  const c = useCurrentClient();
  const { reelId } = useParams();
  const { reels, deleteReel } = useStore();
  const [confirm, setConfirm] = useState(false);
  const navigate = useNavigate();
  const r = reels.find((x) => x.id === reelId && x.clientId === c?.id);
  if (!c) return <Navigate to="/v2/clients" replace />;
  if (!r) return <Navigate to={reelsPath(c)} replace />;

  return (
    <>
      <Link to={reelsPath(c)} className="mb-3 inline-flex items-center gap-1.5 rounded text-[0.8125rem] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> {c.name} reels
      </Link>
      <PageHeader
        title={reelTitle(r)}
        description={
          <>
            {whereText(r)} · Last edited {timeAgo(r.updatedAt)}
          </>
        }
        actions={
          <Button variant="ghost" size="sm" className="text-muted-foreground hover:text-destructive" onClick={() => setConfirm(true)}>
            <Trash2 aria-hidden /> Delete reel
          </Button>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)] xl:gap-8">
        <StepNav r={r} />
        <ol className="min-w-0 max-w-[56rem] space-y-4">
          <TopicStep c={c} r={r} />
          <ScriptStep c={c} r={r} />
          <FrameStep c={c} r={r} />
          <VideoStep c={c} r={r} />
          <VoiceStep c={c} r={r} />
          <OverlayStep c={c} r={r} />
          <FinishedStep c={c} r={r} />
        </ol>
      </div>
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete "{reelTitle(r)}"?</AlertDialogTitle>
            <AlertDialogDescription>This deletes the reel and everything made for it: script, frames, videos and voice-overs. You can't undo this.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep reel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                deleteReel(r.id);
                navigate(reelsPath(c));
              }}
            >
              Delete reel
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

// The steps, with where each one is, and the latest result beside them. Clicking jumps to the step.
function StepNav({ r }: { r: Reel }) {
  return (
    <aside className="hidden lg:block">
      <div className="sticky top-6 space-y-5">
        <nav aria-label="Steps" className="flex flex-col gap-0.5">
          {STEPS.map((s, i) => {
            const v = viewOf(r, s.key);
            return (
              <a
                key={s.key}
                href={`#step-${s.key}`}
                onClick={(e) => {
                  e.preventDefault();
                  document.getElementById(`step-${s.key}`)?.scrollIntoView({ block: "start" });
                }}
                className={cn(
                  "flex min-h-9 items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm outline-none transition-colors hover:bg-accent/30 focus-visible:ring-2 focus-visible:ring-ring",
                  v === "waiting" ? "text-muted-foreground" : "font-medium",
                  i === currentStep(r) && "bg-accent text-accent-foreground hover:bg-accent",
                )}
              >
                <StepNumber n={i + 1} view={v} />
                <span className="min-w-0 flex-1 truncate">{s.title}</span>
              </a>
            );
          })}
        </nav>
        <SoFar r={r} />
      </div>
    </aside>
  );
}

function StepNumber({ n, view }: { n: number; view: View }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold tabular-nums",
        view === "kept" ? "border-transparent bg-primary text-primary-foreground" : view === "waiting" ? "text-muted-foreground" : view === "stale" ? "border-warning/60 text-warning" : "border-foreground/50",
      )}
      aria-hidden
    >
      {view === "kept" ? <Check className="h-3.5 w-3.5" /> : n}
    </span>
  );
}

// The furthest thing made so far, as a small preview.
function SoFar({ r }: { r: Reel }) {
  const c = useCurrentClient();
  if (!c) return null;
  const s = r.steps;
  const media =
    s.overlay.version > 0 ? (
      <MockMedia kind="video" version={s.video.version} label={`Video v${s.video.version}`} seconds={r.video.seconds} overlay={overlayOf(c, r)} />
    ) : s.video.version > 0 ? (
      <MockMedia kind="video" version={s.video.version} label={`Video v${s.video.version}`} seconds={r.video.seconds} />
    ) : s.frame.version > 0 ? (
      <MockMedia kind="frame" version={s.frame.version} label={`Starting frame v${s.frame.version}`} />
    ) : null;
  return (
    <div>
      <p className="mb-2 text-xs font-medium text-muted-foreground">So far</p>
      {media ?? (
        <div className="flex aspect-[9/16] w-full max-w-[11rem] items-center justify-center rounded-md border border-dashed text-center text-[0.8125rem] text-muted-foreground">
          <span className="px-4">The starting frame shows here once it's made.</span>
        </div>
      )}
    </div>
  );
}

// ---- Shared step pieces ----

function StepCard({ r, step, children, summary, onReopen }: { r: Reel; step: StepKey | "finished"; children?: ReactNode; summary?: ReactNode; onReopen?: () => void }) {
  const i = STEPS.findIndex((s) => s.key === step);
  const v = viewOf(r, step);
  const blocker = currentStep(r);
  return (
    <li id={`step-${step}`} className="scroll-mt-6 list-none">
      <Card
        className={cn(v === "waiting" && "bg-transparent", (v === "draft" || v === "review" || v === "stale" || v === "working") && "border-foreground/30")}
        header={
          <>
            <div className="flex min-w-0 items-center gap-2.5">
              <StepNumber n={i + 1} view={v} />
              <h2 className={cn("text-sm font-semibold leading-6", v === "waiting" && "text-muted-foreground")}>{STEPS[i].title}</h2>
              <StepTag view={v} finished={step === "finished"} />
            </div>
            {v === "kept" && onReopen && (
              <Button variant="outline" size="sm" onClick={onReopen}>
                Change
              </Button>
            )}
          </>
        }
      >
        {v === "waiting" ? (
          <Hint className="px-4 py-3">
            Opens once step {blocker + 1}, {STEPS[blocker].title.toLowerCase()}, is kept.
          </Hint>
        ) : v === "kept" && summary ? (
          <div className="px-4 py-3">{summary}</div>
        ) : (
          <div className="space-y-4 p-4">
            {v === "stale" && (
              <p className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-warning">
                <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                Made before an earlier step was changed. Keep it as it is, or redo it.
              </p>
            )}
            {children}
          </div>
        )}
      </Card>
    </li>
  );
}

// Keep, or steer: a note on what to change, then the step runs again with it.
// `noNote`: steps whose tool takes no instructions (a voice take, our own overlay code) redo without a note.
function KeepOrSteer({
  onKeep,
  onRedo,
  notes,
  keepLabel = "Keep",
  noNote,
  disabled,
  keepDisabled,
  why,
}: {
  onKeep: () => void;
  onRedo: (note?: string) => void;
  notes: string[];
  keepLabel?: string;
  noNote?: string;
  disabled?: boolean;
  keepDisabled?: boolean;
  why?: string;
}) {
  const [steering, setSteering] = useState(false);
  const [note, setNote] = useState("");
  return (
    <div className="space-y-3 border-t pt-4">
      {steering ? (
        <div className="space-y-2">
          <Label htmlFor="steer-note">What should change?</Label>
          <Textarea id="steer-note" autoFocus rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Warmer light, and Dale closer to the camera" className="min-h-0" />
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              disabled={disabled}
              onClick={() => {
                onRedo(note.trim() || undefined);
                setSteering(false);
                setNote("");
              }}
            >
              {note.trim() ? "Redo with note" : "Redo"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSteering(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" disabled={keepDisabled} onClick={onKeep}>
            <Check aria-hidden /> {keepLabel}
          </Button>
          <Button size="sm" variant="outline" disabled={disabled} onClick={() => (noNote ? onRedo() : setSteering(true))}>
            {noNote ? "Redo" : "Steer"}
          </Button>
          {why && <Hint>{why}</Hint>}
          {noNote && !why && <Hint>{noNote}</Hint>}
        </div>
      )}
      {notes.length > 0 && (
        <div>
          <p className="text-xs font-medium text-muted-foreground">Earlier notes</p>
          <ul className="mt-1 space-y-0.5">
            {notes.map((n, i) => (
              <li key={i} className="text-[0.8125rem] leading-5 text-muted-foreground">
                {i + 1}. “{n}”
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Working({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-2.5 rounded-md border border-dashed px-3 py-6 text-sm text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
      {children}
    </div>
  );
}

// ---- Mock media: a 9:16 box standing in for an image or a video ----

type Overlay = { hook: string | null; logo: string | null; phone: string | null; endCard: string | null };
const overlayOf = (c: Client, r: Reel): Overlay => ({
  hook: r.overlay.hookText.trim() || r.topic.trim() || null,
  logo: c.brand.logos.find((l) => l.id === r.overlay.logoId)?.label ?? null,
  phone: c.business.phones.find((p) => p.id === r.overlay.phoneId)?.value ?? null,
  endCard: r.overlay.endCard ? r.overlay.endCardText || " " : null,
});

function MockMedia({ kind, version, label, seconds, overlay, className }: { kind: "frame" | "video"; version: number; label: string; seconds?: number; overlay?: Overlay; className?: string }) {
  const h = (version * 47 + (kind === "video" ? 20 : 200)) % 360;
  return (
    <figure
      className={cn("relative aspect-[9/16] w-full max-w-[11rem] shrink-0 overflow-hidden rounded-md border", className)}
      style={{ background: `linear-gradient(165deg, hsl(${h} 22% 26%), hsl(${(h + 50) % 360} 18% 12%) 70%)` }}
      aria-label={label}
    >
      <div className="absolute inset-0 flex items-center justify-center text-foreground/60" aria-hidden>
        {kind === "video" ? (
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-background/60">
            <Play className="h-5 w-5" />
          </span>
        ) : (
          <ImageIcon className="h-6 w-6" />
        )}
      </div>
      {seconds && <span className="absolute left-2 top-2 rounded bg-background/70 px-1.5 py-0.5 text-[0.625rem] tabular-nums">0:{String(seconds).padStart(2, "0")}</span>}
      {overlay?.logo && <span className="absolute right-2 top-2 rounded bg-background/80 px-1.5 py-0.5 text-[0.625rem] font-semibold">Logo · {overlay.logo}</span>}
      {overlay?.hook && <span className="absolute inset-x-3 top-[22%] line-clamp-2 rounded bg-background/85 px-1.5 py-1 text-center text-[0.6875rem] font-bold leading-tight">{overlay.hook}</span>}
      {overlay?.phone && <span className="absolute bottom-8 right-2 rounded bg-background/85 px-1.5 py-1 text-right text-[0.625rem] font-semibold leading-tight tabular-nums">Give Us a Call<br />{overlay.phone}</span>}
      <figcaption className="absolute inset-x-0 bottom-0 truncate bg-background/60 px-2 py-1 text-[0.6875rem] text-foreground/80">
        {label}
        {overlay?.endCard ? " · end card" : ""}
      </figcaption>
    </figure>
  );
}

// ---- What a prompt box will actually send ----

function SentProse({ c, prompt }: { c: Client; prompt: Prompt }) {
  const missing = missingIn(prompt, c);
  const prose = proseOf(prompt, c);
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-muted-foreground">Prompt as sent</p>
      <p className={cn("rounded-md bg-muted/40 px-3 py-2 text-sm", !prose && "text-muted-foreground")}>{prose || "Nothing yet."}</p>
      {missing.length > 0 && (
        <p className="flex items-start gap-2 text-[0.8125rem] leading-5 text-destructive">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          {missing.map((m) => m.name).join(" and ")} {missing.length === 1 ? "was" : "were"} deleted from the Profile. Remove {missing.length === 1 ? "that mention" : "those mentions"} or mention someone else before this runs.
        </p>
      )}
    </div>
  );
}

function ReferenceSlots({ c, r, editable }: { c: Client; r: Reel; editable: boolean }) {
  const { updateReel } = useStore();
  const slots = referenceSlots(r.frame.prompt, c, r.frame.omitted);
  const sent = slots.filter((s) => s.state === "sent").length;
  const noRoom = slots.filter((s) => s.state === "no room").length;
  const owners = [...new Set(slots.map((s) => s.owner))];
  const mentioned = new Set(r.frame.prompt.filter((p) => p.t === "mention").map((p) => (p.t === "mention" ? `${p.kind}-${p.id}` : "")));
  const photoless = [...c.people.map((p) => ({ key: `person-${p.id}`, name: p.name, n: p.photos.length })), ...c.objects.map((o) => ({ key: `object-${o.id}`, name: o.name, n: o.photos.length }))].filter(
    (x) => mentioned.has(x.key) && x.n === 0,
  );
  const toggle = (id: string) =>
    updateReel(r.id, (x) => ({ ...x, frame: { ...x.frame, omitted: x.frame.omitted.includes(id) ? x.frame.omitted.filter((o) => o !== id) : [...x.frame.omitted, id] } }));
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-xs font-medium text-muted-foreground">Reference images</p>
        <p className={cn("text-[0.8125rem] tabular-nums", sent >= IMAGE_MODEL.refLimit ? "font-medium text-foreground" : "text-muted-foreground")}>
          {sent} of {IMAGE_MODEL.refLimit} slots ({IMAGE_MODEL.name})
        </p>
      </div>
      {slots.length === 0 ? (
        <Hint>No one is mentioned, so only the prompt goes. Mention a person or object to send their photos.</Hint>
      ) : (
        <div className="space-y-2.5">
          {owners.map((o) => (
            <div key={`${o.kind}-${o.id}`} className="flex flex-wrap items-center gap-2">
              <span className="w-32 shrink-0 truncate text-[0.8125rem] font-medium" title={o.name}>
                {o.name}
              </span>
              {slots
                .filter((s) => s.owner === o)
                .map((s) => (
                  <button
                    key={s.photo.id}
                    type="button"
                    disabled={!editable || s.state === "no room"}
                    onClick={() => toggle(s.photo.id)}
                    title={s.state === "sent" ? `${s.photo.name}: sent. Click to leave it out.` : s.state === "left out" ? `${s.photo.name}: left out. Click to send it.` : `${s.photo.name}: no room. Leave out another photo first.`}
                    aria-pressed={s.state === "sent"}
                    className={cn(
                      "relative h-12 w-12 overflow-hidden rounded-md border bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default",
                      s.state === "sent" ? "border-foreground/60" : "opacity-40",
                    )}
                  >
                    {s.photo.previewUrl ? <img src={s.photo.previewUrl} alt="" className="h-full w-full object-cover" /> : <ImageIcon className="mx-auto h-4 w-4 text-muted-foreground" aria-hidden />}
                    {s.state !== "sent" && <span className="absolute inset-x-0 bottom-0 bg-background/80 text-[0.5625rem] leading-3">{s.state === "left out" ? "Left out" : "No room"}</span>}
                  </button>
                ))}
            </div>
          ))}
        </div>
      )}
      {noRoom > 0 && (
        <Hint>
          {noRoom} photo{noRoom === 1 ? " doesn't" : "s don't"} fit. Everyone mentioned gets a slot before anyone gets a second; leave photos out to choose which go.
        </Hint>
      )}
      {photoless.map((p) => (
        <Hint key={p.key}>{p.name} has no photos, so only the name goes.</Hint>
      ))}
    </div>
  );
}

// ---- 1. Topic ----

function TopicStep({ c, r }: { c: Client; r: Reel }) {
  const { updateReel, reopenStep, log } = useStore();
  const keep = () => {
    updateReel(r.id, (x) => ({ ...x, topic: x.topic.trim(), steps: { ...x.steps, topic: { ...x.steps.topic, status: "kept", version: x.steps.topic.version + 1 } } }));
    log(`Would save the reel's topic: "${r.topic.trim()}".`);
  };
  return (
    <StepCard r={r} step="topic" summary={<p className="text-sm">{r.topic}</p>} onReopen={() => reopenStep(r.id, "topic")}>
      <div className="grid gap-1.5">
        <Label htmlFor="topic">What's the reel about?</Label>
        <Input
          id="topic"
          className="h-9"
          value={r.topic}
          placeholder={c.business.services[0] ? `Why ${c.business.services[0].value.toLowerCase()} can't wait` : "What a roof cricket does"}
          onChange={(e) => updateReel(r.id, (x) => ({ ...x, topic: e.target.value }))}
          onKeyDown={(e) => e.key === "Enter" && r.topic.trim() && keep()}
        />
        <Hint>One idea, in your own words. The script is written from it.</Hint>
      </div>
      <Button size="sm" disabled={!r.topic.trim()} onClick={keep}>
        <Check aria-hidden /> Keep topic
      </Button>
    </StepCard>
  );
}

// ---- 2. Script and caption ----

function ScriptStep({ c, r }: { c: Client; r: Reel }) {
  const { updateReel, runStep, keepStep, reopenStep, log } = useStore();
  const st = r.steps.script;
  const write = (note?: string) => {
    log(
      `Would ask the writing model for a reel script and caption from the topic "${r.topic}" and ${c.name}'s Business details (name in content, phones, services, cities, offers)${note ? `, with the current script and the note "${note}"` : ""}.`,
    );
    runStep(r.id, "script", note, (x) => ({ ...x, ...mockScript(c, x.topic, x.steps.script.version + 1, note) }));
  };
  return (
    <StepCard
      r={r}
      step="script"
      onReopen={() => reopenStep(r.id, "script")}
      summary={
        <div className="space-y-2">
          <p className="text-sm">{r.script}</p>
          <p className="text-[0.8125rem] leading-5 text-muted-foreground">
            <span className="font-medium text-foreground">Caption:</span> {r.caption}
          </p>
        </div>
      }
    >
      {st.status === "working" ? (
        <Working>Writing the script and caption…</Working>
      ) : st.status === "draft" ? (
        <>
          <Hint>Written by AI from the topic and the client's Business details. You can edit it before you keep it.</Hint>
          <Button size="sm" onClick={() => write()}>
            <Wand2 aria-hidden /> Write script and caption
          </Button>
        </>
      ) : (
        <>
          <div className="grid gap-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <Label htmlFor="script">Script</Label>
              <Hint>Reads in about {readSeconds(r.script)} s</Hint>
            </div>
            <Textarea id="script" rows={4} value={r.script} onChange={(e) => updateReel(r.id, (x) => ({ ...x, script: e.target.value }))} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="caption">Caption</Label>
            <Textarea id="caption" rows={2} value={r.caption} onChange={(e) => updateReel(r.id, (x) => ({ ...x, caption: e.target.value }))} />
          </div>
          <KeepOrSteer
            notes={st.notes}
            onKeep={() => {
              keepStep(r.id, "script");
              log("Would save the script and caption as written.");
            }}
            onRedo={write}
          />
        </>
      )}
    </StepCard>
  );
}

// ---- 3. Starting frame ----

function FrameStep({ c, r }: { c: Client; r: Reel }) {
  const { updateReel, runStep, keepStep, reopenStep, log } = useStore();
  const st = r.steps.frame;
  const prose = proseOf(r.frame.prompt, c);
  const missing = missingIn(r.frame.prompt, c);
  const blocked = !prose || missing.length > 0;
  const slots = referenceSlots(r.frame.prompt, c, r.frame.omitted).filter((s) => s.state === "sent");
  const changed = st.version > 0 && r.frame.sent && r.frame.sent.prose !== prose;

  const make = (note?: string) => {
    const text = note ? `${prose} Change from the last try: ${note}.` : prose;
    const photos = slots.map((s) => s.photo.name);
    log(`Would call ${IMAGE_MODEL.name} on ${IMAGE_MODEL.host} at 9:16 with the prompt "${text}" and ${photos.length} reference image${photos.length === 1 ? "" : "s"}${photos.length ? `: ${photos.join(", ")}` : ""}. Uses Leonardo credits.`);
    runStep(r.id, "frame", note, (x) => ({ ...x, frame: { ...x.frame, sent: { prose, photos } } }));
  };

  return (
    <StepCard
      r={r}
      step="frame"
      onReopen={() => reopenStep(r.id, "frame")}
      summary={
        <div className="flex gap-4">
          <MockMedia kind="frame" version={st.version} label={`Starting frame v${st.version}`} className="max-w-[6rem]" />
          <div className="min-w-0 space-y-1">
            <PromptView c={c} prompt={r.frame.prompt} />
            <Hint>
              Made by {IMAGE_MODEL.name} with {r.frame.sent?.photos.length ?? slots.length} reference image{(r.frame.sent?.photos.length ?? slots.length) === 1 ? "" : "s"}.
            </Hint>
          </div>
        </div>
      }
    >
      <div className={cn("grid gap-4", st.version > 0 && "md:grid-cols-[11rem_minmax(0,1fr)]")}>
        {st.version > 0 && (st.status === "working" ? <div className="flex aspect-[9/16] max-w-[11rem] items-center justify-center rounded-md border border-dashed"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Making" /></div> : <MockMedia kind="frame" version={st.version} label={`Starting frame v${st.version}`} />)}
        <div className="min-w-0 space-y-4">
          <div className="grid gap-1.5">
            <Label>Describe the starting frame</Label>
            <MentionInput
              key={`${r.id}-frame`}
              c={c}
              label="Starting frame prompt"
              value={r.frame.prompt}
              onChange={(prompt) => updateReel(r.id, (x) => ({ ...x, frame: { ...x.frame, prompt } }))}
              placeholder="Dale kneels next to the roof cricket behind the chimney…"
              disabled={st.status === "working"}
            />
          </div>
          <div className="space-y-4 rounded-md border px-3 py-3">
            <p className="text-sm font-medium">What goes to {IMAGE_MODEL.name}</p>
            <SentProse c={c} prompt={r.frame.prompt} />
            <ReferenceSlots c={c} r={r} editable={st.status !== "working"} />
          </div>
          {st.status === "working" ? (
            <Working>Making the starting frame…</Working>
          ) : st.status === "draft" ? (
            <div className="flex flex-wrap items-center gap-3">
              <Button size="sm" disabled={blocked} onClick={() => make()}>
                <Wand2 aria-hidden /> Make starting frame
              </Button>
              <Hint>Each try uses Leonardo credits.</Hint>
            </div>
          ) : (
            <>
              {changed && <Hint>The prompt changed since this frame was made. Steer or redo to use it.</Hint>}
              <KeepOrSteer
                notes={st.notes}
                disabled={blocked}
                keepLabel="Keep frame"
                onKeep={() => {
                  keepStep(r.id, "frame");
                  log(`Would keep starting frame v${st.version} for the video step.`);
                }}
                onRedo={make}
              />
            </>
          )}
        </div>
      </div>
    </StepCard>
  );
}

// ---- 4. Video ----

const videoKey = (r: Reel) => `${r.video.model}|${r.video.resolution}|${r.video.seconds}`;

function VideoStep({ c, r }: { c: Client; r: Reel }) {
  const { updateReel, runStep, keepStep, reopenStep, log } = useStore();
  const st = r.steps.video;
  const model = videoModel(r.video.model);
  const prose = proseOf(r.video.prompt, c);
  const blocked = !prose || missingIn(r.video.prompt, c).length > 0;
  const changed = st.version > 0 && r.video.sent && (r.video.sent.prose !== prose || r.video.sent.key !== videoKey(r));
  const busy = st.status === "working";

  const setModel = (id: VideoModelId) =>
    updateReel(r.id, (x) => {
      const m = videoModel(id);
      return { ...x, video: { ...x.video, model: id, resolution: m.resolutions.includes(x.video.resolution) ? x.video.resolution : m.resolutions[0], seconds: Math.min(x.video.seconds, m.maxSeconds) } };
    });

  const make = (note?: string) => {
    const text = note ? `${prose} Change from the last try: ${note}.` : prose;
    log(`Would call ${model.name} (image to video) with starting frame v${r.steps.frame.version}, the prompt "${text}", ${r.video.seconds} s, ${r.video.resolution}, 9:16, its own sound off. No reference images.`);
    runStep(r.id, "video", note, (x) => ({ ...x, video: { ...x.video, sent: { prose, key: videoKey(x) } } }));
  };

  return (
    <StepCard
      r={r}
      step="video"
      onReopen={() => reopenStep(r.id, "video")}
      summary={
        <div className="flex gap-4">
          <MockMedia kind="video" version={st.version} label={`Video v${st.version}`} seconds={r.video.seconds} className="max-w-[6rem]" />
          <div className="min-w-0 space-y-1">
            <PromptView c={c} prompt={r.video.prompt} />
            <Hint>
              {model.name}, {r.video.seconds} s, {r.video.resolution}, 9:16.
            </Hint>
          </div>
        </div>
      }
    >
      <div className={cn("grid gap-4", st.version > 0 && "md:grid-cols-[11rem_minmax(0,1fr)]")}>
        {st.version > 0 &&
          (busy ? (
            <div className="flex aspect-[9/16] max-w-[11rem] items-center justify-center rounded-md border border-dashed">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Making" />
            </div>
          ) : (
            <MockMedia kind="video" version={st.version} label={`Video v${st.version}`} seconds={r.video.seconds} />
          ))}
        <div className="min-w-0 space-y-4">
          <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
            <div className="grid gap-1.5 sm:col-span-2">
              <p className="text-sm font-medium">Video model</p>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Video model">
                {VIDEO_MODELS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    disabled={busy}
                    aria-pressed={r.video.model === m.id}
                    onClick={() => setModel(m.id)}
                    className={cn(
                      "h-8 rounded-md border px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      r.video.model === m.id ? "bg-accent font-medium text-accent-foreground" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
                    )}
                  >
                    {m.name}
                  </button>
                ))}
              </div>
              <Hint>{model.note}</Hint>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="video-res">Resolution</Label>
              <Select value={r.video.resolution} disabled={busy} onValueChange={(v) => updateReel(r.id, (x) => ({ ...x, video: { ...x.video, resolution: v } }))}>
                <SelectTrigger id="video-res" className="h-9 w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {model.resolutions.map((res) => (
                    <SelectItem key={res} value={res}>
                      {res}
                      {res === "480p" ? " (cheap test)" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="video-len">
                Length <span className="font-normal tabular-nums text-muted-foreground">{r.video.seconds} s</span>
              </Label>
              <input
                id="video-len"
                type="range"
                min={MIN_SECONDS}
                max={model.maxSeconds}
                step={1}
                disabled={busy}
                value={r.video.seconds}
                onChange={(e) => updateReel(r.id, (x) => ({ ...x, video: { ...x.video, seconds: Number(e.target.value) } }))}
                className="h-9 w-full max-w-xs accent-[hsl(var(--foreground))]"
              />
              <Hint>
                {MIN_SECONDS}–{model.maxSeconds} s on {model.name}, always 9:16. Posted reels run {POSTED_RANGE}. The script reads in about {readSeconds(r.script)} s.
              </Hint>
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label>Describe the motion</Label>
            <MentionInput
              key={`${r.id}-video`}
              c={c}
              label="Motion prompt"
              value={r.video.prompt}
              onChange={(prompt) => updateReel(r.id, (x) => ({ ...x, video: { ...x.video, prompt } }))}
              placeholder="Slow push in as Dale taps the roof cricket…"
              disabled={busy}
            />
          </div>
          <div className="space-y-4 rounded-md border px-3 py-3">
            <p className="text-sm font-medium">What goes to {model.name}</p>
            <SentProse c={c} prompt={r.video.prompt} />
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">Images</p>
              <div className="flex items-center gap-3">
                <MockMedia kind="frame" version={r.steps.frame.version} label={`v${r.steps.frame.version}`} className="max-w-[2.5rem] [&_figcaption]:hidden" />
                <Hint>
                  Starting frame v{r.steps.frame.version} only. Mentions go as names; people's and objects' photos already went into the frame in step 3. The video's own sound is turned off, because the voice in step 5 replaces it.
                </Hint>
              </div>
            </div>
          </div>
          {busy ? (
            <Working>Making the video. Real runs take minutes…</Working>
          ) : st.status === "draft" ? (
            <div className="flex flex-wrap items-center gap-3">
              <Button size="sm" disabled={blocked} onClick={() => make()}>
                <Wand2 aria-hidden /> Make video
              </Button>
              <Hint>Each try uses credits; 480p on Seedance is the cheap way to test.</Hint>
            </div>
          ) : (
            <>
              {changed && <Hint>The prompt or settings changed since this video was made. Steer or redo to use them.</Hint>}
              <KeepOrSteer
                notes={st.notes}
                disabled={blocked}
                keepLabel="Keep video"
                onKeep={() => {
                  keepStep(r.id, "video");
                  log(`Would keep video v${st.version}.`);
                }}
                onRedo={make}
              />
            </>
          )}
        </div>
      </div>
    </StepCard>
  );
}

// ---- 5. Voice ----

function VoiceStep({ c, r }: { c: Client; r: Reel }) {
  const { voices, updateReel, runStep, keepStep, reopenStep, log } = useStore();
  const st = r.steps.voice;
  const person = c.people.find((p) => p.id === r.voice.personId);
  const voice = voices.find((v) => v.voice_id === person?.voiceId);
  const model = voiceModel(c.voiceModel);
  const reads = readSeconds(r.script);
  const tooLong = reads > r.video.seconds;
  const make = () => {
    if (!person || !voice) return;
    log(
      `Would POST /v1/text-to-speech/${voice.voice_id} with model_id ${model.id}, the script (${r.script.length} characters) and the client's pronunciation dictionary for ${model.name}. Then our own code swaps it in for video v${r.steps.video.version}'s own sound. Uses ElevenLabs credits.`,
    );
    runStep(r.id, "voice", undefined, (x) => x);
  };
  const withVoice = c.people.filter((p) => p.voiceId);
  return (
    <StepCard
      r={r}
      step="voice"
      onReopen={() => reopenStep(r.id, "voice")}
      summary={
        <p className="text-sm">
          Read by <span className="font-medium">{person?.name ?? "someone no longer on the Profile"}</span> ({voice?.name ?? "voice gone"}, {model.name}), take {st.version}. Replaces the video's own sound.
        </p>
      }
    >
      {withVoice.length === 0 ? (
        <Hint>
          No one on {c.name} has a voice yet.{" "}
          <Link to={`/v2/clients/${c.id}/profile#people`} className="font-medium text-foreground underline underline-offset-2">
            Choose one in the Profile
          </Link>
          .
        </Hint>
      ) : (
        <div className="grid gap-1.5">
          <Label htmlFor="voice-person">Who reads it</Label>
          <Select value={r.voice.personId ?? undefined} disabled={st.status === "working"} onValueChange={(v) => updateReel(r.id, (x) => ({ ...x, voice: { personId: v } }))}>
            <SelectTrigger id="voice-person" className="h-9 max-w-sm">
              <SelectValue placeholder="Choose a person" />
            </SelectTrigger>
            <SelectContent>
              {c.people.map((p) => {
                const v = voices.find((x) => x.voice_id === p.voiceId);
                return (
                  <SelectItem key={p.id} value={p.id} disabled={!v}>
                    {p.name}
                    <span className="ml-2 text-xs text-muted-foreground">{v ? `${KIND_LABEL[kindOf(v.category)]} voice` : "no voice"}</span>
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>
          <Hint>
            The script from step 2, in their ElevenLabs voice, with {model.name} (set in the client's Settings). It replaces the video's own sound.
          </Hint>
          <p className={cn("text-[0.8125rem] leading-5", tooLong ? "text-warning" : "text-muted-foreground")}>
            The script reads in about {reads} s and the video is {r.video.seconds} s.
            {tooLong && " The end of the voice-over would be cut. Shorten the script in step 2 or make a longer video in step 4."}
          </p>
        </div>
      )}
      {st.status === "working" ? (
        <Working>Recording the voice-over…</Working>
      ) : st.status === "draft" ? (
        <Button size="sm" disabled={!voice} onClick={make}>
          <Wand2 aria-hidden /> Make voice-over
        </Button>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3 rounded-md border bg-muted/40 px-3 py-2">
            <Button size="sm" variant="outline" onClick={() => speak(r.script, { gender: voice?.labels.gender })}>
              <Play aria-hidden /> Play take {st.version}
            </Button>
            <span className="text-sm">
              {person?.name}, {reads} s
            </span>
            <Hint>In the prototype it's your browser's own voice.</Hint>
          </div>
          <KeepOrSteer
            notes={st.notes}
            disabled={!voice}
            keepLabel="Keep voice-over"
            noNote="ElevenLabs takes no notes. Redo makes a new take; to change the words, change the script in step 2."
            onKeep={() => {
              keepStep(r.id, "voice");
              log(`Would keep voice-over take ${st.version}.`);
            }}
            onRedo={make}
          />
        </>
      )}
    </StepCard>
  );
}

// ---- 6. Logo, phone and end card ----

const overlayKey = (r: Reel) => JSON.stringify([r.overlay.hookText, r.overlay.logoId, r.overlay.phoneId, r.overlay.endCard, r.overlay.endCardText]);
const NONE = "none";

function OverlayStep({ c, r }: { c: Client; r: Reel }) {
  const { updateReel, runStep, keepStep, reopenStep, log } = useStore();
  const st = r.steps.overlay;
  const o = r.overlay;
  const busy = st.status === "working";
  const changed = st.version > 0 && o.applied !== undefined && o.applied !== overlayKey(r);
  const set = (patch: Partial<Reel["overlay"]>) => updateReel(r.id, (x) => ({ ...x, overlay: { ...x.overlay, ...patch } }));
  const apply = () => {
    const ov = overlayOf(c, r);
    log(
      `Would put the hook "${ov.hook ?? ""}" on screen for the first 3 s, then ${ov.logo ? `the ${ov.logo.toLowerCase()} logo` : "no logo"}, ${ov.phone ?? "no phone number"} and ${o.endCard ? `a 2 s end card ("${o.endCardText}")` : "no end card"} on the video with our own code. No model, no credits.`,
    );
    runStep(r.id, "overlay", undefined, (x) => ({ ...x, overlay: { ...x.overlay, applied: overlayKey(x) } }));
  };
  return (
    <StepCard
      r={r}
      step="overlay"
      onReopen={() => reopenStep(r.id, "overlay")}
      summary={
        <p className="text-sm">
          Hook "{overlayOf(c, r).hook ?? ""}", {overlayOf(c, r).logo ? `${overlayOf(c, r).logo} logo` : "No logo"}, {overlayOf(c, r).phone ?? "no phone"}, {o.endCard ? `end card "${o.endCardText}"` : "no end card"}.
        </p>
      }
    >
      <div className={cn("grid gap-4", st.version > 0 && "md:grid-cols-[11rem_minmax(0,1fr)]")}>
        {st.version > 0 && <MockMedia kind="video" version={r.steps.video.version} label={`Video v${r.steps.video.version}`} seconds={r.video.seconds} overlay={overlayOf(c, r)} />}
        <div className="min-w-0 space-y-4">
          <Hint>
            Put on top by our own code, not a model, so it's instant and free. The layout is the one Flying Cow's posted reels share: the hook for the first 3 s, then the logo top right and a "Give Us a Call" phone badge bottom right until the end, then the end card. No music under the voice.
          </Hint>
          <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="ov-hook">Hook, first 3 s</Label>
              <Input id="ov-hook" className="h-9 max-w-md" value={o.hookText} disabled={busy} onChange={(e) => set({ hookText: e.target.value })} placeholder={r.topic || "What a roof cricket does"} />
              <Hint>Leave it empty to use the topic.</Hint>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ov-logo">Logo</Label>
              {c.brand.logos.length === 0 ? (
                <Hint>
                  No logo in Brand.{" "}
                  <Link to={`/v2/clients/${c.id}/profile#brand`} className="font-medium text-foreground underline underline-offset-2">
                    Add one
                  </Link>
                </Hint>
              ) : (
                <Select value={o.logoId ?? NONE} disabled={busy} onValueChange={(v) => set({ logoId: v === NONE ? null : v })}>
                  <SelectTrigger id="ov-logo" className="h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {c.brand.logos.map((l) => (
                      <SelectItem key={l.id} value={l.id}>
                        {l.label ?? l.value}
                        <span className="ml-2 text-xs text-muted-foreground">{l.value}</span>
                      </SelectItem>
                    ))}
                    <SelectItem value={NONE}>No logo</SelectItem>
                  </SelectContent>
                </Select>
              )}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ov-phone">Phone number</Label>
              {c.business.phones.length === 0 ? (
                <Hint>
                  No phone in Business.{" "}
                  <Link to={`/v2/clients/${c.id}/profile?edit=1#business`} className="font-medium text-foreground underline underline-offset-2">
                    Add one
                  </Link>
                </Hint>
              ) : (
                <Select value={o.phoneId ?? NONE} disabled={busy} onValueChange={(v) => set({ phoneId: v === NONE ? null : v })}>
                  <SelectTrigger id="ov-phone" className="h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {c.business.phones.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.value}
                        {p.label && <span className="ml-2 text-xs text-muted-foreground">{p.label}</span>}
                      </SelectItem>
                    ))}
                    <SelectItem value={NONE}>No phone</SelectItem>
                  </SelectContent>
                </Select>
              )}
            </div>
            <div className="grid gap-1.5 sm:col-span-2">
              <div className="flex items-center gap-3">
                <Switch id="ov-end" checked={o.endCard} disabled={busy} onCheckedChange={(v) => set({ endCard: v })} />
                <Label htmlFor="ov-end">End card, 2 s after the video</Label>
              </div>
              {o.endCard && <Input aria-label="End card text" className="h-9 max-w-md" value={o.endCardText} disabled={busy} onChange={(e) => set({ endCardText: e.target.value })} placeholder="Free roof inspection" />}
              {o.endCard && <Hint>Shows the logo, this line and the phone number.</Hint>}
            </div>
          </div>
          {busy ? (
            <Working>Putting it together…</Working>
          ) : st.status === "draft" ? (
            <Button size="sm" onClick={apply}>
              Apply
            </Button>
          ) : (
            <>
              <KeepOrSteer
                keepDisabled={changed}
                notes={[]}
                keepLabel="Keep"
                noNote="Our own code, so there's nothing to steer. Change a setting and apply again."
                why={changed ? "Settings changed since it was applied. Redo to apply them, then keep." : undefined}
                onKeep={() => {
                  keepStep(r.id, "overlay");
                  log("Would keep the reel with its logo, phone and end card.");
                }}
                onRedo={apply}
              />
            </>
          )}
        </div>
      </div>
    </StepCard>
  );
}

// ---- 7. Finished ----

const PIXELS: Record<string, string> = { "480p": "480×854", "720p": "720×1280", "1080p": "1080×1920" };

function FinishedStep({ c, r }: { c: Client; r: Reel }) {
  const { log } = useStore();
  const file = `${c.id}-${reelTitle(r).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}.mp4`;
  const total = r.video.seconds + (r.overlay.endCard ? 2 : 0);
  return (
    <StepCard r={r} step="finished">
      <div className="grid gap-5 md:grid-cols-[14rem_minmax(0,1fr)]">
        <MockMedia kind="video" version={r.steps.video.version} label={`${total} s · ${PIXELS[r.video.resolution] ?? r.video.resolution}`} seconds={total} overlay={overlayOf(c, r)} className="max-w-[14rem]" />
        <div className="min-w-0 space-y-4">
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              onClick={() => {
                log(`Would download ${file}: ${PIXELS[r.video.resolution] ?? r.video.resolution}, ${total} s, with the voice-over, logo, phone${r.overlay.endCard ? " and end card" : ""}.`);
                toast("In the real app this downloads the reel");
              }}
            >
              <Download aria-hidden /> Download
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                void navigator.clipboard?.writeText(r.caption).catch(() => undefined);
                toast.success("Caption copied");
              }}
            >
              <Copy aria-hidden /> Copy caption
            </Button>
          </div>
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground">Caption</p>
            <p className="rounded-md bg-muted/40 px-3 py-2 text-sm">{r.caption}</p>
          </div>
          <Hint>Posting is by hand: download the reel, then post it and paste the caption in the app you post from. Nothing posts from here.</Hint>
          {r.video.resolution === "480p" && <Hint>This is the 480p test. For the real post, change the video in step 4 to 720p or 1080p and redo it.</Hint>}
        </div>
      </div>
    </StepCard>
  );
}
