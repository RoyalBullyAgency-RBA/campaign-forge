// PROTOTYPE, throwaway. A client's reels: a list, and one reel as five steps shown one at a time.
// Each step is accepted ("Looks good"), regenerated with a note, or typed by hand. Changing something marks only
// the steps made from it out of date. Every model here is a timer and a placeholder: no API, no credits.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, Copy, Download, GripVertical, Image as ImageIcon, Loader2, Pause, Play, Plus, Trash2 } from "lucide-react";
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
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { newId, type Client } from "./data";
import type { ReelKind } from "./reelData";
import { ClientHeader, useCurrentClient } from "./ClientPages";
import { MentionInput, PromptView } from "./MentionInput";
import {
  DEP_FROM,
  DEP_LABEL,
  IMAGE_MODELS,
  POSTED_RANGE,
  REEL_KINDS,
  audioModels,
  clipState,
  lineSeconds,
  newClip,
  reelSeconds,
  STEPS,
  VIDEO_MODELS,
  availablePhotos,
  currentStep,
  imageModel,
  isDirty,
  isFinished,
  madeFromCurrent,
  mascotOf,
  missingIn,
  proseOf,
  readSeconds,
  reelTitle,
  stepIndex,
  staleCauses,
  syncChecked,
  videoModel,
  viewOf,
  type Clip,
  type Prompt,
  type ClipState,
  type Reel,
  type StepKey,
  type VideoModelId,
  type View,
} from "./reelData";
import { useStore } from "./store";
import { Badge, Card, Hint, PageHeader, Section, Tag, speak, timeAgo } from "./ui";

const reelsPath = (c: Client) => `/v2/clients/${c.id}/reels`;
const profilePath = (c: Client, hash: string, edit = false) => `/v2/clients/${c.id}/profile${edit ? "?edit=1" : ""}#${hash}`;

const VIEW_LABEL: Record<View, string> = { locked: "Not reached", todo: "To do", working: "Working", review: "To review", done: "Done", stale: "Out of date" };

function whereText(r: Reel) {
  if (isFinished(r)) return "Finished";
  const k = currentStep(r);
  const i = stepIndex(k);
  return `Step ${i + 1} of ${STEPS.length}: ${STEPS[i].title}, ${VIEW_LABEL[viewOf(r, k)].toLowerCase()}`;
}


function MockTag() {
  return <span className="inline-flex h-5 items-center rounded bg-muted px-1.5 text-[0.6875rem] font-medium text-muted-foreground">Mock: no credits used</span>;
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
                <Hint className="mt-1">A reel starts from its words. The starting frame, video and voice follow, each one checked before the next.</Hint>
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
                      <TableCell>
                        {isFinished(r) ? (
                          <Badge>
                            <Check className="h-3 w-3" aria-hidden /> Finished
                          </Badge>
                        ) : (
                          <span className="text-muted-foreground">{whereText(r)}</span>
                        )}
                      </TableCell>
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
  const { reels } = useStore();
  const r = reels.find((x) => x.id === reelId && x.clientId === c?.id);
  if (!c) return <Navigate to="/v2/clients" replace />;
  if (!r) return <Navigate to={reelsPath(c)} replace />;
  return <ReelEditor key={r.id} c={c} r={r} />;
}

// What every step gets: the reel, and a way to move to another step (which asks first if there are unsaved changes).
// `goNow` moves without the unsaved-changes check, for right after the step was saved.
type StepProps = { c: Client; r: Reel; go: (k: StepKey) => void; goNow: (k: StepKey) => void; epoch: number; bump: () => void };

function ReelEditor({ c, r }: { c: Client; r: Reel }) {
  const { deleteReel, acceptStep, discardStep, log } = useStore();
  const navigate = useNavigate();
  const [at, setAt] = useState<StepKey>(() => currentStep(r));
  const [pending, setPending] = useState<StepKey | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Bumped when something outside a prompt box rewrites its value (Discard, "Write it for me"), so the box rebuilds.
  const [epoch, setEpoch] = useState(0);
  const bump = () => setEpoch((n) => n + 1);

  const go = (k: StepKey) => {
    if (k === at) return;
    if (isDirty(r, at)) setPending(k);
    else setAt(k);
  };
  const canSave = acceptCheck(c, r, at).ok;
  // A new step starts at its top.
  const top = useRef<HTMLElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const el = top.current;
    if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: "start" });
  }, [at]);

  const props: StepProps = { c, r, go, goNow: setAt, epoch, bump };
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
          <Button variant="ghost" size="sm" className="text-muted-foreground hover:text-destructive" onClick={() => setConfirmDelete(true)}>
            <Trash2 aria-hidden /> Delete reel
          </Button>
        }
      />
      <div className="grid items-start gap-6 lg:grid-cols-[14rem_minmax(0,1fr)] xl:gap-8 2xl:grid-cols-[14rem_minmax(0,76rem)]">
        <aside className="min-w-0 space-y-6 lg:sticky lg:top-6">
          <StepNav r={r} at={at} go={go} />
          <ReelSoFar c={c} r={r} at={at} />
        </aside>
        <section ref={top} className="min-w-0 scroll-mt-4 overflow-clip rounded-lg border bg-card text-card-foreground" aria-label="Reel steps">
          {at === "words" && <WordsStep {...props} />}
          {at === "frame" && <FrameStep {...props} />}
          {at === "video" && <VideoStep {...props} />}
          {at === "voice" && <VoiceStep {...props} />}
          {at === "finish" && <FinishStep {...props} />}
        </section>
      </div>

      <AlertDialog open={pending !== null} onOpenChange={(o) => !o && setPending(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Unsaved changes in {STEPS[stepIndex(at)].title}</AlertDialogTitle>
            <AlertDialogDescription>
              {canSave ? "Save them before you go, or put this step back to how it was." : "These changes can't be saved until the step is regenerated with them. Discard them, or stay and regenerate."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Stay here</AlertDialogCancel>
            <Button
              variant="outline"
              onClick={() => {
                discardStep(r.id, at);
                bump();
                if (pending) setAt(pending);
                setPending(null);
              }}
            >
              Discard and go
            </Button>
            {canSave && (
              <AlertDialogAction
                onClick={() => {
                  acceptStep(r.id, at);
                  log(`Would save the ${STEPS[stepIndex(at)].title.toLowerCase()} step.`);
                  if (pending) setAt(pending);
                  setPending(null);
                }}
              >
                Save and go
              </AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete "{reelTitle(r)}"?</AlertDialogTitle>
            <AlertDialogDescription>This deletes the reel and everything made for it: words, frames, videos and voice-overs. You can't undo this.</AlertDialogDescription>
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

// ---- The steps: a list on the left like the Settings and Profile sections, ticked off as they're done ----
// Locked forward, free back: a step opens once the ones before it are accepted.

function StepNav({ r, at, go }: { r: Reel; at: StepKey; go: (k: StepKey) => void }) {
  return (
    <nav aria-label="Steps" className="flex gap-1 overflow-x-auto lg:flex-col lg:gap-0.5 lg:overflow-visible">
      {STEPS.map((s, i) => {
        const v = viewOf(r, s.key);
        const here = s.key === at;
        const locked = v === "locked";
        return (
          <button
            key={s.key}
            type="button"
            disabled={locked}
            onClick={() => go(s.key)}
            aria-current={here ? "step" : undefined}
            title={locked ? `Opens after ${STEPS[i - 1].title}` : undefined}
            className={cn(
              "flex h-8 shrink-0 items-center gap-2.5 rounded-md px-2.5 text-left text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed",
              here ? "bg-accent font-medium text-accent-foreground" : locked ? "text-muted-foreground/50" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
            )}
          >
            <StepMark n={i + 1} view={v} />
            <span className="min-w-0 flex-1 truncate">{s.title}</span>
            {v === "stale" && <span className="text-xs font-medium text-warning">Out of date</span>}
          </button>
        );
      })}
    </nav>
  );
}

// Done: a filled tick. Out of date: amber warning. Working: spinner. Otherwise the step number.
function StepMark({ n, view }: { n: number; view: View }) {
  if (view === "done")
    return (
      <span aria-label="Done" className="flex h-[1.125rem] w-[1.125rem] shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
        <Check className="h-3 w-3" strokeWidth={3.5} aria-hidden />
      </span>
    );
  if (view === "stale") return <AlertTriangle aria-label="Out of date" className="h-[1.125rem] w-[1.125rem] shrink-0 text-warning" />;
  if (view === "working") return <Loader2 aria-label="Working" className="h-[1.125rem] w-[1.125rem] shrink-0 animate-spin" />;
  return (
    <span aria-hidden className={cn("flex h-[1.125rem] w-[1.125rem] shrink-0 items-center justify-center rounded-full border text-[0.625rem] font-semibold tabular-nums", view === "locked" ? "border-dashed border-muted-foreground/40" : "border-current")}>
      {n}
    </span>
  );
}

// ---- What a step needs before it can be accepted ----

function acceptCheck(c: Client, r: Reel, k: StepKey): { ok: boolean; why?: string } {
  const s = r.steps[k];
  if (s.working) return { ok: false, why: "Still working." };
  if (k === "words") {
    const missing = (["topic", "hook", "caption"] as const).filter((f) => !r.words[f].trim());
    if (missing.length) return { ok: false, why: `Needs the ${missing.join(", ").replace(/, ([^,]*)$/, " and $1")}.` };
    return { ok: true };
  }
  if (k === "finish") {
    const notDone = STEPS.slice(0, 4).filter((x) => viewOf(r, x.key) !== "done");
    if (notDone.length) return { ok: false, why: `${notDone.map((x) => x.title).join(", ")} ${notDone.length === 1 ? "isn't" : "aren't"} done yet.` };
    return { ok: true };
  }
  if (k === "video") {
    const states = r.video.clips.map((x) => clipState(r, x));
    if (states.includes("working")) return { ok: false, why: "Still making a clip." };
    if (states.includes("empty")) return { ok: false, why: "Every clip needs a take." };
    if (states.includes("stale")) return { ok: false, why: "The starting frame changed. Make the marked clips again." };
    if (states.includes("changed")) return { ok: false, why: "A clip changed since its take. Make it again, or discard." };
    return { ok: true };
  }
  if (s.made === 0) return { ok: false, why: "Nothing made yet." };
  if (staleCauses(r, k).length) return { ok: false, why: "Out of date. Regenerate it first." };
  if (!madeFromCurrent(r, k)) return { ok: false, why: "Changed since it was made. Regenerate to use the change, or discard it." };
  return { ok: true };
}

// ---- The step body: title, out-of-date notice, content, then the bar of actions ----

const MADE_NOUN: Record<StepKey, string> = { words: "", frame: "frame", video: "video", voice: "voice-over", finish: "layout was checked" };

function StepBody({ c, r, step, go, goNow, bump, children }: StepProps & { step: StepKey; children: ReactNode }) {
  const { acceptStep, discardStep, log } = useStore();
  const i = stepIndex(step);
  const v = viewOf(r, step);
  const causes = staleCauses(r, step);
  const dirty = isDirty(r, step);
  const check = acceptCheck(c, r, step);
  const last = i === STEPS.length - 1;
  const next = STEPS[i + 1]?.key;
  const accept = (advance: boolean) => {
    acceptStep(r.id, step);
    log(`Would save the ${STEPS[i].title.toLowerCase()} step${r.steps[step].made ? ` (v${r.steps[step].made})` : ""}.`);
    if (advance && next) goNow(next);
  };
  return (
    <div>
      <div className="space-y-1 px-4 pt-5 sm:px-6">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-semibold leading-7">
            {i + 1}. {STEPS[i].title}
          </h2>
          <Tag tone={v === "stale" ? "warning" : "neutral"} className={cn(v === "done" && "border-primary/40 text-foreground")}>
            {VIEW_LABEL[v]}
          </Tag>
        </div>
      </div>
      {causes.length > 0 && (
        <div className="mx-4 mt-4 flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-warning sm:mx-6">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <div>
            {causes.map((d) => (
              <p key={d}>
                {DEP_LABEL[d]} changed after this {MADE_NOUN[step]}
                {step === "finish" ? "" : " was made"}.{" "}
                <button type="button" onClick={() => go(DEP_FROM[d])} className="font-medium underline underline-offset-2">
                  See step {stepIndex(DEP_FROM[d]) + 1}
                </button>
              </p>
            ))}
            <p className="text-[0.8125rem] text-warning/90">{step === "finish" ? "Check the preview again, then accept it." : "Regenerate it to use the change."}</p>
          </div>
        </div>
      )}
      <div className="px-4 py-5 sm:px-6">{children}</div>
      <footer className="sticky bottom-12 z-10 flex flex-wrap items-center gap-2 border-t bg-card/95 px-4 py-3 backdrop-blur sm:px-6">
        <Button variant="ghost" size="sm" disabled={i === 0} onClick={() => go(STEPS[i - 1].key)}>
          <ArrowLeft aria-hidden /> Back
        </Button>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          {dirty && (
            <>
              <span className="flex items-center gap-1.5 text-[0.8125rem] font-medium text-warning">
                <span className="h-2 w-2 rounded-full bg-warning" aria-hidden /> Unsaved changes
              </span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  discardStep(r.id, step);
                  bump();
                }}
              >
                Discard
              </Button>
              <Button size="sm" variant="outline" disabled={!check.ok} onClick={() => accept(false)}>
                Save
              </Button>
            </>
          )}
          {!check.ok && <Hint className="max-w-[32ch] text-right">{check.why}</Hint>}
          {v === "done" && !last ? (
            <Button size="sm" onClick={() => next && go(next)}>
              Next <ArrowRight aria-hidden />
            </Button>
          ) : last && v === "done" ? null : (
            <Button size="sm" disabled={!check.ok} onClick={() => accept(true)}>
              <Check aria-hidden /> {last ? "Looks good, finish the reel" : <>Looks good <ArrowRight aria-hidden /> Next</>}
            </Button>
          )}
        </div>
      </footer>
    </div>
  );
}

// A labelled field, with an optional short line on where it ends up.
function Field({ id, label, where, extra, stale, children }: { id: string; label: string; where?: string; extra?: ReactNode; stale?: boolean; children: ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <Label htmlFor={id}>{label}</Label>
        {where && <span className="text-xs text-muted-foreground">{where}</span>}
        {stale && (
          <Tag tone="warning" icon={AlertTriangle}>
            Out of date
          </Tag>
        )}
        {extra && <span className="ml-auto text-xs tabular-nums text-muted-foreground">{extra}</span>}
      </div>
      {children}
    </div>
  );
}

// ---- Mock media: a 9:16 frame standing in for an image or a video, with the fixed overlay template ----

type Overlay = { kind: ReelKind; mascot: string | null; hook: string; logo: string | null; phone: string | null; main: string; accent: string; tagline: string; email: string; website: string; name: string };
type Moment = "hook" | "main" | "end";

const overlayOf = (c: Client, r: Reel): Overlay => ({
  kind: r.words.kind,
  mascot: mascotOf(c)?.name ?? null,
  hook: r.words.hook.trim() || r.words.topic.trim(),
  logo: c.brand.logos[0] ? c.brand.logos[0].label ?? c.brand.logos[0].value : null,
  phone: c.business.phones.find((p) => p.id === r.finish.phoneId)?.value ?? null,
  main: c.brand.colors[0]?.value ?? "#1E3A8A",
  accent: c.brand.colors[1]?.value ?? "#F59E0B",
  tagline: c.brand.tagline[0]?.value ?? "",
  email: c.business.emails[0]?.value ?? "",
  website: c.business.websites[0]?.value ?? "",
  name: c.business.nameInContent[0]?.value ?? c.name,
});

function Frame916({ children, className, label }: { children?: ReactNode; className?: string; label: string }) {
  return (
    <figure aria-label={label} className={cn("relative mx-auto aspect-[9/16] w-full overflow-hidden rounded-xl border bg-muted/40 shadow-sm", className)}>
      {children}
    </figure>
  );
}

function MockMedia({ kind, version, label, seconds, overlay, moment = "main", className }: { kind: "frame" | "video"; version: number; label: string; seconds?: number; overlay?: Overlay; moment?: Moment; className?: string }) {
  const h = (version * 47 + 200) % 360;
  if (overlay && moment === "end" && overlay.kind === "mascot")
    return (
      <Frame916 label={`${label}, mascot end card`} className={className}>
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-5 text-center text-white" style={{ background: `linear-gradient(180deg, #7dd3fc, ${overlay.main})` }}>
          <span className="text-lg font-extrabold uppercase leading-tight">{overlay.name}</span>
          <span className="flex h-20 w-20 items-center justify-center rounded-full border-2 border-dashed border-white/70 text-[0.6875rem] leading-tight">
            {overlay.mascot ?? "Mascot"}
            <br />
            animated
          </span>
          <span className="rounded px-2 py-1 text-xs font-bold" style={{ background: overlay.accent }}>
            Contact us today
          </span>
          {overlay.phone && <span className="text-base font-bold tabular-nums">{overlay.phone}</span>}
          <span className="text-[0.6875rem] opacity-90">{overlay.website}</span>
        </div>
      </Frame916>
    );
  if (overlay && moment === "end")
    return (
      <Frame916 label={`${label}, end card`} className={className}>
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-5 text-center" style={{ background: overlay.main, color: "white" }}>
          <span className="rounded-md bg-white/95 px-3 py-2 text-sm font-bold" style={{ color: overlay.main }}>
            {overlay.logo ? `${overlay.name} logo` : overlay.name}
          </span>
          {overlay.tagline && <span className="text-[0.8125rem] font-medium italic leading-snug">{overlay.tagline}</span>}
          {overlay.phone && <span className="text-lg font-bold tabular-nums" style={{ color: overlay.accent }}>{overlay.phone}</span>}
          <span className="text-[0.6875rem] leading-snug opacity-90">
            {overlay.email}
            <br />
            {overlay.website}
          </span>
        </div>
      </Frame916>
    );
  return (
    <Frame916 label={label} className={className}>
      <div className="absolute inset-0" style={{ background: `linear-gradient(165deg, hsl(${h} 22% 34%), hsl(${(h + 50) % 360} 18% 14%) 72%)` }} />
      <div className="absolute inset-0 flex items-center justify-center text-white/60" aria-hidden>
        {kind === "video" ? (
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-black/40">
            <Play className="h-6 w-6" />
          </span>
        ) : (
          <ImageIcon className="h-8 w-8" />
        )}
      </div>
      {seconds !== undefined && <span className="absolute left-2 top-2 rounded bg-black/55 px-1.5 py-0.5 text-[0.625rem] tabular-nums text-white">0:{String(seconds).padStart(2, "0")}</span>}
      {overlay && moment === "hook" && overlay.hook && overlay.kind === "mascot" && (
        <span className="absolute right-3 top-[12%] max-w-[70%] rounded-2xl rounded-br-sm bg-white px-2.5 py-1.5 text-xs font-bold leading-tight text-neutral-900 shadow">{overlay.hook}</span>
      )}
      {overlay && moment === "hook" && overlay.hook && overlay.kind === "presenter" && (
        <span className="absolute inset-x-3 top-[18%] rounded-md px-2 py-1.5 text-center text-sm font-extrabold uppercase leading-tight" style={{ background: overlay.main, color: overlay.accent }}>
          {overlay.hook}
        </span>
      )}
      {overlay && moment === "main" && overlay.kind === "presenter" && overlay.logo && <span className="absolute right-2 top-2 rounded bg-white/90 px-1.5 py-0.5 text-[0.625rem] font-bold" style={{ color: overlay.main }}>LOGO</span>}
      {overlay && moment === "main" && overlay.kind === "presenter" && overlay.phone && (
        <span className="absolute bottom-10 right-2 rounded-md px-2 py-1 text-right text-[0.625rem] font-bold leading-tight tabular-nums text-white" style={{ background: overlay.accent }}>
          Give Us a Call
          <br />
          {overlay.phone}
        </span>
      )}
      <figcaption className="absolute inset-x-0 bottom-0 truncate bg-black/55 px-2 py-1 text-[0.6875rem] text-white/90">{label}</figcaption>
    </Frame916>
  );
}

function Placeholder({ children, className, working }: { children: ReactNode; className?: string; working?: boolean }) {
  return (
    <Frame916 label="Not made yet" className={cn("border-dashed bg-transparent shadow-none", className)}>
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center text-[0.8125rem] text-muted-foreground">
        {working ? <Loader2 className="h-6 w-6 animate-spin" aria-hidden /> : <ImageIcon className="h-6 w-6 opacity-60" aria-hidden />}
        {children}
      </div>
    </Frame916>
  );
}

// The preview column of a step: tall 9:16 on the left, controls beside it (under it on narrow screens).
function PreviewLayout({ preview, children }: { preview: ReactNode; children: ReactNode }) {
  return (
    <div className="grid gap-6 md:grid-cols-[minmax(12rem,16rem)_minmax(0,1fr)] 2xl:grid-cols-[22rem_minmax(0,1fr)]">
      <div className="mx-auto w-full max-w-[16rem] md:sticky md:top-6 md:self-start 2xl:max-w-[22rem]">{preview}</div>
      <div className="min-w-0 space-y-5">{children}</div>
    </div>
  );
}

// ---- The reel's status: one 9:16 preview that fills in as steps complete ----

function ReelSoFar({ c, r, at }: { c: Client; r: Reel; at: StepKey }) {
  const s = r.steps;
  const frameV = s.frame.accepted?.made ?? 0;
  const videoV = s.video.accepted?.made ?? 0;
  const withOverlay = videoV > 0 && (at === "finish" || !!s.finish.accepted);
  const status = withOverlay ? "Clips with the layout on top" : videoV ? `${r.video.clips.length} clips, no layout yet` : frameV ? `Starting frame v${frameV}, no video yet` : "Nothing to see yet";
  return (
    <div className="hidden lg:block" aria-label="The reel so far">
      <p className="mb-2 px-2.5 text-xs font-medium text-muted-foreground">The reel so far</p>
      <div className="max-w-[11rem] px-2.5">
        {videoV ? (
          <MockMedia kind="video" version={videoV} label={status} seconds={reelSeconds(r)} overlay={withOverlay ? overlayOf(c, r) : undefined} />
        ) : frameV ? (
          <MockMedia kind="frame" version={frameV} label={status} />
        ) : (
          <Placeholder>Nothing yet.</Placeholder>
        )}
      </div>
    </div>
  );
}

// ---- 1. Words ----

function WordsStep(p: StepProps) {
  const { r } = p;
  const { updateReel } = useStore();
  const w = r.words;
  const set = (patch: Partial<typeof w>) => updateReel(r.id, (x) => ({ ...x, words: { ...x.words, ...patch } }));
  return (
    <StepBody {...p} step="words">
      <div className="grid max-w-[52rem] gap-5">
        <Field id="w-topic" label="Title">
          <Input id="w-topic" className="h-9" value={w.topic} placeholder="What a roof cricket does" onChange={(e) => set({ topic: e.target.value })} />
        </Field>
        <Field id="w-hook" label="Hook" where="On screen at the start." extra={`${w.hook.length} characters`}>
          <Input id="w-hook" className="h-9" value={w.hook} placeholder="Does this roof look brand new to you?" onChange={(e) => set({ hook: e.target.value })} />
        </Field>
        <Field id="w-caption" label="Caption" where="Posted under the video." extra={`${w.caption.length} characters`}>
          <Textarea id="w-caption" rows={3} value={w.caption} placeholder="Free inspection in Springfield. Comment ROOF and we'll DM you. #RoofRepair" onChange={(e) => set({ caption: e.target.value })} />
        </Field>
      </div>
    </StepBody>
  );
}

// ---- 2. Starting frame ----

function FrameStep(p: StepProps) {
  const { c, r, epoch, bump } = p;
  const { updateReel, runStep, log } = useStore();
  const st = r.steps.frame;
  const busy = st.working;
  const model = imageModel(r.frame.imageModel);
  const prose = proseOf(r.frame.prompt, c);
  const missing = missingIn(r.frame.prompt, c);
  const tooLong = model.promptLimit !== null && prose.length > model.promptLimit;
  const blocked = !prose || missing.length > 0 || tooLong;
  const photos = availablePhotos(r, c);
  const checked = photos.filter((x) => r.frame.checked.includes(x.photo.id));
  const left = photos.filter((x) => !r.frame.checked.includes(x.photo.id));
  const full = checked.length >= model.refLimit;
  const changed = st.made > 0 && !madeFromCurrent(r, "frame");

  const setFrame = (fn: (f: Reel["frame"]) => Reel["frame"]) => updateReel(r.id, (x) => ({ ...x, frame: fn(x.frame) }));
  const setPrompt = (prompt: Prompt) => updateReel(r.id, (x) => syncChecked({ ...x, frame: { ...x.frame, prompt } }, c));
  const toggle = (id: string) => setFrame((f) => ({ ...f, checked: f.checked.includes(id) ? f.checked.filter((x) => x !== id) : [...f.checked, id] }));
  const setModel = (id: typeof model.id) => {
    const limit = imageModel(id).refLimit;
    const order = availablePhotos(r, c).map((x) => x.photo.id);
    setFrame((f) => ({ ...f, imageModel: id, checked: order.filter((x) => f.checked.includes(x)).slice(0, limit) }));
  };
  const make = (note?: string) => {
    const text = note ? `${prose} Change from the last try: ${note}.` : prose;
    const names = checked.map((x) => x.photo.name);
    log(`Mock: would call ${model.name} on ${model.host} at 9:16 with "${text}" and ${names.length} reference photo${names.length === 1 ? "" : "s"}${names.length ? `: ${names.join(", ")}` : ""}. No credits used.`);
    runStep(r.id, "frame", note, (x) => x);
  };
  const addPhoto = () => {
    const ph = { id: newId("ph"), name: `upload-${r.frame.uploads.length + 1}.jpg` };
    setFrame((f) => ({ ...f, uploads: [...f.uploads, ph], checked: [...f.checked, ph.id], seen: [...f.seen, ph.id] }));
  };

  return (
    <StepBody {...p} step="frame">
      <PreviewLayout
        preview={
          busy ? (
            <Placeholder working>Making the starting frame…</Placeholder>
          ) : st.made ? (
            <MockMedia kind="frame" version={st.made} label={`Starting frame v${st.made}${changed ? " (from the earlier prompt)" : ""}`} />
          ) : (
            <Placeholder>No starting frame yet. It shows here, 9:16, once it's made.</Placeholder>
          )
        }
      >
        <div className="space-y-2">
          <p className="text-sm font-medium">
            Image model
          </p>
          <div className="grid gap-2 2xl:grid-cols-3" role="radiogroup" aria-label="Image model">
            {IMAGE_MODELS.map((m) => (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={m.id === model.id}
                disabled={busy}
                onClick={() => setModel(m.id)}
                className={cn("rounded-md border px-3 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring", m.id === model.id ? "border-foreground/60 bg-accent" : "hover:bg-accent/50")}
              >
                <span className="flex items-center gap-1.5 text-sm font-medium">
                  {m.name}
                  {m.id === "nano-banana-pro" && <span className="text-[0.6875rem] font-normal text-muted-foreground">default</span>}
                </span>
                <span className="block text-xs tabular-nums text-muted-foreground">
                  {m.refLimit} photos · {m.promptLimit ? `${m.promptLimit.toLocaleString()} characters` : "prompt limit not published"}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Label>Describe the starting frame</Label>
            <span className={cn("ml-auto text-xs tabular-nums", tooLong ? "font-medium text-destructive" : "text-muted-foreground")}>
              {prose.length.toLocaleString()}{model.promptLimit ? ` / ${model.promptLimit.toLocaleString()}` : ""}
            </span>
          </div>
          <MentionInput key={`${r.id}-frame-${epoch}`} c={c} label="Starting frame prompt" value={r.frame.prompt} onChange={setPrompt} placeholder="Dale kneels next to the roof cricket behind the chimney…" disabled={busy} />
          {tooLong && <Hint className="text-destructive">Too long for {model.name}. Shorten it, or pick a model that takes more.</Hint>}
          {missing.length > 0 && (
            <Hint className="text-destructive">
              {missing.map((m) => m.name).join(" and ")} {missing.length === 1 ? "was" : "were"} deleted from the Profile. Remove {missing.length === 1 ? "that mention" : "those mentions"} first.
            </Hint>
          )}
        </div>

        <div className="space-y-2 rounded-md border p-3">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-medium">Reference photos sent</p>
            <span className={cn("rounded px-1.5 text-xs font-semibold tabular-nums", full ? "bg-foreground text-background" : "bg-muted text-muted-foreground")}>
              {checked.length} of {model.refLimit} slots
            </span>
            <div className="ml-auto flex items-center gap-2">
              <Button size="sm" variant="outline" disabled={busy || full} onClick={addPhoto} title={full ? `${checked.length} of ${model.refLimit} slots used` : "Add a photo just for this reel"}>
                <Plus aria-hidden /> Add photo
              </Button>
            </div>
          </div>
          {photos.length === 0 ? (
            <Hint>Type @ to add someone's photos.</Hint>
          ) : (
            <ul className="divide-y rounded-md border">
              {photos.map((x) => {
                const on = r.frame.checked.includes(x.photo.id);
                const disabled = busy || (!on && full);
                return (
                  <li key={x.photo.id}>
                    <label className={cn("flex items-center gap-3 px-3 py-1.5 text-sm", disabled ? "cursor-not-allowed text-muted-foreground" : "cursor-pointer hover:bg-accent/40")}>
                      <input type="checkbox" checked={on} disabled={disabled} onChange={() => toggle(x.photo.id)} className="h-4 w-4 accent-[hsl(var(--foreground))]" />
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded border bg-muted">
                        <ImageIcon className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1 truncate">{x.photo.name}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">{x.owner}</span>
                      {!on && full && <span className="shrink-0 text-xs text-muted-foreground">No slot free</span>}
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
          {left.length > 0 && (
            <div className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-[0.8125rem] text-warning">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span>
                {left.length} photo{left.length === 1 ? " won't" : "s won't"} be sent: {left.map((x) => `${x.photo.name} (${x.owner})`).join(", ")}. {full ? "Untick another photo to free a slot for one." : "Tick it to send it."}
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t pt-4">
          {!busy && (
            <Button size="sm" variant={st.made ? "outline" : "default"} disabled={blocked} onClick={() => make()}>
              {st.made ? "Generate again" : "Generate"}
            </Button>
          )}
          <MockTag />
          {changed && !busy && <Hint>Changed since v{st.made}.</Hint>}
        </div>
      </PreviewLayout>
    </StepBody>
  );
}

// ---- 3. Video: an ordered list of clips ----
// A one-shot reel is a list of one. Each clip is what we see and what's said, made and checked on its own,
// with its takes kept. Drag (or the arrows) to reorder; reordering never needs a clip made again.

const CLIP_LABEL: Record<ClipState, string> = { empty: "No take yet", working: "Making…", made: "Made", changed: "Changed since its take", stale: "Starting frame changed" };

const clampSeconds = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

function VideoStep(p: StepProps) {
  const { c, r, epoch } = p;
  const { updateReel, runClip, log } = useStore();
  const model = videoModel(r.video.model);
  const models = audioModels();
  const total = reelSeconds(r);
  const anyWorking = r.video.clips.some((k) => k.working);
  const frameV = r.steps.frame.accepted?.made ?? 0;
  const [grab, setGrab] = useState<string | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const setVideo = (fn: (v: Reel["video"]) => Reel["video"]) => updateReel(r.id, (x) => ({ ...x, video: fn(x.video) }));
  const setModel = (id: VideoModelId) =>
    setVideo((v) => {
      const m = videoModel(id);
      return { ...v, model: id, resolution: m.resolutions.includes(v.resolution) ? v.resolution : m.resolutions.includes("720p") ? "720p" : m.resolutions[0], clips: v.clips.map((k) => ({ ...k, seconds: clampSeconds(k.seconds, m.minSeconds, m.maxSeconds) })) };
    });
  const move = (from: number, to: number) =>
    setVideo((v) => {
      if (to < 0 || to >= v.clips.length || from === to) return v;
      const clips = [...v.clips];
      const [k] = clips.splice(from, 1);
      clips.splice(to, 0, k);
      return { ...v, clips };
    });
  const todo = r.video.clips.filter((k) => clipState(r, k) !== "made" && clipState(r, k) !== "working" && proseOf(k.see, c));
  const makeAll = () => {
    log(`Mock: would make ${todo.length} clip${todo.length === 1 ? "" : "s"} at once through Lovable's AI gateway. No credits used.`);
    todo.forEach((k) => runClip(r.id, k.id));
  };

  return (
    <StepBody {...p} step="video">
      <div className="mb-6 grid gap-x-8 gap-y-4 lg:grid-cols-[minmax(0,1fr)_auto]">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-medium">Video model</p>
            <span className="text-xs text-muted-foreground">Models that make sound.</span>
          </div>
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full text-sm" role="radiogroup" aria-label="Video model">
              <tbody>
                {models.map((m) => {
                  const on = m.id === model.id;
                  return (
                    <tr key={m.id} role="radio" aria-checked={on} tabIndex={0} onClick={() => !anyWorking && setModel(m.id)} onKeyDown={(e) => (e.key === " " || e.key === "Enter") && !anyWorking && (e.preventDefault(), setModel(m.id))} className={cn("cursor-pointer border-t outline-none first:border-t-0 focus-visible:bg-accent/60", on ? "bg-accent" : "hover:bg-accent/40")}>
                      <td className="whitespace-nowrap px-3 py-2">
                        <span className="flex items-center gap-2">
                          <span className={cn("flex h-4 w-4 items-center justify-center rounded-full border", on ? "border-foreground" : "border-muted-foreground/50")} aria-hidden>
                            {on && <span className="h-2 w-2 rounded-full bg-foreground" />}
                          </span>
                          <span className="font-medium">{m.name}</span>
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 tabular-nums">
                        {m.minSeconds}–{m.maxSeconds} s a clip
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 tabular-nums">~${m.usdPerSec.toFixed(2)} / s</td>
                      <td className="px-3 py-2 text-[0.8125rem] text-muted-foreground">{m.note}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        <div className="grid content-start gap-1.5">
          <p className="text-sm font-medium">Size</p>
          <div className="flex gap-1.5" role="radiogroup" aria-label="Size">
            {model.resolutions.map((res) => (
              <button key={res} type="button" role="radio" aria-checked={r.video.resolution === res} disabled={anyWorking} onClick={() => setVideo((v) => ({ ...v, resolution: res }))} className={cn("h-8 rounded-md border px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring", r.video.resolution === res ? "border-foreground/60 bg-accent font-medium" : "text-muted-foreground hover:bg-accent/50")}>
                {res}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-sm font-semibold">Clips</h3>
        <span className="text-[0.8125rem] tabular-nums text-muted-foreground">
          {r.video.clips.length} clip{r.video.clips.length === 1 ? "" : "s"} · {total} s
        </span>
        <span className="text-xs text-muted-foreground">Flying Cow's posted reels run {POSTED_RANGE}.</span>
        {!frameV && <Hint className="text-warning">Accept a starting frame first.</Hint>}
      </div>

      <ol className="space-y-3" aria-label="Clips, in order">
        {r.video.clips.map((k, i) => (
          <li
            key={k.id}
            draggable={grab === k.id}
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", String(i));
            }}
            onDragOver={(e) => {
              if (grab === null) return;
              e.preventDefault();
              setOver(i);
            }}
            onDragLeave={() => setOver((o) => (o === i ? null : o))}
            onDrop={(e) => {
              e.preventDefault();
              move(Number(e.dataTransfer.getData("text/plain")), i);
              setGrab(null);
              setOver(null);
            }}
            onDragEnd={() => {
              setGrab(null);
              setOver(null);
            }}
            className={cn("rounded-lg transition-shadow", over === i && grab !== k.id && "ring-2 ring-ring")}
          >
            <ClipCard
              c={c}
              r={r}
              k={k}
              i={i}
              n={r.video.clips.length}
              epoch={epoch}
              frameV={frameV}
              onGrab={(on) => setGrab(on ? k.id : null)}
              onMove={(to) => move(i, to)}
              onRemove={() => setVideo((v) => ({ ...v, clips: v.clips.filter((x) => x.id !== k.id) }))}
            />
          </li>
        ))}
      </ol>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button size="sm" variant="outline" disabled={anyWorking} onClick={() => setVideo((v) => ({ ...v, clips: [...v.clips, newClip(r)] }))}>
          <Plus aria-hidden /> Add a clip
        </Button>
        {todo.length > 1 && frameV > 0 && (
          <Button size="sm" onClick={makeAll}>
            Make the {todo.length} clips without a current take
          </Button>
        )}
        <MockTag />
      </div>
    </StepBody>
  );
}

function ClipCard({ c, r, k, i, n, epoch, frameV, onGrab, onMove, onRemove }: { c: Client; r: Reel; k: Clip; i: number; n: number; epoch: number; frameV: number; onGrab: (on: boolean) => void; onMove: (to: number) => void; onRemove: () => void }) {
  const { updateReel, runClip, log } = useStore();
  const model = videoModel(r.video.model);
  const state = clipState(r, k);
  const [shown, setShown] = useState<number | null>(null);
  const set = (patch: Partial<Clip>) => updateReel(r.id, (x) => ({ ...x, video: { ...x.video, clips: x.video.clips.map((y) => (y.id === k.id ? { ...y, ...patch } : y)) } }));
  const line = k.says.trim();
  const need = lineSeconds(k.says);
  const tooLong = need > model.maxSeconds;
  const prose = proseOf(k.see, c);
  const blocked = !prose || missingIn(k.see, c).length > 0 || k.working || !frameV || tooLong;
  const make = () => {
    log(`Mock: would call ${model.name} through Lovable's AI gateway: starting frame v${frameV}, prompt "${prose}${line ? ` "${line}"` : ""}", ${k.seconds} s, ${r.video.resolution}, 9:16, with sound. Then speech-to-text on the take: if the words aren't the line, it makes the clip again on its own. No credits used.`);
    setShown(null);
    runClip(r.id, k.id);
  };
  return (
    <div className="grid gap-4 rounded-lg border bg-background/40 p-3 sm:grid-cols-[7.5rem_minmax(0,1fr)] sm:p-4">
      <div className="space-y-1.5">
        {k.working ? (
          <Placeholder working className="w-full">
            Making…
          </Placeholder>
        ) : k.takes ? (
          <MockMedia kind="video" version={(shown ?? k.takes) * 3 + i} label={`Take ${shown ?? k.takes}`} seconds={k.seconds} />
        ) : (
          <Placeholder className="w-full">No take</Placeholder>
        )}
        <EarlierTakes made={k.takes} shown={shown} noun="Take " onShow={setShown} onUse={(t) => log(`Would make take ${t} of clip ${i + 1} the current one.`)} />
      </div>

      <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-label={`Drag to move clip ${i + 1}`}
            title="Drag to reorder"
            onMouseDown={() => onGrab(true)}
            onMouseUp={() => onGrab(false)}
            className="-ml-1 cursor-grab rounded p-0.5 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
          >
            <GripVertical className="h-4 w-4" aria-hidden />
          </button>
          <span className="text-sm font-semibold">Clip {i + 1}</span>
          {state !== "made" && state !== "working" && (
            <Tag tone={state === "empty" ? "neutral" : "warning"} icon={state === "empty" ? undefined : AlertTriangle}>
              {CLIP_LABEL[state]}
            </Tag>
          )}
          {state === "made" && line && (
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              <Check className="h-3.5 w-3.5 text-primary" aria-hidden /> Says the line
            </span>
          )}
          <span className="ml-auto flex items-center gap-0.5">
            <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="Move up" disabled={i === 0} onClick={() => onMove(i - 1)}>
              <ArrowUp aria-hidden />
            </Button>
            <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="Move down" disabled={i === n - 1} onClick={() => onMove(i + 1)}>
              <ArrowDown aria-hidden />
            </Button>
            <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-destructive" aria-label={`Delete clip ${i + 1}`} disabled={n === 1 || k.working} onClick={onRemove}>
              <Trash2 aria-hidden />
            </Button>
          </span>
        </div>

        <div className="grid gap-3 xl:grid-cols-2">
        <div className="grid content-start gap-1.5">
          <Label>What we see</Label>
          <MentionInput key={`${r.id}-${k.id}-${epoch}`} c={c} label={`What we see in clip ${i + 1}`} value={k.see} onChange={(see) => set({ see })} placeholder="Dale taps the roof cricket and looks up at the camera…" disabled={k.working} />
        </div>

        <div className="grid content-start gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Label htmlFor={`says-${k.id}`}>What's said</Label>
            <span className={cn("ml-auto text-xs tabular-nums", tooLong ? "font-medium text-destructive" : "text-muted-foreground")}>{line ? `About ${need} s` : "Nobody speaks"}</span>
          </div>
          <Textarea id={`says-${k.id}`} rows={2} value={k.says} disabled={k.working} placeholder="The exact words. Leave empty if nobody speaks." onChange={(e) => set({ says: e.target.value })} />
          {tooLong && <Hint className="text-destructive">Too long for one clip ({model.name} makes up to {model.maxSeconds} s). Split it into two clips.</Hint>}
        </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Label htmlFor={`len-${k.id}`} className="shrink-0">
            Length <span className="font-normal tabular-nums text-muted-foreground">{k.seconds} s</span>
          </Label>
          <input id={`len-${k.id}`} type="range" min={model.minSeconds} max={model.maxSeconds} step={1} disabled={k.working} value={k.seconds} onChange={(e) => set({ seconds: Number(e.target.value) })} className="h-8 w-40 accent-[hsl(var(--foreground))]" />
          {!tooLong && need > k.seconds && <Hint className="text-warning">The line needs about {need} s.</Hint>}
          <span className="ml-auto">
            {!k.working && (
              <Button size="sm" variant={k.takes ? "outline" : "default"} disabled={blocked} onClick={make}>
                {k.takes ? "Generate again" : "Generate"}
              </Button>
            )}
          </span>
        </div>
      </div>
    </div>
  );
}

// ---- 4. Voice: nothing to choose ----
// Each clip's own speech goes through ElevenLabs Voice Changer into the client's voice, keeping its timing, so the lips
// still match. Loudness is evened out and the tone is checked against the client's tone. It starts on its own.

// Whose voice: the first person in the starting frame who has one, else the first person in the Profile who does.
function speakerOf(c: Client, r: Reel) {
  const inFrame = r.frame.prompt.flatMap((x) => (x.t === "mention" && x.kind === "person" ? [x.id] : []));
  return c.people.find((x) => inFrame.includes(x.id) && x.voiceId) ?? c.people.find((x) => x.voiceId) ?? null;
}

function VoiceStep(p: StepProps) {
  const { c, r } = p;
  const { voices, runStep, log } = useStore();
  const st = r.steps.voice;
  const busy = st.working;
  const person = speakerOf(c, r);
  const voice = voices.find((v) => v.voice_id === person?.voiceId);
  const videoV = r.steps.video.accepted?.made ?? 0;
  const [shown, setShown] = useState<number | null>(null);
  const first = person?.name.split(" ")[0];
  const speaking = r.video.clips.filter((k) => k.says.trim()).length;
  const make = () => {
    if (!voice) return;
    log(`Mock: would send the sound of the ${speaking} clips with a line to ElevenLabs Voice Changer (/v1/speech-to-speech/${voice.voice_id}), same settings every time, then even out the loudness and compare pitch and pace with "${c.tone}". A clip outside the range is converted again. No credits used.`);
    runStep(r.id, "voice", undefined, (x) => x);
    setShown(null);
  };
  // Nobody presses anything to get a voice: it starts when the step opens.
  const started = useRef(false);
  useEffect(() => {
    if (started.current || st.made > 0 || busy || !voice || !videoV) return;
    started.current = true;
    make();
  });
  const take = shown ?? st.made;
  return (
    <StepBody {...p} step="voice">
      <div className="grid max-w-[52rem] gap-5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          {person && voice ? (
            <>
              <span>
                In <span className="font-medium">{person.name}</span>'s voice, <span className="text-muted-foreground">{c.tone.toLowerCase()}</span>
              </span>
              <Link to={`/v2/clients/${c.id}/settings`} className="text-[0.8125rem] text-muted-foreground underline underline-offset-2 hover:text-foreground">
                Tone is set in Settings
              </Link>
            </>
          ) : (
            <Hint>
              No one in the starting frame has a voice.{" "}
              <Link to={profilePath(c, "people")} className="font-medium text-foreground underline underline-offset-2">
                Add one in the Profile
              </Link>
            </Hint>
          )}
        </div>

        {busy ? (
          <span className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Putting each clip into {first ? `${first}'s` : "their"} voice…
          </span>
        ) : st.made > 0 ? (
          <>
            <ul className="divide-y rounded-md border">
              {r.video.clips.map((k, i) => (
                <li key={k.id} className="grid gap-2 px-3 py-2.5 sm:grid-cols-[4rem_minmax(0,1fr)_minmax(12rem,16rem)] sm:items-center">
                  <span className="text-sm font-medium">Clip {i + 1}</span>
                  <span className="min-w-0 text-sm text-muted-foreground">{k.says.trim() ? `“${k.says.trim()}”` : "Nobody speaks: the clip's own sound."}</span>
                  {k.says.trim() ? <AudioPlayer key={`${take}-${k.id}`} seconds={k.seconds} onPlay={() => speak(k.says, { gender: voice?.labels.gender })} /> : <span />}
                </li>
              ))}
            </ul>
            <ul className="flex flex-wrap gap-x-5 gap-y-1 text-[0.8125rem] text-muted-foreground" aria-label="Checks">
              {["Timing kept, so the lips match", "Loudness even across clips", `Tone within ${first ?? "the client"}'s range`].map((x) => (
                <li key={x} className="flex items-center gap-1.5">
                  <Check className="h-3.5 w-3.5 text-primary" aria-hidden /> {x}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center gap-3 border-t pt-4">
              <Button size="sm" variant="outline" disabled={!voice || !videoV} onClick={make}>
                Convert again
              </Button>
              <MockTag />
              <EarlierTakes made={st.made} shown={shown} noun="Take " onShow={setShown} onUse={(n) => log(`Would make voice take ${n} the current one.`)} />
            </div>
          </>
        ) : null}
      </div>
    </StepBody>
  );
}

// A player for a voice take: play or pause, and a bar to seek. In the prototype the sound is the browser's own voice,
// which can't seek, so the bar moves but the sound always starts from the beginning.
function AudioPlayer({ seconds, onPlay }: { seconds: number; onPlay: () => void }) {
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  useEffect(() => {
    if (!playing) return;
    const t = window.setInterval(() => {
      setPos((x) => {
        if (x + 0.1 >= seconds) {
          setPlaying(false);
          return seconds;
        }
        return x + 0.1;
      });
    }, 100);
    return () => window.clearInterval(t);
  }, [playing, seconds]);
  const clock = (x: number) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, "0")}`;
  return (
    <div className="flex items-center gap-3 rounded-md border bg-muted/40 px-3 py-2">
      <Button
        size="icon"
        variant="outline"
        className="h-8 w-8 shrink-0"
        aria-label={playing ? "Pause" : "Play"}
        onClick={() => {
          if (playing) {
            window.speechSynthesis?.cancel();
            setPlaying(false);
          } else {
            if (pos >= seconds) setPos(0);
            onPlay();
            setPlaying(true);
          }
        }}
      >
        {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
      </Button>
      <input type="range" aria-label="Seek" min={0} max={seconds} step={0.1} value={pos} onChange={(e) => setPos(Number(e.target.value))} className="h-8 min-w-0 flex-1 accent-[hsl(var(--foreground))]" />
      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
        {clock(pos)} / {clock(seconds)}
      </span>
    </div>
  );
}

// Earlier takes stay with the reel but folded away. Show one, then make it the current take if it's better.
function EarlierTakes({ made, shown, noun, onShow, onUse }: { made: number; shown: number | null; noun: string; onShow: (n: number | null) => void; onUse: (n: number) => void }) {
  if (made < 2) return null;
  const earlier = Array.from({ length: made - 1 }, (_, i) => made - 1 - i);
  return (
    <details className="text-[0.8125rem]">
      <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Earlier takes ({earlier.length})</summary>
      <ul className="mt-1.5 divide-y rounded-md border">
        {earlier.map((n) => (
          <li key={n} className={cn("flex items-center gap-2 px-2.5 py-1.5", shown === n && "bg-accent")}>
            <span className="flex-1 tabular-nums">
              {noun}
              {n}
            </span>
            {shown === n ? (
              <>
                <Button size="sm" variant="ghost" className="h-7" onClick={() => onShow(null)}>
                  Back to latest
                </Button>
                <Button size="sm" variant="outline" className="h-7" onClick={() => onUse(n)}>
                  Use this take
                </Button>
              </>
            ) : (
              <Button size="sm" variant="ghost" className="h-7" onClick={() => onShow(n)}>
                Show
              </Button>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}

// ---- 5. Finish: what goes where, by when it shows ----

const PIXELS: Record<string, string> = { "480p": "480×854", "720p": "720×1280", "1080p": "1080×1920" };

function Source({ to, children, onClick }: { to?: string; children: ReactNode; onClick?: () => void }) {
  const cls = "text-[0.8125rem] text-muted-foreground underline underline-offset-2 hover:text-foreground";
  if (onClick)
    return (
      <button type="button" onClick={onClick} className={cls}>
        {children}
      </button>
    );
  if (to)
    return (
      <Link to={to} className={cls}>
        {children}
      </Link>
    );
  return <span className="text-[0.8125rem] text-muted-foreground">{children}</span>;
}

function FinishStep(p: StepProps) {
  const { c, r, go } = p;
  const { updateReel, log } = useStore();
  const [moment, setMoment] = useState<Moment>("main");
  const [exporting, setExporting] = useState<number | null>(null);
  const ov = overlayOf(c, r);
  const voiceV = r.steps.voice.accepted?.made ?? 0;
  const done = viewOf(r, "finish") === "done";
  const spec = REEL_KINDS.presenter;
  const clipsSec = reelSeconds(r);
  const startSec = r.finish.startCard ? 1 : 0;
  const endSec = r.finish.endCard ? spec.endSeconds : 0;
  const total = startSec + clipsSec + endSec;
  const file = `${c.id}-${reelTitle(r).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}.mp4`;
  const logo = c.brand.logos[0];
  const speaker = speakerOf(c, r);
  const setFinish = (patch: Partial<Reel["finish"]>) => updateReel(r.id, (x) => ({ ...x, finish: { ...x.finish, ...patch } }));
  const firstClipV = r.video.clips[0]?.takes ?? 0;

  const phonePicker =
    c.business.phones.length === 0 ? (
      <span className="text-warning">No phone in the Profile</span>
    ) : (
      <Select value={r.finish.phoneId ?? undefined} onValueChange={(v) => setFinish({ phoneId: v })}>
        <SelectTrigger aria-label="Phone shown" className="h-8 w-full max-w-[16rem]">
          <SelectValue placeholder="Choose a phone" />
        </SelectTrigger>
        <SelectContent>
          {c.business.phones.map((ph) => (
            <SelectItem key={ph.id} value={ph.id}>
              {ph.value}
              {ph.label && <span className="ml-2 text-xs text-muted-foreground">{ph.label}</span>}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  const swatch = (hex: string) => (
    <span className="inline-flex items-center gap-1.5 tabular-nums">
      <span className="h-3.5 w-3.5 rounded-sm border" style={{ background: hex }} aria-hidden /> {hex}
    </span>
  );
  const onOff = (id: string, on: boolean, set: (v: boolean) => void, label: string) => (
    <span className="flex items-center gap-2">
      <Switch id={id} checked={on} onCheckedChange={set} aria-label={label} />
      <span className={on ? "" : "text-muted-foreground"}>{on ? "On" : "Off"}</span>
    </span>
  );

  type Row = { part: string; value: ReactNode; edit: ReactNode };
  const groups: { moment: Moment; title: string; when: string; rows: Row[] }[] = [
    {
      moment: "hook",
      title: "Start",
      when: "0–4 s",
      rows: [
        { part: "Hook", value: ov.hook ? `“${ov.hook}”` : <span className="text-warning">None</span>, edit: <Source onClick={() => go("words")}>Words</Source> },
        { part: "Start card", value: <span className="flex flex-wrap items-center gap-3">{onOff("start-card", r.finish.startCard, (v) => setFinish({ startCard: v }), "Start card")}{r.finish.startCard && <span className="text-muted-foreground">Logo, 1 s before clip 1</span>}</span>, edit: null },
      ],
    },
    {
      moment: "main",
      title: "Throughout",
      when: `${startSec}–${startSec + clipsSec} s`,
      rows: [
        { part: "Clips", value: `${r.video.clips.length} clips · ${clipsSec} s · hard cuts, in order`, edit: <Source onClick={() => go("video")}>Video</Source> },
        { part: "Voice", value: `${speaker?.name ?? "No one"}, take ${voiceV} · loudness evened`, edit: <Source onClick={() => go("voice")}>Voice</Source> },
        { part: "Captions", value: "Each clip's line, timed to the words", edit: <Source onClick={() => go("video")}>Video</Source> },
        { part: "Logo", value: logo ? `Top right · ${logo.value}` : <span className="text-warning">No logo in the Profile</span>, edit: <Source to={profilePath(c, "brand")}>Profile</Source> },
        { part: "Call badge", value: phonePicker, edit: <Source to={profilePath(c, "business", true)}>Profile</Source> },
        {
          part: "Music",
          value: (
            <span className="flex flex-wrap items-center gap-3">
              <Select value={r.finish.music} onValueChange={(v) => setFinish({ music: v })}>
                <SelectTrigger aria-label="Music" className="h-8 w-full max-w-[16rem]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MUSIC.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {r.finish.music !== "none" && <span className="text-muted-foreground">Under the voice, quieter</span>}
            </span>
          ),
          edit: null,
        },
      ],
    },
    {
      moment: "end",
      title: "End card",
      when: r.finish.endCard ? `last ${spec.endSeconds} s` : "off",
      rows: [
        { part: "End card", value: onOff("end-card", r.finish.endCard, (v) => setFinish({ endCard: v }), "End card"), edit: null },
        ...(r.finish.endCard
          ? [
              { part: "Contact", value: [ov.tagline && `“${ov.tagline}”`, ov.phone, ov.email, ov.website].filter(Boolean).join(" · "), edit: <Source to={profilePath(c, "business")}>Profile</Source> },
              { part: "Colours", value: <span className="inline-flex flex-wrap gap-3">{swatch(ov.main)}{swatch(ov.accent)}</span>, edit: <Source to={profilePath(c, "brand")}>Profile</Source> },
            ]
          : []),
      ],
    },
  ];

  // The export runs in this browser: join the clips, lay the parts on top, encode the MP4. No render service.
  const exportMp4 = () => {
    log(`Would export ${file} in this browser (WebCodecs): ${r.video.clips.length} clips joined with hard cuts${r.finish.startCard ? ", start card" : ""}, voice at even loudness${r.finish.music !== "none" ? ", music under it" : ""}, captions, logo, call badge${r.finish.endCard ? ", end card" : ""}. ${PIXELS[r.video.resolution] ?? r.video.resolution}, ${total} s. Nothing is uploaded.`);
    setExporting(0);
    const t = window.setInterval(() => {
      setExporting((x) => {
        if (x === null) return null;
        if (x >= 100) {
          window.clearInterval(t);
          toast.success(`${file} downloaded`);
          return null;
        }
        return x + 5;
      });
    }, 120);
  };

  return (
    <StepBody {...p} step="finish">
      <PreviewLayout
        preview={
          <div className="space-y-2">
            {firstClipV ? (
              <MockMedia kind="video" version={firstClipV * 3} label={moment === "hook" ? "Start" : moment === "main" ? "Throughout" : "End card"} seconds={moment === "end" ? undefined : clipsSec} overlay={ov} moment={moment === "end" && !r.finish.endCard ? "main" : moment} />
            ) : (
              <Placeholder>No clips yet.</Placeholder>
            )}
            <p className="text-center text-xs tabular-nums text-muted-foreground">
              {total} s · {PIXELS[r.video.resolution] ?? r.video.resolution}
            </p>
          </div>
        }
      >
        <div className="divide-y rounded-md border">
          {groups.map((g) => (
            <section key={g.moment} aria-label={g.title}>
              <button
                type="button"
                onClick={() => setMoment(g.moment)}
                aria-pressed={moment === g.moment}
                className={cn("flex w-full items-baseline gap-2 px-3 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring", moment === g.moment ? "bg-accent" : "bg-muted/40 hover:bg-accent/60")}
              >
                <span className="text-sm font-semibold">{g.title}</span>
                <span className="text-xs tabular-nums text-muted-foreground">{g.when}</span>
                {moment === g.moment && <span className="ml-auto text-xs text-muted-foreground">In the preview</span>}
              </button>
              <dl>
                {g.rows.map((x) => (
                  <div key={x.part} className="grid grid-cols-[7rem_minmax(0,1fr)_auto] items-center gap-3 border-t px-3 py-2 text-sm">
                    <dt className="text-muted-foreground">{x.part}</dt>
                    <dd className="min-w-0">{x.value}</dd>
                    <dd className="text-right">{x.edit}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
        {r.video.resolution === "480p" && <Hint className="text-warning">The clips are the 480p test size.</Hint>}

        <div className="space-y-3 border-t pt-4">
          <p className="text-sm font-medium">Caption</p>
          <p className="rounded-md bg-muted/40 px-3 py-2 text-sm">{r.words.caption}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" disabled={!done || exporting !== null} onClick={exportMp4}>
              {exporting !== null ? <Loader2 className="animate-spin" aria-hidden /> : <Download aria-hidden />} {exporting !== null ? "Exporting…" : "Download MP4"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                void navigator.clipboard?.writeText(r.words.caption).catch(() => undefined);
                toast.success("Caption copied");
              }}
            >
              <Copy aria-hidden /> Copy caption
            </Button>
            {!done && <Hint>Accept the reel to download it.</Hint>}
          </div>
          {exporting !== null && (
            <div className="grid max-w-sm gap-1.5">
              <Progress value={exporting} aria-label="Export progress" className="h-1.5" />
              <Hint>Exporting in this browser. Keep this tab open.</Hint>
            </div>
          )}
        </div>
      </PreviewLayout>
    </StepBody>
  );
}

// Stock tracks, not generated. "None" is the default.
const MUSIC = [
  { id: "none", name: "No music" },
  { id: "calm-acoustic", name: "Calm acoustic" },
  { id: "upbeat-light", name: "Upbeat, light" },
  { id: "warm-piano", name: "Warm piano" },
];
