// PROTOTYPE, throwaway. A client's reels: a list, and one reel as five steps shown one at a time.
// Each step is accepted ("Looks good"), regenerated with a note, or typed by hand. Changing something marks only
// the steps made from it out of date. Every model here is a timer and a placeholder: no API, no credits.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, ArrowLeft, ArrowRight, Check, Copy, Download, Image as ImageIcon, Loader2, Pencil, Play, Plus, Sparkles, Trash2 } from "lucide-react";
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { KIND_LABEL, kindOf, newId, voiceModel, type Client } from "./data";
import type { ReelKind } from "./reelData";
import { ClientHeader, useCurrentClient } from "./ClientPages";
import { MentionInput, PromptView } from "./MentionInput";
import {
  DEP_FROM,
  DEP_LABEL,
  IMAGE_MODELS,
  POSTED_RANGE,
  REEL_KINDS,
  STEPS,
  VIDEO_MODELS,
  availablePhotos,
  currentStep,
  imageModel,
  isDirty,
  isFinished,
  madeFromCurrent,
  kindMoved,
  mascotOf,
  topicMoved,
  mentionables,
  missingIn,
  mockWords,
  proseOf,
  readSeconds,
  reelTitle,
  stepIndex,
  staleCauses,
  syncChecked,
  videoModel,
  viewOf,
  wordsStale,
  type Prompt,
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
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_15rem] 2xl:grid-cols-[minmax(0,72rem)_17rem] 2xl:gap-8">
        <section ref={top} className="min-w-0 scroll-mt-4 overflow-clip rounded-lg border bg-card text-card-foreground" aria-label="Reel steps">
          {at === "words" && <WordsStep {...props} />}
          {at === "frame" && <FrameStep {...props} />}
          {at === "video" && <VideoStep {...props} />}
          {at === "voice" && <VoiceStep {...props} />}
          {at === "finish" && <FinishStep {...props} />}
        </section>
        <ReelStatus c={c} r={r} at={at} go={go} />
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

// ---- The steps as a vertical checklist, under "The reel so far". Locked forward, free back. ----

// The line under each step's name: what state it's in, and for a locked or stale step, why.
function stepNote(r: Reel, k: StepKey, v: View): string {
  if (v === "locked") return `Opens after ${STEPS[stepIndex(k) - 1].title}`;
  if (v === "stale") {
    const cause = staleCauses(r, k)[0];
    if (cause) return `Out of date: ${DEP_LABEL[cause].toLowerCase()} changed`;
    return k === "words" ? "Out of date: topic or kind changed" : "Out of date";
  }
  if (v === "working") return "Working…";
  if (v === "review") return "Made, not accepted yet";
  if (v === "done") return "Done";
  return "To do";
}

function StepChecklist({ r, at, go }: { r: Reel; at: StepKey; go: (k: StepKey) => void }) {
  const doneCount = STEPS.filter((s) => viewOf(r, s.key) === "done").length;
  return (
    <nav aria-label="Steps" className="mt-3 rounded-lg border bg-card p-2.5">
      <div className="mb-2 flex items-baseline justify-between gap-2 px-1">
        <p className="text-xs font-medium text-muted-foreground">Steps</p>
        <p className="text-xs tabular-nums text-muted-foreground">
          <span className={cn("font-semibold", "text-foreground")}>{doneCount}</span> of {STEPS.length} done
        </p>
      </div>
      <div className="mx-1 mb-3 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${(doneCount / STEPS.length) * 100}%` }} />
      </div>
      <ol>
        {STEPS.map((s, i) => {
          const v = viewOf(r, s.key);
          const here = s.key === at;
          const locked = v === "locked";
          const last = i === STEPS.length - 1;
          return (
            <li key={s.key} className="relative">
              {/* The line down to the next step's box: bright once this step is done. */}
              {!last && <span aria-hidden className={cn("absolute left-[1.3125rem] top-8 h-[calc(100%-1.5rem)] w-0.5 -translate-x-1/2", v === "done" ? "bg-primary/70" : "bg-border")} />}
              <button
                type="button"
                disabled={locked}
                onClick={() => go(s.key)}
                aria-current={here ? "step" : undefined}
                className={cn(
                  "group relative flex w-full items-start gap-3 rounded-md px-2 py-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed",
                  here ? "bg-accent ring-1 ring-foreground/20" : !locked && "hover:bg-muted/60",
                )}
              >
                <CheckBox n={i + 1} view={v} />
                <span className="min-w-0 pt-px">
                  <span className={cn("block text-sm leading-5", here ? "font-semibold" : "font-medium", locked && "text-muted-foreground/70")}>{s.title}</span>
                  <span
                    className={cn(
                      "block text-xs leading-4",
                      v === "done" ? "font-medium text-foreground" : v === "stale" ? "font-medium text-warning" : locked ? "text-muted-foreground/70" : "text-muted-foreground",
                    )}
                  >
                    {stepNote(r, s.key, v)}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

// A checklist box: filled white with a tick when done, amber with a warning when out of date, the step number otherwise.
function CheckBox({ n, view }: { n: number; view: View }) {
  return (
    <span
      aria-hidden
      className={cn(
        "relative z-10 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 bg-card text-[0.6875rem] font-semibold tabular-nums",
        view === "done" && "border-primary bg-primary text-primary-foreground",
        view === "stale" && "border-warning bg-warning text-warning-foreground",
        view === "locked" && "border-dashed border-border text-muted-foreground/60",
        (view === "todo" || view === "review" || view === "working") && "border-foreground/50 text-foreground",
      )}
    >
      {view === "done" ? <Check className="h-4 w-4" strokeWidth={3} /> : view === "stale" ? <AlertTriangle className="h-3.5 w-3.5" /> : view === "working" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : n}
    </span>
  );
}

// ---- What a step needs before it can be accepted ----

function acceptCheck(c: Client, r: Reel, k: StepKey): { ok: boolean; why?: string } {
  const s = r.steps[k];
  if (s.working) return { ok: false, why: "Still working." };
  if (k === "words") {
    const missing = (["topic", "hook", "script", "caption"] as const).filter((f) => !r.words[f].trim());
    if (missing.length) return { ok: false, why: `Needs the ${missing.join(", ").replace(/, ([^,]*)$/, " and $1")}.` };
    return { ok: true };
  }
  if (k === "finish") {
    const notDone = STEPS.slice(0, 4).filter((x) => viewOf(r, x.key) !== "done");
    if (notDone.length) return { ok: false, why: `${notDone.map((x) => x.title).join(", ")} ${notDone.length === 1 ? "isn't" : "aren't"} done yet.` };
    return { ok: true };
  }
  if (s.made === 0) return { ok: false, why: "Nothing made yet." };
  if (staleCauses(r, k).length) return { ok: false, why: "Out of date. Regenerate it first." };
  if (!madeFromCurrent(r, k)) return { ok: false, why: "Changed since it was made. Regenerate to use the change, or discard it." };
  return { ok: true };
}

// ---- The step body: title, what it uses, out-of-date notice, content, then the bar of actions ----

const MADE_NOUN: Record<StepKey, string> = { words: "", frame: "frame", video: "video", voice: "voice-over", finish: "layout was checked" };

function StepBody({ c, r, step, go, goNow, bump, uses, intro, children }: StepProps & { step: StepKey; uses: ReactNode; intro?: ReactNode; children: ReactNode }) {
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
        {intro && <Hint className="max-w-[75ch]">{intro}</Hint>}
        <p className="text-[0.8125rem] leading-5 text-muted-foreground">
          <span className="font-medium text-foreground">Uses:</span> {uses}
        </p>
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

// "✨ Regenerate with a note": opens a note field, then runs again with it.
function RegenerateWithNote({ onRun, disabled, placeholder, notes }: { onRun: (note?: string) => void; disabled?: boolean; placeholder: string; notes: string[] }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  return (
    <div className="space-y-2">
      {open ? (
        <div className="space-y-2 rounded-md border bg-muted/30 p-3">
          <Label htmlFor="regen-note">What should change?</Label>
          <Textarea id="regen-note" autoFocus rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder={placeholder} className="min-h-0 bg-card" />
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              disabled={disabled}
              onClick={() => {
                onRun(note.trim() || undefined);
                setOpen(false);
                setNote("");
              }}
            >
              <Sparkles aria-hidden /> Regenerate
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <Button size="sm" variant="outline" disabled={disabled} onClick={() => setOpen(true)}>
          <Sparkles aria-hidden /> Regenerate with a note
        </Button>
      )}
      {notes.length > 0 && (
        <details className="text-[0.8125rem] text-muted-foreground">
          <summary className="cursor-pointer">Earlier notes ({notes.length})</summary>
          <ul className="mt-1 space-y-0.5 pl-4">
            {notes.map((n, i) => (
              <li key={i}>“{n}”</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

// A labelled field with where it ends up in the reel, and a pencil that puts the cursor in it.
function Field({ id, label, where, extra, stale, children }: { id: string; label: string; where: string; extra?: ReactNode; stale?: boolean; children: ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <Label htmlFor={id}>{label}</Label>
        <button type="button" onClick={() => document.getElementById(id)?.focus()} className="rounded p-0.5 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring" aria-label={`Type the ${label.toLowerCase()} yourself`} title="Type it yourself">
          <Pencil className="h-3.5 w-3.5" aria-hidden />
        </button>
        {stale && (
          <Tag tone="warning" icon={AlertTriangle}>
            Out of date
          </Tag>
        )}
        {extra && <span className="ml-auto text-xs tabular-nums text-muted-foreground">{extra}</span>}
      </div>
      {children}
      <Hint>{where}</Hint>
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

function ReelStatus({ c, r, at, go }: { c: Client; r: Reel; at: StepKey; go: (k: StepKey) => void }) {
  const s = r.steps;
  const frameV = s.frame.accepted?.made ?? 0;
  const videoV = s.video.accepted?.made ?? 0;
  const withOverlay = videoV > 0 && (at === "finish" || !!s.finish.accepted);
  const status = withOverlay ? "Video with the layout on top" : videoV ? `Video v${videoV}, no layout yet` : frameV ? `Starting frame v${frameV}, no video yet` : "Nothing to see yet";
  return (
    <aside className="min-w-0 lg:sticky lg:top-6" aria-label="The reel so far">
      <p className="mb-2 text-xs font-medium text-muted-foreground">The reel so far</p>
      <div className="max-w-[10rem] 2xl:max-w-[15rem]">
        {videoV ? (
          <MockMedia kind="video" version={videoV} label={status} seconds={r.video.seconds} overlay={withOverlay ? overlayOf(c, r) : undefined} />
        ) : frameV ? (
          <MockMedia kind="frame" version={frameV} label={status} />
        ) : (
          <Placeholder>The starting frame shows here once it's accepted, then the video, then the layout on top.</Placeholder>
        )}
      </div>
      <StepChecklist r={r} at={at} go={go} />
    </aside>
  );
}

// ---- 1. Words ----

function WordsStep(p: StepProps) {
  const { c, r } = p;
  const { updateReel, runStep, log } = useStore();
  const st = r.steps.words;
  const w = r.words;
  const busy = st.working;
  const stale = wordsStale(r);
  const written = !!(w.hook || w.script || w.caption);
  const set = (patch: Partial<typeof w>) => updateReel(r.id, (x) => ({ ...x, words: { ...x.words, ...patch } }));
  const write = (note?: string) => {
    log(`Would ask the writing model for a hook, script and caption from the topic "${w.topic}" and ${c.name}'s Business details (name in content, cities, offers)${note ? `, with the current words and the note "${note}"` : ""}.`);
    runStep(r.id, "words", note, (x) => ({ ...x, writtenFrom: x.words.topic, writtenKind: x.words.kind, words: { ...x.words, ...mockWords(c, x.words.topic, st.made + 1, note, x.words.kind) } }));
  };
  return (
    <StepBody
      {...p}
      step="words"
      intro="Everything the reel says. Type it yourself, or write the topic and let AI draft the rest; you can edit any of it."
      uses={
        <>
          the client's Business details from the{" "}
          <Link to={profilePath(c, "business")} className="underline underline-offset-2">
            Profile
          </Link>{" "}
          (name, cities, offers).
        </>
      }
    >
      <div className="grid max-w-[52rem] gap-5">
        <KindPicker c={c} value={w.kind} disabled={busy} onChange={(kind) => set({ kind })} />
        <Field id="w-topic" label="Topic" where="Not shown in the reel. What the hook, script and caption are written from.">
          <Input id="w-topic" className="h-9" value={w.topic} disabled={busy} placeholder="What a roof cricket does" onChange={(e) => set({ topic: e.target.value })} />
        </Field>

        {stale && (
          <div className="flex flex-wrap items-center gap-3 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-warning">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
            <span className="min-w-0 flex-1">
              {[topicMoved(r) && `Topic changed (from “${r.writtenFrom}”)`, kindMoved(r) && `Kind changed (they were written for a ${REEL_KINDS[r.writtenKind ?? "presenter"].name} reel)`].filter(Boolean).join(", and ")} after the hook, script and caption were written.
            </span>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => write()}>
              <Sparkles aria-hidden /> Rewrite them
            </Button>
            <Button size="sm" variant="ghost" onClick={() => updateReel(r.id, (x) => ({ ...x, writtenFrom: x.words.topic, writtenKind: x.words.kind }))}>
              They still fit
            </Button>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          {busy ? (
            <span className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Writing the hook, script and caption…
            </span>
          ) : written ? (
            <RegenerateWithNote onRun={write} disabled={!w.topic.trim()} placeholder="Less salesy at the start, and mention Springfield" notes={st.notes} />
          ) : (
            <>
              <Button size="sm" disabled={!w.topic.trim()} onClick={() => write()}>
                <Sparkles aria-hidden /> Write it for me
              </Button>
              <Hint>{w.topic.trim() ? "Drafts the hook, script and caption from the topic." : "Write a topic first, or type the fields below yourself."}</Hint>
              <MockTag />
            </>
          )}
        </div>

        <Field id="w-hook" label="Hook text" stale={stale && !!w.hook} extra={`${w.hook.length} characters`} where={`On screen over the start of the reel: ${REEL_KINDS[w.kind].hook.toLowerCase()}. Keep it short: a question or a homeowner's claim.`}>
          <Input id="w-hook" className="h-9" value={w.hook} disabled={busy} placeholder="Does this roof look brand new to you?" onChange={(e) => set({ hook: e.target.value })} />
        </Field>
        <Field id="w-script" label="Script" stale={stale && !!w.script} extra={w.script ? `Reads in about ${readSeconds(w.script)} s` : undefined} where={`Spoken by the voice-over (step 4) from start to end. Not shown as text. Posted reels run ${POSTED_RANGE}.`}>
          <Textarea id="w-script" rows={4} value={w.script} disabled={busy} placeholder="Most roofs look perfect until we check…" onChange={(e) => set({ script: e.target.value })} />
        </Field>
        <Field id="w-caption" label="Post caption" stale={stale && !!w.caption} extra={`${w.caption.length} characters`} where="The text of the social post, under the video, with hashtags. Not in the video itself.">
          <Textarea id="w-caption" rows={3} value={w.caption} disabled={busy} placeholder="Free inspection in Springfield. Comment ROOF and we'll DM you. #RoofRepair" onChange={(e) => set({ caption: e.target.value })} />
        </Field>
      </div>
    </StepBody>
  );
}

function KindPicker({ c, value, disabled, onChange }: { c: Client; value: ReelKind; disabled: boolean; onChange: (k: ReelKind) => void }) {
  const mascot = mascotOf(c);
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">Kind of reel</p>
      <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Kind of reel">
        {(Object.keys(REEL_KINDS) as ReelKind[]).map((k) => {
          const spec = REEL_KINDS[k];
          const off = k === "mascot" && !mascot;
          return (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={value === k}
              disabled={disabled || off}
              onClick={() => onChange(k)}
              className={cn("rounded-md border px-3 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60", value === k ? "border-foreground/60 bg-accent" : "hover:bg-accent/50")}
            >
              <span className="block text-sm font-medium">
                {spec.name}
                {k === "mascot" && mascot && <span className="ml-1.5 text-xs font-normal text-muted-foreground">{mascot.name}</span>}
              </span>
              <span className="block text-xs leading-4 text-muted-foreground">{off ? "No mascot in this client's Profile. Mark a reference object as the mascot first." : spec.blurb}</span>
              <span className="mt-1 block text-[0.6875rem] leading-4 text-muted-foreground">
                Hook: {spec.hook.split(",")[0].toLowerCase()} · {spec.logo ? "logo and phone badge" : "no logo or phone during the reel"} · {spec.endCard.toLowerCase()}
              </span>
            </button>
          );
        })}
      </div>
      <Hint>Decides who is on camera, whose voice it is, and the layout in step 5. Taken from Flying Cow's posted reels.</Hint>
    </div>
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
  const byOwner = [...new Set(checked.map((x) => x.owner))].map((o) => `${o} uses ${checked.filter((x) => x.owner === o).length}`);
  const changed = st.made > 0 && !madeFromCurrent(r, "frame");

  const setFrame = (fn: (f: Reel["frame"]) => Reel["frame"]) => updateReel(r.id, (x) => ({ ...x, frame: fn(x.frame) }));
  const setPrompt = (prompt: Prompt) => updateReel(r.id, (x) => syncChecked({ ...x, frame: { ...x.frame, prompt } }, c));
  const toggle = (id: string) => setFrame((f) => ({ ...f, checked: f.checked.includes(id) ? f.checked.filter((x) => x !== id) : [...f.checked, id] }));
  const setModel = (id: typeof model.id) => {
    const limit = imageModel(id).refLimit;
    const order = availablePhotos(r, c).map((x) => x.photo.id);
    setFrame((f) => ({ ...f, imageModel: id, checked: order.filter((x) => f.checked.includes(x)).slice(0, limit) }));
  };
  const writePrompt = () => {
    const person = c.people.find((x) => x.photos.length) ?? c.people[0];
    const prompt: Prompt = person
      ? [{ t: "text", text: "Vertical photo, natural light: " }, { t: "mention", kind: "person", id: person.id, name: person.name }, { t: "text", text: ` stands on a roof, looking at the camera, about to explain ${r.words.topic.trim().toLowerCase() || "the problem"}.` }]
      : [{ t: "text", text: `Vertical photo, natural light, a roof up close showing ${r.words.topic.trim().toLowerCase() || "the problem"}.` }];
    setPrompt(prompt);
    bump();
    log("Would ask the writing model for a starting-frame prompt from the topic and hook.");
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
    <StepBody {...p} step="frame" intro="The still the video starts from. Describe it, @mention people and objects to send their photos, then make it." uses={<>people and reference objects you @mention, with their photos from the Profile. Nothing from step 1.</>}>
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
          <Hint>Limits from Leonardo's docs. Photos are sent as one ordered list; the prompt says which photo is who.</Hint>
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
                <span className="mt-0.5 block text-xs leading-4 text-muted-foreground">{m.note}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Label>Describe the starting frame</Label>
            <span className={cn("ml-auto text-xs tabular-nums", tooLong ? "font-medium text-destructive" : "text-muted-foreground")}>
              {prose.length.toLocaleString()}{model.promptLimit ? ` / ${model.promptLimit.toLocaleString()}` : ""} characters{model.promptLimit ? ` (${model.name})` : ` (${model.name} publishes no limit)`}
            </span>
          </div>
          <MentionInput key={`${r.id}-frame-${epoch}`} c={c} label="Starting frame prompt" value={r.frame.prompt} onChange={setPrompt} placeholder="Dale kneels next to the roof cricket behind the chimney…" disabled={busy} />
          {tooLong && <Hint className="text-destructive">Too long for {model.name}. Shorten it, or pick a model that takes more.</Hint>}
          {r.words.kind === "mascot" && mascotOf(c) && !r.frame.prompt.some((x) => x.t === "mention" && x.id === mascotOf(c)?.id) && (
            <Hint className="text-warning">This is a Mascot reel, but the prompt doesn't mention {mascotOf(c)?.name}. Type @ to add them.</Hint>
          )}
          {missing.length > 0 && (
            <Hint className="text-destructive">
              {missing.map((m) => m.name).join(" and ")} {missing.length === 1 ? "was" : "were"} deleted from the Profile. Remove {missing.length === 1 ? "that mention" : "those mentions"} first.
            </Hint>
          )}
          {r.frame.prompt.length === 0 && (
            <div>
              <Button size="sm" variant="outline" disabled={busy} onClick={writePrompt}>
                <Sparkles aria-hidden /> Write it for me
              </Button>
            </div>
          )}
        </div>

        <div className="space-y-2 rounded-md border p-3">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-medium">Reference photos sent</p>
            <span className={cn("rounded px-1.5 text-xs font-semibold tabular-nums", full ? "bg-foreground text-background" : "bg-muted text-muted-foreground")}>
              {checked.length} of {model.refLimit} slots
            </span>
            <div className="ml-auto flex items-center gap-2">
              {full && photos.length > 0 && <Hint>{`${checked.length} of ${model.refLimit} slots used: ${byOwner.join(", ")}.`}</Hint>}
              <Button size="sm" variant="outline" disabled={busy || full} onClick={addPhoto} title={full ? `${checked.length} of ${model.refLimit} slots used` : "Add a photo just for this reel"}>
                <Plus aria-hidden /> Add photo
              </Button>
            </div>
          </div>
          {photos.length === 0 ? (
            <Hint>No one is mentioned, so only the prompt goes. Type @ to mention a person or object and send their photos.</Hint>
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
          {busy ? null : st.made === 0 ? (
            <Button size="sm" disabled={blocked} onClick={() => make()}>
              <Sparkles aria-hidden /> Make starting frame
            </Button>
          ) : (
            <RegenerateWithNote onRun={make} disabled={blocked} placeholder="Golden hour, low sun from the left, Dale closer to the camera" notes={st.notes} />
          )}
          <MockTag />
          {changed && !busy && <Hint>The prompt, model or photos changed since v{st.made} was made. Regenerate to use them.</Hint>}
        </div>
      </PreviewLayout>
    </StepBody>
  );
}

// ---- 3. Video ----

function VideoStep(p: StepProps) {
  const { c, r, epoch, bump } = p;
  const { updateReel, runStep, log } = useStore();
  const st = r.steps.video;
  const busy = st.working;
  const model = videoModel(r.video.model);
  const prose = proseOf(r.video.prompt, c);
  const tooLong = prose.length > model.promptLimit;
  const blocked = !prose || tooLong || missingIn(r.video.prompt, c).length > 0;
  const changed = st.made > 0 && !madeFromCurrent(r, "video");
  const frameV = r.steps.frame.accepted?.made ?? 0;
  const set = (patch: Partial<Reel["video"]>) => updateReel(r.id, (x) => ({ ...x, video: { ...x.video, ...patch } }));
  const setModel = (id: VideoModelId) =>
    updateReel(r.id, (x) => {
      const m = videoModel(id);
      return { ...x, video: { ...x.video, model: id, resolution: m.resolutions.includes(x.video.resolution) ? x.video.resolution : m.resolutions.includes("720p") ? "720p" : m.resolutions[0], seconds: Math.max(m.minSeconds, Math.min(x.video.seconds, m.maxSeconds)) } };
    });
  const writePrompt = () => {
    const person = mentionables(c).find((m) => m.kind === "person");
    set({ prompt: person ? [{ t: "text", text: "Slow push in on " }, { t: "mention", kind: "person", id: person.id, name: person.name }, { t: "text", text: " as he points at the problem, then looks up at the camera. Steady, handheld feel." }] : [{ t: "text", text: "Slow push in on the roof, steady, handheld feel." }] });
    bump();
    log("Would ask the writing model for a motion prompt from the script and starting frame.");
  };
  const make = (note?: string) => {
    const text = note ? `${prose} Change from the last try: ${note}.` : prose;
    log(`Mock: would call ${model.name} (image to video) with starting frame v${frameV}, "${text}", ${r.video.seconds} s, ${r.video.resolution}, 9:16, motion_has_audio false. No credits used.`);
    runStep(r.id, "video", note, (x) => x);
  };
  const reads = readSeconds(r.words.script);
  return (
    <StepBody
      {...p}
      step="video"
      intro="Silent visuals that start from the starting frame. The video's own audio is always off: the voice-over in step 4 is the sound."
      uses={
        <>
          starting frame v{frameV} from{" "}
          <button type="button" onClick={() => p.go("frame")} className="underline underline-offset-2">
            step 2
          </button>
          .
        </>
      }
    >
        <div className="mb-6 space-y-2">
          <p className="text-sm font-medium">Video model</p>
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full text-sm" role="radiogroup" aria-label="Video model">
              <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Model</th>
                  <th className="px-3 py-2 font-medium">Length</th>
                  <th className="px-3 py-2 font-medium">Resolutions</th>
                  <th className="whitespace-nowrap px-3 py-2 font-medium">
                    $ / s at 720p
                  </th>
                  <th className="px-3 py-2 font-medium">Good for</th>
                </tr>
              </thead>
              <tbody>
                {VIDEO_MODELS.map((m) => {
                  const on = m.id === model.id;
                  return (
                    <tr key={m.id} role="radio" aria-checked={on} tabIndex={0} onClick={() => !busy && setModel(m.id)} onKeyDown={(e) => (e.key === " " || e.key === "Enter") && !busy && (e.preventDefault(), setModel(m.id))} className={cn("cursor-pointer border-t outline-none focus-visible:bg-accent/60", on ? "bg-accent" : "hover:bg-accent/40")}>
                      <td className="whitespace-nowrap px-3 py-2">
                        <span className="flex items-center gap-2">
                          <span className={cn("flex h-4 w-4 items-center justify-center rounded-full border", on ? "border-foreground" : "border-muted-foreground/50")} aria-hidden>
                            {on && <span className="h-2 w-2 rounded-full bg-foreground" />}
                          </span>
                          <span className="font-medium">{m.name}</span>
                          {m.id === "kling-4" && <span className="text-[0.6875rem] text-muted-foreground">default</span>}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 tabular-nums">
                        {m.minSeconds}–{m.maxSeconds} s
                      </td>
                      <td className="whitespace-nowrap px-3 py-2">{m.resolutions.join(", ")}</td>
                      <td className="whitespace-nowrap px-3 py-2 tabular-nums">${m.usdPerSec.toFixed(3)}</td>
                      <td className="px-3 py-2 text-[0.8125rem] leading-5 text-muted-foreground">{m.note}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Hint>Most expensive first. Lengths and sizes are Leonardo's. Leonardo doesn't publish its API prices, so these are fal.ai's public prices for the same models, to show which costs more.</Hint>
        </div>
      <PreviewLayout
        preview={
          busy ? (
            <Placeholder working>Making the video. Real runs take minutes…</Placeholder>
          ) : st.made ? (
            <MockMedia kind="video" version={st.made} label={`Video v${st.made}${changed ? " (from earlier settings)" : ""}`} seconds={r.video.seconds} />
          ) : frameV ? (
            <MockMedia kind="frame" version={frameV} label={`Starts from frame v${frameV}`} />
          ) : (
            <Placeholder>No video yet.</Placeholder>
          )
        }
      >

        <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <p className="text-sm font-medium">Resolution</p>
            <div className="flex gap-1.5" role="radiogroup" aria-label="Resolution">
              {model.resolutions.map((res) => (
                <button key={res} type="button" role="radio" aria-checked={r.video.resolution === res} disabled={busy} onClick={() => set({ resolution: res })} className={cn("h-8 rounded-md border px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring", r.video.resolution === res ? "border-foreground/60 bg-accent font-medium" : "text-muted-foreground hover:bg-accent/50")}>
                  {res}
                </button>
              ))}
            </div>
            <Hint>{r.video.resolution === "480p" ? "A cheap test only. Post at 720p or 1080p." : "Smart posts at 720p (720×1280)."}</Hint>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="video-len">
              Length <span className="font-normal tabular-nums text-muted-foreground">{r.video.seconds} s</span>
            </Label>
            <input id="video-len" type="range" min={model.minSeconds} max={model.maxSeconds} step={1} disabled={busy} value={r.video.seconds} onChange={(e) => set({ seconds: Number(e.target.value) })} className="h-8 w-full max-w-xs accent-[hsl(var(--foreground))]" />
            <Hint className={cn(reads > r.video.seconds && "text-warning")}>
              The script reads in about {reads} s{reads > r.video.seconds ? ", longer than the video: the end would be cut." : "."} Posted reels run {POSTED_RANGE}.
            </Hint>
          </div>
        </div>

        <div className="grid gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Label>Describe the motion</Label>
            <span className={cn("ml-auto text-xs tabular-nums", tooLong ? "font-medium text-destructive" : "text-muted-foreground")}>
              {prose.length.toLocaleString()} / {model.promptLimit.toLocaleString()} characters ({model.name})
            </span>
          </div>
          <MentionInput key={`${r.id}-video-${epoch}`} c={c} label="Motion prompt" value={r.video.prompt} onChange={(prompt) => set({ prompt })} placeholder="Slow push in as Dale taps the roof cricket…" disabled={busy} />
          {tooLong && <Hint className="text-destructive">Too long for {model.name}. Shorten it, or pick a model that takes more.</Hint>}
          {r.video.prompt.length === 0 && (
            <div>
              <Button size="sm" variant="outline" disabled={busy} onClick={writePrompt}>
                <Sparkles aria-hidden /> Write it for me
              </Button>
            </div>
          )}
          <Hint>Mentions go as names only; their photos already went into the starting frame. Audio: off, always.</Hint>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t pt-4">
          {busy ? null : st.made === 0 ? (
            <Button size="sm" disabled={blocked} onClick={() => make()}>
              <Sparkles aria-hidden /> Make video
            </Button>
          ) : (
            <RegenerateWithNote onRun={make} disabled={blocked} placeholder="Less camera shake, slower" notes={st.notes} />
          )}
          <MockTag />
          {changed && !busy && <Hint>The prompt or settings changed since v{st.made} was made. Regenerate to use them.</Hint>}
        </div>
      </PreviewLayout>
    </StepBody>
  );
}

// ---- 4. Voice ----

function VoiceStep(p: StepProps) {
  const { c, r, go } = p;
  const { voices, updateReel, runStep, log } = useStore();
  const st = r.steps.voice;
  const busy = st.working;
  const mascot = r.words.kind === "mascot" ? mascotOf(c) : null;
  const person = mascot ?? c.people.find((x) => x.id === r.voice.personId);
  const voice = voices.find((v) => v.voice_id === person?.voiceId);
  const model = voiceModel(c.voiceModel);
  const reads = readSeconds(r.words.script);
  const tooLong = reads > r.video.seconds;
  const changed = st.made > 0 && !madeFromCurrent(r, "voice");
  const make = () => {
    if (!person || !voice) return;
    log(`Mock: would POST /v1/text-to-speech/${voice.voice_id} with model_id ${model.id}, the script (${r.words.script.length} characters) and the client's pronunciation dictionary. No credits used.`);
    runStep(r.id, "voice", undefined, (x) => x);
  };
  const withVoice = c.people.filter((x) => x.voiceId);
  return (
    <StepBody
      {...p}
      step="voice"
      intro="The script, spoken. This is the reel's only sound: no music, and the video's own audio is off."
      uses={
        <>
          the script from{" "}
          <button type="button" onClick={() => go("words")} className="underline underline-offset-2">
            step 1
          </button>
          , and {r.words.kind === "mascot" ? "the mascot's voice from Profile › Reference objects" : "the person's voice from Profile › People"}.
        </>
      }
    >
      <div className="grid max-w-[52rem] gap-5">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-medium">Script</p>
            <span className="text-xs text-muted-foreground">read-only here</span>
            <button type="button" onClick={() => go("words")} className="ml-auto inline-flex items-center gap-1 text-[0.8125rem] font-medium underline underline-offset-2">
              <Pencil className="h-3.5 w-3.5" aria-hidden /> Change it in step 1
            </button>
          </div>
          <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm leading-6">{r.words.script || "No script yet."}</p>
          <p className={cn("text-[0.8125rem] leading-5", tooLong ? "text-warning" : "text-muted-foreground")}>
            Reads in about {reads} s; the video is {r.video.seconds} s.
            {tooLong && " The end of the voice-over would be cut. Shorten the script in step 1 or make a longer video in step 3."}
          </p>
        </div>

        {mascot ? (
          <div className="grid gap-1.5">
            <Label>Who reads it</Label>
            <p className="text-sm">
              {mascot.name} <span className="text-xs text-muted-foreground">mascot · {voice ? voice.name : "no voice"}</span>
            </p>
            <Hint>
              Mascot reels use the mascot's own voice, from{" "}
              <Link to={profilePath(c, "objects")} className="underline underline-offset-2">
                Profile › Reference objects
              </Link>
              . To have a person read it, make it a Presenter reel in step 1.
            </Hint>
          </div>
        ) : withVoice.length === 0 ? (
          <Hint>
            No one on {c.name} has a voice yet.{" "}
            <Link to={profilePath(c, "people")} className="font-medium text-foreground underline underline-offset-2">
              Choose one in the Profile
            </Link>
            .
          </Hint>
        ) : (
          <div className="grid gap-1.5">
            <Label htmlFor="voice-person">Who reads it</Label>
            <Select value={r.voice.personId ?? undefined} disabled={busy} onValueChange={(v) => updateReel(r.id, (x) => ({ ...x, voice: { personId: v } }))}>
              <SelectTrigger id="voice-person" className="h-9 max-w-sm">
                <SelectValue placeholder="Choose a person" />
              </SelectTrigger>
              <SelectContent>
                {c.people.map((x) => {
                  const v = voices.find((y) => y.voice_id === x.voiceId);
                  return (
                    <SelectItem key={x.id} value={x.id} disabled={!v}>
                      {x.name}
                      <span className="ml-2 text-xs text-muted-foreground">{v ? `${KIND_LABEL[kindOf(v.category)]} voice` : "no voice"}</span>
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
            <Hint>Their ElevenLabs voice, with {model.name} (set in the client's Settings).</Hint>
          </div>
        )}

        {st.made > 0 && !busy && (
          <div className="flex flex-wrap items-center gap-3 rounded-md border bg-muted/40 px-3 py-2">
            <Button size="sm" variant="outline" onClick={() => speak(r.words.script, { gender: voice?.labels.gender })}>
              <Play aria-hidden /> Play take {st.made}
            </Button>
            <span className="text-sm">
              {person?.name}, about {reads} s
            </span>
            <Hint>In the prototype it's your browser's own voice.</Hint>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 border-t pt-4">
          {busy ? (
            <span className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Recording the voice-over…
            </span>
          ) : (
            <Button size="sm" variant={st.made ? "outline" : "default"} disabled={!voice || !r.words.script.trim()} onClick={make}>
              <Sparkles aria-hidden /> {st.made ? "Record a new take" : "Make voice-over"}
            </Button>
          )}
          <MockTag />
          {st.made > 0 && <Hint>The voice takes no notes. To change the words, change the script in step 1.</Hint>}
          {changed && !busy && <Hint>Another person was picked since take {st.made}. Record a new take to use them.</Hint>}
        </div>
      </div>
    </StepBody>
  );
}

// ---- 5. Finish: the fixed layout and the final check ----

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
  const ov = overlayOf(c, r);
  const videoV = r.steps.video.accepted?.made ?? r.steps.video.made;
  const voiceV = r.steps.voice.accepted?.made ?? 0;
  const done = viewOf(r, "finish") === "done";
  const total = r.video.seconds + REEL_KINDS[r.words.kind].endSeconds;
  const file = `${c.id}-${reelTitle(r).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}.mp4`;
  const logo = c.brand.logos[0];

  const spec = REEL_KINDS[r.words.kind];
  const mascot = mascotOf(c);
  const phonePicker =
    c.business.phones.length === 0 ? (
      <span className="text-warning">No phone in the Profile</span>
    ) : (
      <Select value={r.finish.phoneId ?? undefined} onValueChange={(v) => updateReel(r.id, (x) => ({ ...x, finish: { phoneId: v } }))}>
        <SelectTrigger aria-label="Phone shown" className="h-8 w-full max-w-[18rem]">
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
  const phoneSource = <Source to={profilePath(c, "business", true)}>Profile › Business › Phones</Source>;
  const rows: { part: string; when: string; value: ReactNode; source: ReactNode }[] = [
    { part: "Kind of reel", when: "Sets this layout", value: spec.name, source: <Source onClick={() => go("words")}>Step 1 › Words</Source> },
    { part: "Hook text", when: spec.hook, value: ov.hook ? `“${ov.hook}”` : <span className="text-warning">None</span>, source: <Source onClick={() => go("words")}>Step 1 › Words</Source> },
    { part: "Picture", when: "Whole reel", value: `Video v${videoV}, ${r.video.seconds} s, ${r.video.resolution}`, source: <Source onClick={() => go("video")}>Step 3 › Video</Source> },
    { part: "Sound", when: "Whole reel", value: `Voice-over take ${voiceV}; no music, video audio off`, source: <Source onClick={() => go("voice")}>Step 4 › Voice</Source> },
    ...(spec.logo
      ? [
          { part: "Logo", when: spec.logo, value: logo ? `${logo.label ?? ""} · ${logo.value}` : <span className="text-warning">No logo in the Profile</span>, source: <Source to={profilePath(c, "brand")}>Profile › Brand › Logos</Source> },
          { part: "“Give Us a Call”", when: "Badge label", value: "Give Us a Call", source: <Source>Fixed: the same on every Flying Cow presenter reel</Source> },
          { part: "Phone in the badge", when: spec.badge ?? "", value: phonePicker, source: phoneSource },
        ]
      : [{ part: "Logo and phone badge", when: "During the reel", value: <span className="text-muted-foreground">None: mascot reels leave the picture clear</span>, source: <Source>Fixed for this kind</Source> }]),
    { part: "Colours", when: "Hook, badge, end card", value: <span className="inline-flex items-center gap-1.5"><span className="h-3.5 w-3.5 rounded-sm border" style={{ background: ov.main }} /> {ov.main} <span className="h-3.5 w-3.5 rounded-sm border" style={{ background: ov.accent }} /> {ov.accent}</span>, source: <Source to={profilePath(c, "brand")}>Profile › Brand › Colors</Source> },
    r.words.kind === "mascot"
      ? {
          part: "End card",
          when: `${spec.endCard}, last ${spec.endSeconds} s`,
          value: (
            <span className="grid gap-1.5">
              <span>{[mascot ? `${mascot.name} animation` : "mascot animation", ov.name, "“Contact us today”", ov.website].join(" · ")}</span>
              {phonePicker}
            </span>
          ),
          source: <Source to={profilePath(c, "objects")}>Profile › Reference objects, Business</Source>,
        }
      : {
          part: "End card",
          when: `${spec.endCard}, last ${spec.endSeconds} s`,
          value: [logo ? "logo" : null, ov.tagline && `“${ov.tagline}”`, ov.phone, ov.email, ov.website].filter(Boolean).join(" · "),
          source: <Source to={profilePath(c, "business")}>Profile › Business and Brand</Source>,
        },
  ];

  return (
    <StepBody
      {...p}
      step="finish"
      intro="The layout is fixed by the kind of reel: nothing to place or size. Check each part and where it comes from; change it at its source. A rendering service (Shotstack, per the research) puts it together into one MP4."
      uses={<>the kind and hook text from step 1, video from step 3, voice-over from step 4, and the logo, phone, colours and contact details from the Profile.</>}
    >
      <PreviewLayout
        preview={
          <div className="space-y-2">
            {videoV ? <MockMedia kind="video" version={videoV} label={moment === "hook" ? `Hook: ${REEL_KINDS[r.words.kind].hook.split(", ").slice(1).join(", ")}` : moment === "main" ? "During the reel" : "End card"} seconds={moment === "end" ? undefined : r.video.seconds} overlay={ov} moment={moment} /> : <Placeholder>No video yet.</Placeholder>}
            <div className="flex justify-center gap-1" role="radiogroup" aria-label="Preview moment">
              {(
                [
                  ["hook", "Hook"],
                  ["main", "During"],
                  ["end", "End card"],
                ] as const
              ).map(([k, label]) => (
                <button key={k} type="button" role="radio" aria-checked={moment === k} onClick={() => setMoment(k)} className={cn("h-7 rounded-md border px-2.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring", moment === k ? "border-foreground/60 bg-accent font-medium" : "text-muted-foreground hover:bg-accent/50")}>
                  {label}
                </button>
              ))}
            </div>
            <p className="text-center text-xs tabular-nums text-muted-foreground">
              {total} s · {PIXELS[r.video.resolution] ?? r.video.resolution} · 9:16
            </p>
          </div>
        }
      >
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Part</th>
                <th className="px-3 py-2 font-medium">What it shows</th>
                <th className="px-3 py-2 font-medium">Comes from</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((x) => (
                <tr key={x.part} className="border-t align-top">
                  <td className="px-3 py-2">
                    <span className="block font-medium">{x.part}</span>
                    <span className="block text-xs text-muted-foreground">{x.when}</span>
                  </td>
                  <td className="px-3 py-2">{x.value}</td>
                  <td className="whitespace-nowrap px-3 py-2">{x.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="flex items-start gap-2 rounded-md border border-dashed px-3 py-2 text-[0.8125rem] leading-5 text-muted-foreground">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          From 52 of Flying Cow's posted reels. {REEL_KINDS[r.words.kind].evidence}
        </p>
        {r.video.resolution === "480p" && <Hint className="text-warning">The video is the 480p test. For the real post, remake it at 720p or 1080p in step 3.</Hint>}

        <div className="space-y-3 border-t pt-4">
          <p className="text-sm font-medium">Post caption</p>
          <p className="rounded-md bg-muted/40 px-3 py-2 text-sm">{r.words.caption}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              disabled={!done}
              onClick={() => {
                log(`Would download ${file}: ${PIXELS[r.video.resolution] ?? r.video.resolution}, ${total} s, with the voice-over, hook, logo, phone badge and end card.`);
                toast("In the real app this downloads the reel");
              }}
            >
              <Download aria-hidden /> Download reel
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
          </div>
          <Hint>{done ? "Finished. Download it, then post it and paste the caption in the app you post from." : "Download opens once you accept the finished reel below."}</Hint>
        </div>
      </PreviewLayout>
    </StepBody>
  );
}
