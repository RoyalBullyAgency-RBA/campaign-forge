// PROTOTYPE, throwaway. A client's reels: a list, and one reel as five steps shown one at a time.
// Each step is accepted ("Looks good"), regenerated with a note, or typed by hand. Changing something marks only
// the steps made from it out of date. Every model here is a timer and a placeholder: no API, no credits.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, Copy, Download, Eye, Film, GripVertical, Image as ImageIcon, Loader2, Maximize2, Pause, Play, Plus, RotateCcw, Search, Trash2, Upload, Users, Volume2, VolumeX, ZoomIn, ZoomOut } from "lucide-react";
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
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { AppChrome, AppPicker, ProfileMock, WherePicker, useApp, type Platform, type Where } from "./Platforms";
import { newId, type Client, type Photo } from "./data";
import type { ReelKind } from "./reelData";
import { ClientHeader, useCurrentClient } from "./ClientPages";
import { MentionInput, PromptView } from "./MentionInput";
import {
  startOf,
  type HookLayer,
  DEP_FROM,
  DEP_LABEL,
  IMAGE_MODELS,
  POSTED_RANGE,
  REEL_KINDS,
  DEFAULT_VIDEO_MODEL,
  clipState,
  savedView,
  takeInUse,
  voicesChanged,
  linesSeconds,
  newLine,
  speakersOf,
  shortName,
  spoken,
  newClip,
  reelSeconds,
  STEPS,
  OFFERED_VIDEO_MODELS,
  REEL_PIXELS,
  REEL_SIZE,
  chainedAfterMove,
  staleAfter,
  picksProblem,
  PROMPT_RULES,
  refChoices,
  syncClipRefs,
  framePhotos,
  valuesOf,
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
  NO_CROP,
  NEW_HOOK,
  type Clip,
  type Crop,
  type Prompt,
  type ClipState,
  type Reel,
  type RefPhoto,
  type StartPick,
  type StepKey,
  type VideoModelId,
  type View,
} from "./reelData";
import { fileRef, liveOn, runLive, useLive, type LiveRef, type LiveTake } from "./live";
import { recordReel, trimTransparent, type Plan, type Sub } from "./reelExport";
import { useStore } from "./store";
import { spendTeammateFirst } from "./scenario";
import { Badge, Card, Hint, PageHeader, Section, Tag, timeAgo } from "./ui";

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
  const live = useLive();
  if (live.on && live.ready) return <span className="inline-flex h-5 items-center rounded bg-warning/15 px-1.5 text-[0.6875rem] font-medium text-warning">Real call: spends credits</span>;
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
                <Hint className="mt-1">A reel starts from its words. The cover, the clips and the overlay follow, each one checked before the next.</Hint>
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
                          {reelTitle(savedView(r))}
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
  // Leaving the reel by the sidebar or any link with a draft open asks the same question as going to another step.
  const [leaveTo, setLeaveTo] = useState<string | null>(null);
  const dirty = useRef(false);
  dirty.current = isDirty(r, at);
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (!dirty.current || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank") return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      e.preventDefault();
      e.stopPropagation();
      setLeaveTo(url.pathname + url.search + url.hash);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
  const onward = () => {
    if (pending) setAt(pending);
    if (leaveTo) navigate(leaveTo);
    setPending(null);
    setLeaveTo(null);
  };
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Bumped when something outside a prompt box rewrites its value (Undo changes, "Write it for me"), so the box rebuilds.
  const [epoch, setEpoch] = useState(0);
  const bump = () => setEpoch((n) => n + 1);

  const go = (k: StepKey) => {
    if (k === at) return;
    if (isDirty(r, at)) setPending(k);
    else setAt(k);
  };
  const canSave = acceptCheck(c, r, at).ok;
  // A new step starts at its top.
  // The reel as saved, worked out once per change of the reel, so the small player keeps its place between renders.
  const saved = useMemo(() => savedView(r), [r]);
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
        title={reelTitle(saved)}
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
      <div className="grid items-start gap-6 lg:grid-cols-[14rem_minmax(0,1fr)] xl:gap-8">
        <aside className="min-w-0 space-y-6 lg:sticky lg:top-[calc(var(--sticky-top,0px)+1.5rem)]">
          <StepNav r={r} at={at} go={go} />
          <ReelSoFar c={c} r={saved} at={at} />
        </aside>
        <section ref={top} className="min-w-0 scroll-mt-4 overflow-clip rounded-lg border bg-card text-card-foreground" aria-label="Reel steps">
          {at === "words" && <WordsStep {...props} />}
          {at === "frame" && <StartingFrameStep {...props} />}
          {at === "video" && <VideoStep {...props} />}
          {at === "overlay" && <OverlayStep {...props} />}
          {at === "finish" && <FinishStep {...props} />}
        </section>
      </div>

      <AlertDialog open={pending !== null || leaveTo !== null} onOpenChange={(o) => !o && (setPending(null), setLeaveTo(null))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Unsaved changes in {STEPS[stepIndex(at)].title}</AlertDialogTitle>
            <AlertDialogDescription>
              {canSave ? "Save them before you go, or undo them to put this step back to how it was." : "These changes can't be saved until the step is regenerated with them. Undo them, or stay and regenerate."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Stay here</AlertDialogCancel>
            <Button
              variant="outline"
              onClick={() => {
                discardStep(r.id, at);
                bump();
                onward();
              }}
            >
              Undo changes and go
            </Button>
            {canSave && (
              <AlertDialogAction
                onClick={() => {
                  acceptStep(r.id, at);
                  log(`Would save the ${STEPS[stepIndex(at)].title.toLowerCase()} step.`);
                  onward();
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
  if (k === "finish") return { ok: true };
  if (k === "overlay") {
    const notDone = STEPS.slice(0, 3).filter((x) => viewOf(r, x.key) !== "done");
    if (notDone.length) return { ok: false, why: `${notDone.map((x) => x.title).join(", ")} ${notDone.length === 1 ? "isn't" : "aren't"} done yet.` };
    return { ok: true };
  }
  if (k === "video") {
    const states = r.video.clips.map((x) => clipState(r, x));
    if (states.includes("working")) return { ok: false, why: "Still making a clip." };
    if (states.includes("empty")) return { ok: false, why: "Every clip needs a take." };
    if (states.includes("stale")) return { ok: false, why: "A picture a clip starts or ends on changed. Make the marked clips again." };
    if (states.includes("changed")) return { ok: false, why: "A clip changed since its take. Make it again, or undo the changes." };
    if (r.video.clips.some((x) => picksProblem(r, c, x))) return { ok: false, why: "A clip needs a picture to start or end on." };
    return { ok: true };
  }
  if (s.made === 0) return { ok: false, why: "Nothing made yet." };
  if (staleCauses(r, k).length) return { ok: false, why: "Out of date. Regenerate it first." };
  if (!madeFromCurrent(r, k)) return { ok: false, why: "Changed since it was made. Regenerate to use the change, or undo it." };
  return { ok: true };
}

// ---- The step body: title, out-of-date notice, content, then the bar of actions ----

const MADE_NOUN: Record<StepKey, string> = { words: "", frame: "cover", video: "video", overlay: "overlay was checked", finish: "" };

function StepBody({ c, r, step, go, goNow, bump, children }: StepProps & { step: StepKey; children: ReactNode }) {
  const { acceptStep, discardStep, updateReel, log } = useStore();
  const i = stepIndex(step);
  // Undo puts the step back to what was last saved, and Redo brings the changes back, so nothing is lost by a misclick.
  const undo = () => {
    const before = r;
    discardStep(r.id, step);
    bump();
    toast(`Changes to ${STEPS[i].title} undone`, {
      action: {
        label: "Redo",
        onClick: () => {
          updateReel(r.id, () => before);
          bump();
        },
      },
    });
  };
  const v = viewOf(r, step);
  const causes = staleCauses(r, step);
  const dirty = isDirty(r, step);
  const check = acceptCheck(c, r, step);
  const last = i === STEPS.length - 1;
  const next = STEPS[i + 1]?.key;
  // A save is taken only on top of what you opened. If a teammate saved the step in between, theirs stands and yours
  // is turned down, saying who and when: nothing is overwritten without being seen. It stays turned down until you
  // open theirs. Then your changes can go back on top (Redo), which is a save made knowing what it replaces.
  const { members } = useStore();
  const [refused, setRefused] = useState<{ who: string; at: string } | null>(null);
  const [refusedOpen, setRefusedOpen] = useState(false);
  const openTheirs = () => {
    const before = r;
    const who = refused?.who.split(" ")[0] ?? "your teammate";
    discardStep(r.id, step);
    bump();
    setRefused(null);
    log(`Mock: ${who}'s ${STEPS[i].title} is shown as the last save here. The real app loads what they saved.`);
    toast(`Showing ${STEPS[i].title} as ${who} saved it`, {
      action: {
        label: "Put mine back on top",
        onClick: () => {
          updateReel(r.id, () => before);
          bump();
        },
      },
    });
  };
  const accept = (advance: boolean) => {
    if (refused || spendTeammateFirst()) {
      const mate = members.find((m) => !m.you)?.name ?? "A teammate";
      const at = new Date(Date.now() - 3 * 60_000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).replace(" ", "").toLowerCase();
      if (!refused) {
        setRefused({ who: mate, at });
        log(`Would turn the save down: ${STEPS[i].title} was saved by ${mate} after this tab opened it. The database refuses the late save itself, so no screen can skip the check.`);
      }
      setRefusedOpen(true);
      return;
    }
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
          {step !== "finish" && (
            <Tag tone={v === "stale" ? "warning" : "neutral"} className={cn(v === "done" && "border-primary/40 text-foreground")}>
              {VIEW_LABEL[v]}
            </Tag>
          )}
        </div>
      </div>
      {causes.length > 0 && (
        <div className="mx-4 mt-4 flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-warning sm:mx-6">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <div>
            {causes.map((d) => (
              <p key={d}>
                {DEP_LABEL[d]} changed after this {MADE_NOUN[step]}
                {step === "overlay" ? "" : " was made"}.{" "}
                <button type="button" onClick={() => go(DEP_FROM[d])} className="font-medium underline underline-offset-2">
                  See step {stepIndex(DEP_FROM[d]) + 1}
                </button>
              </p>
            ))}
            <p className="text-[0.8125rem] text-warning/90">{step === "overlay" ? "Check the preview again, then accept it." : "Regenerate it to use the change."}</p>
          </div>
        </div>
      )}
      {refused && (
        <div className="mx-4 mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-warning sm:mx-6">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
          <p className="min-w-0 flex-1">
            {refused.who} saved {STEPS[i].title} at {refused.at}. Yours wasn't saved. You're looking at your own copy.
          </p>
          <Button size="sm" variant="outline" className="border-warning/50 bg-transparent text-warning hover:bg-warning/10 hover:text-warning" onClick={openTheirs}>
            Open {refused.who.split(" ")[0]}'s
          </Button>
        </div>
      )}
      <AlertDialog open={refusedOpen} onOpenChange={setRefusedOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {refused?.who} saved {STEPS[i].title} at {refused?.at}. Yours wasn't saved.
            </AlertDialogTitle>
            <AlertDialogDescription>
              {refused?.who.split(" ")[0]} saved after you opened this step, so theirs stands and nothing of it was changed. Open theirs to carry on. Your changes aren't lost: you can put them back on top once you've seen theirs.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep looking at mine</AlertDialogCancel>
            <AlertDialogAction onClick={openTheirs}>Open {refused?.who.split(" ")[0]}'s</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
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
              <Button size="sm" variant="outline" onClick={undo}>
                Undo changes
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
              <Check aria-hidden /> <>Looks good <ArrowRight aria-hidden /> Next</>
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

type Overlay = { hookLayer: HookLayer; hookSeconds: number; showHook: boolean; showLogo: boolean; showBadge: boolean; subtitle: string | null; kind: ReelKind; mascot: string | null; hook: string; logo: string | null; logoLight: string | null; logoDark: string | null; phone: string | null; main: string; accent: string; tagline: string; email: string; website: string; name: string };
type Moment = "hook" | "main" | "end";

const overlayOf = (c: Client, r: Reel): Overlay => ({
  hookLayer: r.cover.hook,
  hookSeconds: r.overlay.hookSeconds,
  showHook: r.overlay.hook,
  showLogo: r.overlay.logo,
  showBadge: r.overlay.badge,
  subtitle: r.overlay.subtitles ? (r.video.clips.flatMap((k) => spoken(k))[0]?.words.trim() ?? null) : null,
  kind: r.words.kind,
  mascot: mascotOf(c)?.name ?? null,
  hook: r.words.hook.trim() || r.words.topic.trim(),
  logo: c.brand.logos[0] ? c.brand.logos[0].label ?? c.brand.logos[0].value : null,
  // Which file goes where: the light-background logo on the white chip, the dark one on the end card.
  logoLight: (c.brand.logos.find((l) => /light/i.test(l.label ?? "")) ?? c.brand.logos[0])?.previewUrl ?? null,
  logoDark: (c.brand.logos.find((l) => /dark/i.test(l.label ?? "")) ?? c.brand.logos[0])?.previewUrl ?? null,
  phone: c.business.phones[0]?.value ?? null,
  main: c.brand.colors[0]?.value ?? "#1E3A8A",
  accent: c.brand.colors[1]?.value ?? "#F59E0B",
  tagline: "",
  email: c.business.emails[0]?.value ?? "",
  website: c.business.websites[0]?.value ?? "",
  name: c.business.nameInContent[0]?.value ?? c.name,
});

// Every made take shows one of three real 8 s clips of Dale from the 3 Dec feasibility run (Kling/Wan through our own
// pipeline), so previews look like what comes back: real footage, its first and last frames, and sound.
const TAKE_DIR = "/v2-seed/riverside/takes";
type Take = { video: string; first: string; last: string };
const takeOf = (clipIndex: number, take: number): Take => {
  const n = ((clipIndex + Math.max(take, 1) - 1) % 3) + 1;
  return { video: `${TAKE_DIR}/take-${n}.mp4`, first: `${TAKE_DIR}/take-${n}-first.jpg`, last: `${TAKE_DIR}/take-${n}-last.jpg` };
};
// A generated cover shows the start frame Leonardo made in that run.
const GENERATED_COVER = `${TAKE_DIR}/cover-generated.jpg`;
// With real calls on, a generated picture (by its number) and a take have real files; otherwise the samples above.
const coverSrc = (r: Reel, n: number) => r.cover.generatedUrls?.[n] ?? GENERATED_COVER;
const takeFor = (r: Reel, clipIndex: number, take: number): Take => r.video.clips[clipIndex]?.liveTakes?.[take] ?? takeOf(clipIndex, take);

function Frame916({ children, className, label }: { children?: ReactNode; className?: string; label: string }) {
  return (
    <figure aria-label={label} className={cn("relative mx-auto aspect-[9/16] w-full select-none overflow-hidden rounded-xl border bg-muted/40 shadow-sm [container-type:inline-size]", className)}>
      {children}
    </figure>
  );
}

function MockMedia({ kind, version, label, seconds, overlay, moment = "main", className, take, big }: { kind: "frame" | "video"; version: number; label: string; seconds?: number; overlay?: Overlay; moment?: Moment; className?: string; take?: Take; big?: boolean }) {
  const h = (version * 47 + 200) % 360;
  if (overlay && moment === "end" && overlay.kind === "mascot")
    return (
      <Frame916 label={`${label}, mascot end card`} className={className}>
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-[4cqw] p-[7cqw] text-center text-white" style={{ background: `linear-gradient(180deg, #7dd3fc, ${overlay.main})` }}>
          <span className="text-[7cqw] font-extrabold uppercase leading-tight">{overlay.name}</span>
          <span className="flex h-[32cqw] w-[32cqw] items-center justify-center rounded-full border-2 border-dashed border-white/70 text-[3.8cqw] leading-tight">
            {overlay.mascot ?? "Mascot"}
            <br />
            animated
          </span>
          <span className="rounded px-[3cqw] py-[1.5cqw] text-[4.2cqw] font-bold" style={{ background: overlay.accent }}>
            Contact us today
          </span>
          {overlay.phone && <span className="text-[6cqw] font-bold tabular-nums">{overlay.phone}</span>}
          <span className="text-[3.8cqw] opacity-90">{overlay.website}</span>
        </div>
      </Frame916>
    );
  if (overlay && moment === "end")
    return (
      <Frame916 label={`${label}, end card`} className={className}>
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-[4cqw] p-[7cqw] text-center" style={{ background: overlay.main, color: "white" }}>
          {overlay.logoDark ? (
            <img src={overlay.logoDark} alt={`${overlay.name} logo`} className="h-[45cqw] w-[45cqw] rounded-md object-contain" />
          ) : (
            <span className="rounded-md bg-white/95 px-[4cqw] py-[2cqw] text-[5cqw] font-bold" style={{ color: overlay.main }}>
              {overlay.logo ? `${overlay.name} logo` : overlay.name}
            </span>
          )}
          {overlay.tagline && <span className="text-[4.5cqw] font-medium italic leading-snug">{overlay.tagline}</span>}
          {overlay.phone && <span className="text-[7cqw] font-bold tabular-nums" style={{ color: overlay.accent }}>{overlay.phone}</span>}
          <span className="text-[3.8cqw] leading-snug opacity-90">
            {overlay.email}
            <br />
            {overlay.website}
          </span>
        </div>
      </Frame916>
    );
  return (
    <Frame916 label={label} className={className}>
      {take && kind === "video" ? (
        <TakeVideo take={take} moment={moment} big={big} />
      ) : kind === "frame" ? (
        <img src={GENERATED_COVER} alt="" draggable={false} className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <>
          <div className="absolute inset-0" style={{ background: `linear-gradient(165deg, hsl(${h} 22% 34%), hsl(${(h + 50) % 360} 18% 14%) 72%)` }} />
          <div className="absolute inset-0 flex items-center justify-center text-white/60" aria-hidden>
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-black/40">
              <Play className="h-6 w-6" />
            </span>
          </div>
        </>
      )}
      {seconds !== undefined && <span className="absolute left-[3cqw] top-[3cqw] rounded bg-black/55 px-[1.8cqw] py-[0.6cqw] text-[3.4cqw] tabular-nums text-white">0:{String(seconds).padStart(2, "0")}</span>}
      {overlay && moment === "hook" && overlay.showHook && <HookOnTop ov={overlay} />}
      {overlay && moment === "main" && overlay.kind === "presenter" && overlay.showLogo && overlay.logo && <span className="absolute right-[3cqw] top-[3cqw] overflow-hidden rounded bg-white/90 p-[1cqw] text-[3.4cqw] font-bold" style={{ color: overlay.main }}>{overlay.logoLight ? <img src={overlay.logoLight} alt="Logo" className="h-[13cqw] w-[13cqw] object-contain" /> : "LOGO"}</span>}
      {overlay && moment === "main" && overlay.kind === "presenter" && overlay.showBadge && overlay.phone && (
        <span className="absolute bottom-[16%] right-[3cqw] rounded-[1.5cqw] px-[3cqw] py-[1.5cqw] text-right text-[3.4cqw] font-bold leading-tight tabular-nums text-white" style={{ background: overlay.accent }}>
          Give Us a Call
          <br />
          {overlay.phone}
        </span>
      )}
      {overlay && moment === "main" && overlay.subtitle && (
        <span className="absolute inset-x-[8cqw] bottom-[27%] text-center">
          <span className="rounded-[1cqw] bg-black/70 px-[2cqw] py-[0.8cqw] text-[4.4cqw] font-semibold leading-snug text-white [box-decoration-break:clone]">{overlay.subtitle}</span>
        </span>
      )}
      <figcaption className="absolute inset-x-0 bottom-0 truncate bg-black/55 px-[3cqw] py-[1.2cqw] text-[3.6cqw] text-white/90">{label}</figcaption>
    </Frame916>
  );
}

// A real take playing under the overlay. Small previews play muted on a loop; the large view plays with sound.
// "Start" holds the first frame, so what's shown matches the first seconds.
function TakeVideo({ take, moment, big }: { take: Take; moment: Moment; big?: boolean }) {
  const still = moment === "hook";
  return (
    <video
      key={`${take.video}-${still}-${big}`}
      src={take.video}
      poster={take.first}
      muted={!big}
      autoPlay={!still}
      loop
      playsInline
      preload="metadata"
      onClick={big ? (e) => (e.currentTarget.paused ? e.currentTarget.play() : e.currentTarget.pause()) : undefined}
      className="absolute inset-0 h-full w-full object-cover"
    />
  );
}

// ---- The whole reel, played start to end: every clip in order, the overlay at its times, then the end card ----

// Each take's real length, read from its file once and shared by every player and the download.
const durations = new Map<string, number>();
const durationSubs = new Set<() => void>();
function useDurations(urls: string[]) {
  const [, bump] = useState(0);
  const key = urls.join("|");
  useEffect(() => {
    const f = () => bump((n) => n + 1);
    durationSubs.add(f);
    for (const u of key.split("|").filter(Boolean)) {
      if (durations.has(u)) continue;
      durations.set(u, NaN);
      const v = document.createElement("video");
      v.preload = "metadata";
      v.onloadedmetadata = () => {
        durations.set(u, v.duration);
        durationSubs.forEach((g) => g());
      };
      v.src = u;
    }
    return () => void durationSubs.delete(f);
  }, [key]);
}

type Seg = { take: Take; at: number; dur: number };
// When each part is on screen, in seconds from the reel's start. hookTo: when the hook goes (the Start moment ends).
type Timeline = { segs: Seg[]; clipsEnd: number; endSec: number; total: number; hookTo: number; logoFrom: number; badgeFrom: number; subs: Sub[] };

function useTimeline(c: Client, r: Reel, bare?: boolean): Timeline {
  const takes = r.video.clips.map((k, i) => takeFor(r, i, takeInUse(k) || 1));
  useDurations(takes.map((x) => x.video));
  let at = 0;
  const subs: Sub[] = [];
  const segs = r.video.clips.map((k, i) => {
    const d = durations.get(takes[i].video);
    const dur = d && Number.isFinite(d) ? d : k.seconds;
    // Subtitles: each line a few words at a time, spread over the clip by word count.
    const lines = spoken(k).map((l) => l.words.trim().split(/\s+/).filter(Boolean));
    const n = lines.reduce((a, l) => a + l.length, 0);
    let w = 0;
    for (const l of lines)
      for (let j = 0; j < l.length; j += 6) {
        const take = l.slice(j, j + 6);
        subs.push({ from: at + 0.2 + (w / n) * (dur - 0.4), to: at + 0.2 + ((w + take.length) / n) * (dur - 0.4), text: take.join(" ") });
        w += take.length;
      }
    const s = { take: takes[i], at, dur };
    at += dur;
    return s;
  });
  const clipsEnd = at;
  const endSec = !bare && r.overlay.endCard ? REEL_KINDS[r.words.kind].endSeconds : 0;
  const hookTo = r.overlay.hook ? Math.min(r.overlay.hookSeconds, clipsEnd) : 0.5;
  const logoFrom = r.overlay.hook ? hookTo : 0;
  const saidAt = numberSaidIn(c, r);
  return { segs, clipsEnd, endSec, total: clipsEnd + endSec, hookTo, logoFrom, badgeFrom: saidAt >= 0 ? (segs[saidAt]?.at ?? logoFrom) : logoFrom, subs: r.overlay.subtitles && !bare ? subs : [] };
}

const momentAt = (tl: Timeline, x: number): Moment => (tl.endSec && x >= tl.clipsEnd ? "end" : x < tl.hookTo ? "hook" : "main");
const momentStart = (tl: Timeline, m: Moment) => (m === "hook" ? 0 : m === "main" ? Math.min(tl.hookTo + 0.05, Math.max(0, tl.clipsEnd - 0.1)) : tl.clipsEnd);
const clock = (n: number) => `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, "0")}`;

// What code lays on top of the clips at time t, or the end card.
function OverlayAt({ ov, tl, t }: { ov: Overlay; tl: Timeline; t: number }) {
  if (tl.endSec && t >= tl.clipsEnd) return <MockMedia kind="video" version={0} label="End card" overlay={ov} moment="end" className="absolute inset-0 rounded-none border-0 shadow-none" />;
  const sub = tl.subs.find((s) => t >= s.from && t < s.to);
  const presenter = ov.kind === "presenter";
  return (
    <>
      {t < tl.hookTo && <HookOnTop ov={ov} />}
      {presenter && ov.showLogo && ov.logo && t >= tl.logoFrom && (
        <span className="pointer-events-none absolute right-[3cqw] top-[3cqw] overflow-hidden rounded bg-white/90 p-[1cqw] text-[3.4cqw] font-bold" style={{ color: ov.main }}>
          {ov.logoLight ? <img src={ov.logoLight} alt="Logo" className="h-[13cqw] w-[13cqw] object-contain" /> : "LOGO"}
        </span>
      )}
      {presenter && ov.showBadge && ov.phone && t >= tl.badgeFrom && (
        <span className="pointer-events-none absolute bottom-[16%] right-[3cqw] rounded-[1.5cqw] px-[3cqw] py-[1.5cqw] text-right text-[3.4cqw] font-bold leading-tight tabular-nums text-white" style={{ background: ov.accent }}>
          Give Us a Call
          <br />
          {ov.phone}
        </span>
      )}
      {sub && (
        <span className="pointer-events-none absolute inset-x-[8cqw] bottom-[27%] text-center">
          <span className="rounded-[1cqw] bg-black/70 px-[2cqw] py-[0.8cqw] text-[4.4cqw] font-semibold leading-snug text-white [box-decoration-break:clone]">{sub.text}</span>
        </span>
      )}
    </>
  );
}

type PlayerProps = { c: Client; r: Reel; app?: Platform | null; moment?: Moment; setMoment?: (m: Moment) => void; startAt?: number; autoPlay?: boolean; compact?: boolean; bare?: boolean; onEnlarge?: (t: number) => void };

// Plays the whole reel once, start to end, and stops (play again from the button). Click the picture to pause.
// The strip under it shows every part in order; click or drag it to go anywhere.
function ReelPlayer({ c, r, app = null, moment, setMoment, startAt = 0, autoPlay, compact, bare, onEnlarge }: PlayerProps) {
  const tl = useTimeline(c, r, bare);
  const ov = overlayOf(c, r);
  const tlRef = useRef(tl);
  tlRef.current = tl;
  const vids = useRef<(HTMLVideoElement | null)[]>([]);
  const music = useRef<HTMLAudioElement>(null);
  const [t, setT] = useState(startAt);
  const tRef = useRef(startAt);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(!!compact);
  const lastSeg = useRef(-2);
  const segAt = (x: number) => (x >= tlRef.current.clipsEnd ? -1 : tlRef.current.segs.findIndex((s) => x < s.at + s.dur));
  const mu = r.overlay.music?.url ? r.overlay.music : null;

  const syncMusic = (x: number, play: boolean) => {
    const m = music.current;
    if (!m || !mu) return;
    const T = tlRef.current;
    const left = Math.min(T.total, mu.seconds) - x;
    if (left <= 0) return m.pause();
    if (Math.abs(m.currentTime - x) > 0.3) m.currentTime = x;
    m.volume = 0.25 * Math.max(0, Math.min(1, left / 2));
    if (play && m.paused) void m.play().catch(() => undefined);
    if (!play) m.pause();
  };
  // Put every clip where time x says, without playing.
  const place = (x: number) => {
    const T = tlRef.current;
    const i = segAt(x);
    const shown = i >= 0 ? i : T.endSec ? -1 : T.segs.length - 1;
    vids.current.forEach((v, j) => {
      if (!v) return;
      v.pause();
      if (j === shown) v.currentTime = Math.min(x - T.segs[j].at, T.segs[j].dur - 0.05);
    });
    lastSeg.current = i;
    syncMusic(x, false);
  };
  const seek = (x: number) => {
    const y = clampTo(x, 0, tlRef.current.total);
    tRef.current = y;
    setT(y);
    place(y);
  };

  useEffect(() => {
    if (!playing) return;
    if (tRef.current >= tlRef.current.total - 0.05) seek(0);
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const T = tlRef.current;
      const dt = (now - last) / 1000;
      last = now;
      let x = tRef.current;
      const i = segAt(x);
      if (i >= 0) {
        const s = T.segs[i];
        const v = vids.current[i];
        if (i !== lastSeg.current) {
          lastSeg.current = i;
          vids.current.forEach((w, j) => j !== i && w?.pause());
          if (v) v.currentTime = Math.max(0, x - s.at);
        }
        if (!v) x += dt;
        else {
          if (v.paused && !v.ended) void v.play().catch(() => undefined);
          x = v.ended || v.currentTime >= s.dur - 0.03 ? s.at + s.dur : Math.max(x, s.at + v.currentTime);
        }
      } else {
        if (lastSeg.current !== -1) vids.current.forEach((w) => w?.pause());
        lastSeg.current = -1;
        x += dt;
      }
      syncMusic(x, true);
      if (x >= T.total) {
        tRef.current = T.total;
        setT(T.total);
        setPlaying(false);
        return;
      }
      tRef.current = x;
      setT(x);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      vids.current.forEach((w) => w?.pause());
      music.current?.pause();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  useEffect(() => {
    if (startAt) seek(startAt);
    if (autoPlay) setPlaying(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The Start / Throughout / End card buttons jump there; playing past a boundary moves the buttons along.
  const now = momentAt(tl, t);
  const told = useRef<Moment | undefined>(moment);
  useEffect(() => {
    if (now !== told.current) {
      told.current = now;
      setMoment?.(now);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now]);
  useEffect(() => {
    if (moment && moment !== momentAt(tlRef.current, tRef.current)) {
      told.current = moment;
      seek(momentStart(tlRef.current, moment));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moment]);

  const i = segAt(t);
  const shown = i >= 0 ? i : tl.endSec ? -1 : tl.segs.length - 1;
  const ended = t >= tl.total - 0.05;
  const toggle = () => setPlaying((p) => !p);
  const pct = (x: number) => `${(x / Math.max(tl.total, 0.001)) * 100}%`;
  const strip = useRef<HTMLDivElement>(null);
  const scrub = useRef(false);
  const seekAtPointer = (clientX: number) => {
    const b = strip.current?.getBoundingClientRect();
    if (b) seek(((clientX - b.left) / b.width) * tl.total);
  };

  return (
    <div className="space-y-1.5">
      <figure
        aria-label={`The reel, ${clock(t)} of ${clock(tl.total)}`}
        onClick={toggle}
        className="relative mx-auto aspect-[9/16] w-full cursor-pointer select-none overflow-hidden rounded-xl border bg-black shadow-sm [container-type:inline-size]"
      >
        {tl.segs.map((s, j) => (
          <video
            key={`${j}-${s.take.video}`}
            ref={(el) => (vids.current[j] = el)}
            src={s.take.video}
            poster={j === 0 ? s.take.first : undefined}
            muted={muted}
            playsInline
            preload={compact ? "metadata" : "auto"}
            className={cn("pointer-events-none absolute inset-0 h-full w-full object-cover", j === shown ? "opacity-100" : "opacity-0")}
          />
        ))}
        {!bare && <OverlayAt ov={ov} tl={tl} t={t} />}
        {app && <AppChrome app={app} name={ov.name} caption={r.words.caption || ov.hook} />}
        {!playing && (
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span className="flex h-[15cqw] w-[15cqw] items-center justify-center rounded-full bg-black/55 text-white">{ended ? <RotateCcw className="h-[7cqw] w-[7cqw]" /> : <Play className="h-[7cqw] w-[7cqw]" />}</span>
          </span>
        )}
        {mu && <audio ref={music} src={mu.url} muted={muted} preload="auto" />}
      </figure>
      <div className="flex items-center gap-1">
        <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0" aria-label={playing ? "Pause" : ended ? "Play again from the start" : "Play"} onClick={toggle}>
          {playing ? <Pause aria-hidden /> : ended ? <RotateCcw aria-hidden /> : <Play aria-hidden />}
        </Button>
        <span className="text-xs tabular-nums text-muted-foreground">
          {clock(t)} / {clock(tl.total)}
        </span>
        <span className="ml-auto flex">
          <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={muted ? "Sound on" : "Sound off"} onClick={() => setMuted((m) => !m)}>
            {muted ? <VolumeX aria-hidden /> : <Volume2 aria-hidden />}
          </Button>
          {onEnlarge && (
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7"
              aria-label="See it larger"
              onClick={() => {
                setPlaying(false);
                onEnlarge(tRef.current);
              }}
            >
              <Maximize2 aria-hidden />
            </Button>
          )}
        </span>
      </div>
      {/* Every part of the reel in order, to scale. The bar above the clips is how long the hook stays. */}
      <div
        ref={strip}
        role="slider"
        tabIndex={0}
        aria-label="Where in the reel"
        aria-valuemin={0}
        aria-valuemax={Math.round(tl.total)}
        aria-valuenow={Math.round(t)}
        aria-valuetext={`${clock(t)} of ${clock(tl.total)}, ${now === "hook" ? "start" : now === "main" ? `clip ${i + 1}` : "end card"}`}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          scrub.current = true;
          seekAtPointer(e.clientX);
        }}
        onPointerMove={(e) => scrub.current && seekAtPointer(e.clientX)}
        onPointerUp={() => (scrub.current = false)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            e.preventDefault();
            seek(tRef.current + (e.key === "ArrowLeft" ? -1 : 1));
          } else if (e.key === " ") {
            e.preventDefault();
            toggle();
          }
        }}
        className={cn("relative cursor-pointer touch-none select-none rounded outline-none focus-visible:ring-2 focus-visible:ring-ring", compact ? "h-3" : "h-7")}
      >
        {r.overlay.hook && !bare && <span className="absolute left-0 top-0 h-[3px] rounded-full bg-amber-400" style={{ width: pct(tl.hookTo) }} title="Hook" />}
        {tl.segs.map((s, j) => (
          <span key={j} className={cn("absolute bottom-0 flex items-center justify-center overflow-hidden rounded-sm text-[0.625rem] font-medium text-foreground/70", compact ? "top-[3px]" : "top-[5px]", j % 2 ? "bg-muted-foreground/25" : "bg-muted-foreground/40")} style={{ left: `calc(${pct(s.at)} + 1px)`, width: `calc(${pct(s.dur)} - 2px)` }}>
            {!compact && `Clip ${j + 1}`}
          </span>
        ))}
        {tl.endSec > 0 && (
          <span className={cn("absolute bottom-0 flex items-center justify-center overflow-hidden rounded-sm text-[0.625rem] font-medium text-white", compact ? "top-[3px]" : "top-[5px]")} style={{ left: `calc(${pct(tl.clipsEnd)} + 1px)`, width: `calc(${pct(tl.endSec)} - 1px)`, background: ov.main }}>
            {!compact && "End"}
          </span>
        )}
        <span className="pointer-events-none absolute -bottom-0.5 -top-0.5 w-0.5 -translate-x-1/2 rounded-full bg-foreground" style={{ left: pct(t) }} />
      </div>
    </div>
  );
}

// The reel as one timed plan, for the download: the same parts at the same times as the player.
async function planOf(c: Client, r: Reel, tl: Timeline): Promise<Plan> {
  const ov = overlayOf(c, r);
  const h = r.cover.hook;
  const url = hookImageUrl(h);
  const img = url ? await trimTransparent(url) : null;
  const presenter = ov.kind === "presenter";
  return {
    clips: tl.segs.map((s) => ({ url: s.take.video, at: s.at, dur: s.dur })),
    clipsEnd: tl.clipsEnd,
    total: tl.total,
    hook: ov.showHook && presenter && (img || (h.source === "generate" && h.current && ov.hook)) ? { to: tl.hookTo, img, text: ov.hook, pos: h.pos, size: hookSize(h) } : null,
    logo: presenter && ov.showLogo && ov.logoLight ? { url: ov.logoLight, from: tl.logoFrom } : null,
    badge: presenter && ov.showBadge && ov.phone ? { from: tl.badgeFrom, phone: ov.phone, bg: ov.accent } : null,
    subs: tl.subs,
    end: tl.endSec ? { bg: ov.main, accent: ov.accent, logo: ov.logoDark, name: ov.name, tagline: ov.tagline, phone: ov.phone, email: ov.email, website: ov.website } : null,
    music: r.overlay.music?.url ? { url: r.overlay.music.url, seconds: r.overlay.music.seconds } : null,
  };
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
    <div className="grid max-w-[80rem] gap-6 md:grid-cols-[minmax(12rem,16rem)_minmax(0,1fr)] 2xl:grid-cols-[22rem_minmax(0,1fr)]">
      <div className="mx-auto w-full max-w-[16rem] md:sticky md:top-[calc(var(--sticky-top,0px)+1.5rem)] md:self-start 2xl:max-w-[22rem] [@media(max-height:860px)]:max-w-[13.5rem]">{preview}</div>
      <div className="min-w-0 space-y-5">{children}</div>
    </div>
  );
}

// ---- The reel's status: one 9:16 preview that fills in as steps complete ----

function ReelSoFar({ c, r, at }: { c: Client; r: Reel; at: StepKey }) {
  const s = r.steps;
  const frameV = s.frame.accepted?.made ?? 0;
  const videoV = s.video.accepted?.made ?? 0;
  const withOverlay = videoV > 0 && (at === "overlay" || at === "finish" || !!s.overlay.accepted);
  const status = withOverlay ? "Clips with the overlay on top" : videoV ? `${r.video.clips.length} clips, no overlay yet` : frameV ? "The cover, no video yet" : "Nothing to see yet";
  return (
    <div className="hidden lg:block" aria-label="The reel so far">
      <p className="mb-2 px-2.5 text-xs font-medium text-muted-foreground">The reel so far</p>
      <div className="max-w-[11rem] px-2.5">
        {videoV ? (
          <>
            <ReelPlayer c={c} r={r} compact bare={!withOverlay} />
            <p className="mt-1 text-[0.6875rem] text-muted-foreground">{status}</p>
          </>
        ) : frameV && coverStill(c, r).src ? (
          <Frame916 label={status}>
            <CroppedImg src={coverStill(c, r).src!} crop={r.cover.crop} />
            <figcaption className="absolute inset-x-0 bottom-0 truncate bg-black/55 px-2 py-1 text-[0.6875rem] text-white/90">{status}</figcaption>
          </Frame916>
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
        <Field id="w-topic" label="Title" where="Only names the reel in this app. Not in the video.">
          <Input id="w-topic" className="h-9" value={w.topic} placeholder="What a roof cricket does" onChange={(e) => set({ topic: e.target.value })} />
        </Field>
        <Field id="w-hook" label="Hook" where="On the cover, so it's the first thing people see. Its look is made in Cover; how long it stays, in Overlay." extra={`${w.hook.length} characters`}>
          <Input id="w-hook" className="h-9" value={w.hook} placeholder="Does this roof look brand new to you?" onChange={(e) => set({ hook: e.target.value })} />
        </Field>
        <Field id="w-caption" label="Post caption" where="Not in the video. You paste it under the reel when you post it; Finish has a Copy button." extra={`${w.caption.length} characters`}>
          <Textarea id="w-caption" rows={3} value={w.caption} placeholder="Free inspection in Springfield. Comment ROOF and we'll DM you. #RoofRepair" onChange={(e) => set({ caption: e.target.value })} />
        </Field>
      </div>
    </StepBody>
  );
}

// ---- Shared: images used as they are, small stills, and reference photos ----

const clampTo = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

// An image placed in a 9:16 frame the way its crop says.
function CroppedImg({ src, crop }: { src: string; crop: Crop }) {
  return (
    <img
      src={src}
      alt=""
      draggable={false}
      className="pointer-events-none absolute inset-0 h-full w-full select-none object-cover"
      style={{ objectPosition: `${crop.x}% ${crop.y}%`, transform: `scale(${crop.zoom})`, transformOrigin: `${crop.x}% ${crop.y}%` }}
    />
  );
}

// A small 9:16 still: an image, a stand-in for a frame of a video, or an empty dashed slot.
type StillProps = { src?: string; crop?: Crop; mock?: number; empty?: ReactNode };
// A made take's own frame, as a still.
function Still({ src, crop = NO_CROP, mock, empty, className }: StillProps & { className?: string }) {
  if (src)
    return (
      <span className={cn("relative block aspect-[9/16] w-full overflow-hidden rounded-md border bg-muted", className)}>
        <CroppedImg src={src} crop={crop} />
      </span>
    );
  if (mock !== undefined) {
    const h = (mock * 47 + 200) % 360;
    return <span className={cn("relative block aspect-[9/16] w-full overflow-hidden rounded-md border", className)} style={{ background: `linear-gradient(165deg, hsl(${h} 22% 34%), hsl(${(h + 50) % 360} 18% 14%) 72%)` }} />;
  }
  return <span className={cn("flex aspect-[9/16] w-full items-center justify-center rounded-md border border-dashed px-1.5 text-center text-[0.6875rem] leading-tight text-muted-foreground", className)}>{empty}</span>;
}

// The cover as a still, wherever it's shown.
function coverStill(c: Client, r: Reel): StillProps & { name: string } {
  const cv = r.cover;
  if (cv.source === "image") {
    const x = framePhotos(r, c).find((p) => p.photo.id === cv.imageId);
    if (!x) return { name: "No picture yet", empty: "No picture yet" };
    return x.photo.previewUrl ? { src: x.photo.previewUrl, crop: cv.crop, name: x.photo.name } : { mock: 7, name: x.photo.name };
  }
  const v = cv.generated ?? 0;
  return v ? { src: coverSrc(r, v), crop: cv.crop, name: `Generated, v${v}` } : { name: "No picture yet", empty: "No picture yet" };
}

// Every photo that can be used as it is: the Profile's people and objects, then this reel's uploads. A search, a
// "whose" filter and a grid that scrolls inside a fixed height, so a Profile with a thousand photos stays usable.
function PhotoPicker({ c, r, value, onPick, label, height = "h-[18rem]", exclude = [] }: { c: Client; r: Reel; value: string | null; onPick: (id: string, upload?: Photo) => void; label: string; height?: string; exclude?: string[] }) {
  const { log } = useStore();
  const [q, setQ] = useState("");
  const [who, setWho] = useState("all");
  const all = framePhotos(r, c).filter((x) => !exclude.includes(x.photo.id));
  const owners = [...new Set(all.map((x) => x.owner))];
  const words = q.trim().toLowerCase();
  const shown = all.filter((x) => (who === "all" || x.owner === who) && (!words || `${x.photo.name} ${x.owner}`.toLowerCase().includes(words)));
  const upload = (file: File) => {
    const ph = { id: newId("ph"), name: file.name, previewUrl: URL.createObjectURL(file) };
    log(`Would upload ${file.name} to this reel's storage. No image model, no credits.`);
    onPick(ph.id, ph);
  };
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-3 gap-2">
        <div className="relative min-w-0">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input type="search" aria-label={`Search: ${label}`} placeholder="Search" className="h-8 w-full pl-8" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <Select value={who} onValueChange={setWho}>
          <SelectTrigger aria-label="Whose photos" className="h-8 w-full min-w-0">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All ({all.length})</SelectItem>
            {owners.map((o) => (
              <SelectItem key={o} value={o}>
                {o} ({all.filter((x) => x.owner === o).length})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <label className="inline-flex h-8 min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-md border px-2.5 text-sm font-medium hover:bg-accent/60 focus-within:ring-2 focus-within:ring-ring">
          <Upload className="h-3.5 w-3.5 shrink-0" aria-hidden /> Upload
          <input type="file" accept="image/*" className="sr-only" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
        </label>
      </div>
      <div className={cn("overflow-y-auto rounded-md border bg-background/40 p-2", height)}>
        {shown.length === 0 ? (
          <p className="px-2 py-6 text-center text-sm text-muted-foreground">No photos match.</p>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(5.25rem,1fr))] gap-2" role="radiogroup" aria-label={label}>
            {shown.map((x) => {
              const on = x.photo.id === value;
              return (
                <button
                  key={x.photo.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  title={`${x.photo.name} (${x.owner})`}
                  onClick={() => onPick(x.photo.id)}
                  className={cn("min-w-0 overflow-hidden rounded-md border text-left outline-none focus-visible:ring-2 focus-visible:ring-ring", on ? "border-foreground ring-1 ring-foreground" : "hover:border-foreground/40")}
                >
                  <span className="relative flex aspect-square items-center justify-center bg-muted">
                    {x.photo.previewUrl ? <img src={x.photo.previewUrl} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" /> : <ImageIcon className="h-5 w-5 text-muted-foreground" aria-hidden />}
                    {on && (
                      <span className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-foreground text-background">
                        <Check className="h-3 w-3" strokeWidth={3} aria-hidden />
                      </span>
                    )}
                  </span>
                  <span className="block truncate px-1.5 py-1 text-[0.6875rem] text-muted-foreground">{x.owner}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// The photos a prompt sends so the model knows what someone or something looks like. Ticked from the @mentions,
// grouped by whose they are; click one to send it or leave it out, up to the model's limit.
function RefStrip({ photos, checked, limit, busy, onToggle, onAdd }: { photos: RefPhoto[]; checked: string[]; limit: number; busy: boolean; onToggle: (id: string) => void; onAdd: () => void }) {
  const sent = photos.filter((x) => checked.includes(x.photo.id)).length;
  const unsent = photos.length - sent;
  const full = sent >= limit;
  const owners = [...new Set(photos.map((x) => x.owner))];
  return (
    <div className="space-y-2.5 rounded-md border border-dashed p-3">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="inline-flex items-center gap-1.5 rounded bg-muted px-1.5 py-0.5 text-[0.6875rem] font-semibold uppercase tracking-wide text-muted-foreground">
          <Users className="h-3 w-3" aria-hidden /> Reference photos
        </span>
        <span className={cn("text-xs font-medium tabular-nums", full ? "text-foreground" : "text-muted-foreground")}>
          {sent} of {limit} sent
        </span>
        <span className="text-xs text-muted-foreground">What someone or something looks like. Not a frame of the video.</span>
      </div>
      {photos.length > 0 && (
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {owners.map((o) => (
            <div key={o} className="min-w-0 space-y-1">
              <p className="truncate text-[0.6875rem] text-muted-foreground">{o}</p>
              <div className="flex flex-wrap gap-1.5">
                {photos
                  .filter((x) => x.owner === o)
                  .map((x) => {
                    const on = checked.includes(x.photo.id);
                    const disabled = busy || (!on && full);
                    return (
                      <button
                        key={x.photo.id}
                        type="button"
                        role="checkbox"
                        aria-checked={on}
                        aria-label={`${x.photo.name}, ${o}`}
                        disabled={disabled}
                        onClick={() => onToggle(x.photo.id)}
                        title={`${x.photo.name}: ${on ? "sent. Click to leave it out." : full ? "not sent. No slot free." : "not sent. Click to send it."}`}
                        className={cn("relative h-12 w-12 overflow-hidden rounded-md border bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed", on ? "border-foreground/60" : "border-dashed opacity-40 grayscale hover:opacity-75")}
                      >
                        {x.photo.previewUrl ? <img src={x.photo.previewUrl} alt="" className="absolute inset-0 h-full w-full object-cover" /> : <ImageIcon className="m-auto h-4 w-4 text-muted-foreground" aria-hidden />}
                        {on && (
                          <span className="absolute bottom-0.5 right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-foreground text-background">
                            <Check className="h-2.5 w-2.5" strokeWidth={3.5} aria-hidden />
                          </span>
                        )}
                      </button>
                    );
                  })}
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="ghost" className="h-7 px-2" disabled={busy || full} onClick={onAdd} title={full ? `${sent} of ${limit} used` : undefined}>
          <Plus aria-hidden /> Add a photo
        </Button>
        <Hint>{photos.length === 0 ? "Or type @ above to send someone's photos." : unsent > 0 ? `${unsent} not sent. Click a photo to send it or leave it out.` : "Click a photo to leave it out."}</Hint>
      </div>
    </div>
  );
}

// Two or three choices side by side, one picked.
function Choice<T extends string>({ label, value, options, onChange, disabled }: { label: string; value: T; options: { key: T; text: string }[]; onChange: (v: T) => void; disabled?: boolean }) {
  return (
    <div className="inline-flex flex-wrap rounded-md border p-0.5" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          role="radio"
          aria-checked={value === o.key}
          disabled={disabled}
          onClick={() => onChange(o.key)}
          className={cn("h-8 rounded px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring", value === o.key ? "bg-accent font-medium" : "text-muted-foreground hover:text-foreground")}
        >
          {o.text}
        </button>
      ))}
    </div>
  );
}

// ---- 2. Cover ----
// The reel's first picture (clean, clip 1 starts from it) plus the hook as its own see-through layer on top.

// Stand-ins for what GPT Image 2.6 would design on a see-through background: each "Generate again" gives another look.
const HOOK_LOOKS = 4;
function keyWord(words: string[]) {
  const bare = words.map((w) => w.replace(/[^\p{L}\p{N}']/gu, ""));
  return bare.indexOf(bare.reduce((a, b) => (b.length > a.length ? b : a), ""));
}
function HookArt({ text, look }: { text: string; look: number }) {
  const words = text.split(/\s+/).filter(Boolean);
  const k = keyWord(words);
  const half = Math.ceil(words.length / 2);
  const stroke = { WebkitTextStroke: "0.5cqw #111", paintOrder: "stroke fill", textShadow: "0 0.8cqw 0 rgba(0,0,0,.55)" } as const;
  if (look === 0)
    return (
      <span className="block text-center text-[8.5cqw] font-black uppercase leading-[0.95] tracking-tight text-white" style={stroke}>
        {words.map((w, i) => (
          <span key={i} style={i === k ? { color: "#FACC15" } : undefined}>
            {w}{" "}
          </span>
        ))}
      </span>
    );
  if (look === 1)
    return (
      <span className="flex -rotate-2 flex-col items-center gap-[1.5cqw] text-center font-extrabold leading-tight">
        <span className="rounded-[2cqw] bg-white px-[3cqw] py-[1.2cqw] text-[6cqw] text-[#1e3a8a] shadow-lg">{words.slice(0, half).join(" ")}</span>
        <span className="rounded-[2cqw] bg-[#2563eb] px-[3cqw] py-[1.2cqw] text-[6.5cqw] text-white shadow-lg">{words.slice(half).join(" ")}</span>
      </span>
    );
  if (look === 2)
    return <span className="block text-center font-serif text-[7.5cqw] font-semibold leading-tight text-white" style={{ textShadow: "0 0.6cqw 2cqw rgba(0,0,0,.6)" }}>{text}</span>;
  return (
    <span className="inline-block w-full bg-[#FACC15] px-[3cqw] py-[2cqw] text-center text-[7.5cqw] font-black uppercase leading-[0.95] text-black shadow-lg">
      {words.map((w, i) => (
        <span key={i} style={i === k ? { color: "#DC2626" } : undefined}>
          {w}{" "}
        </span>
      ))}
    </span>
  );
}

// The hook's width in % of the frame when it hasn't been resized, and the range it can be resized in.
const HOOK_SIZE = 70;
const HOOK_MIN = 25;
const HOOK_MAX = 100;
const hookSize = (h: HookLayer) => h.size ?? HOOK_SIZE;

// The hook layer's image (generated or uploaded), trimmed to its lettering; null for a mock look or none yet.
function hookImageUrl(h: HookLayer): string | null {
  if (h.source === "upload") return h.uploadUrl;
  return h.versions.find((v) => v.n === h.current)?.url ?? null;
}
function useTrimmed(url: string | null) {
  const [out, setOut] = useState<{ url: string; src: string } | null>(null);
  useEffect(() => {
    if (!url) return;
    let live = true;
    trimTransparent(url).then(
      (src) => live && setOut({ url, src }),
      () => live && setOut({ url, src: url }),
    );
    return () => {
      live = false;
    };
  }, [url]);
  return url && out?.url === url ? out.src : null;
}

function TrimmedImg({ url }: { url: string }) {
  const src = useTrimmed(url);
  return src ? <img src={src} alt="" draggable={false} className="block w-full" /> : null;
}

type HookPatch = { pos?: { x: number; y: number }; size?: number | undefined };

// The hook layer where it sits on the frame: its lettering only, centred on `pos`, `size` % of the frame wide. With
// `onChange` it can be dragged to move it and resized from its corner (arrow keys and + / - too).
function HookOnTop({ ov, onChange }: { ov: Overlay; onChange?: (p: HookPatch) => void }) {
  const drag = useRef<{ x: number; y: number; from: { x: number; y: number }; size: number; w: number; h: number; resize: boolean } | null>(null);
  const h = ov.hookLayer;
  const img = useTrimmed(hookImageUrl(h));
  if (!ov.showHook) return null;
  if (ov.kind === "mascot") return ov.hook ? <span className="pointer-events-none absolute right-[5cqw] top-[18%] max-w-[70%] select-none rounded-[5cqw] rounded-br-sm bg-white px-[3.5cqw] py-[2cqw] text-[4.4cqw] font-bold leading-tight text-neutral-900 shadow">{ov.hook}</span> : null;
  const size = hookSize(h);
  const art = hookImageUrl(h) ? (img ? <img src={img} alt="" draggable={false} className="pointer-events-none block w-full" /> : null) : h.source === "generate" && h.current && ov.hook ? <HookArt text={ov.hook} look={(h.current - 1) % HOOK_LOOKS} /> : null;
  if (!art) return null;
  const start = (e: ReactPointerEvent<HTMLElement>, resize: boolean) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const frame = (resize ? e.currentTarget.parentElement!.parentElement! : e.currentTarget.parentElement!).getBoundingClientRect();
    drag.current = { x: e.clientX, y: e.clientY, from: h.pos, size, w: frame.width, h: frame.height, resize };
  };
  const move = (e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || !onChange) return;
    e.stopPropagation();
    if (d.resize) onChange({ size: Math.round(clampTo(d.size + ((e.clientX - d.x) / d.w) * 200, HOOK_MIN, HOOK_MAX)) });
    else onChange({ pos: { x: Math.round(clampTo(d.from.x + ((e.clientX - d.x) / d.w) * 100, 5, 95)), y: Math.round(clampTo(d.from.y + ((e.clientY - d.y) / d.h) * 100, 3, 97)) } });
  };
  return (
    <span
      role={onChange ? "slider" : undefined}
      aria-label={onChange ? "The hook. Drag it to move it, drag its corner to resize it; arrow keys and + or - work too." : undefined}
      aria-valuetext={onChange ? `${h.pos.x}% across, ${h.pos.y}% down, ${size}% wide` : undefined}
      tabIndex={onChange ? 0 : undefined}
      onPointerDown={onChange ? (e) => start(e, false) : undefined}
      onPointerMove={move}
      onPointerUp={() => (drag.current = null)}
      onKeyDown={
        onChange
          ? (e) => {
              const m: Record<string, [number, number]> = { ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, -2], ArrowDown: [0, 2] };
              const grow = e.key === "+" || e.key === "=" ? 4 : e.key === "-" ? -4 : 0;
              if (!m[e.key] && !grow) return;
              e.preventDefault();
              e.stopPropagation();
              if (grow) onChange({ size: clampTo(size + grow, HOOK_MIN, HOOK_MAX) });
              else onChange({ pos: { x: clampTo(h.pos.x + m[e.key][0], 5, 95), y: clampTo(h.pos.y + m[e.key][1], 3, 97) } });
            }
          : undefined
      }
      className={cn("absolute block -translate-x-1/2 -translate-y-1/2 select-none [container-type:inline-size]", onChange ? "group/hook cursor-move rounded outline-dashed outline-1 outline-white/0 hover:outline-white/80 focus-visible:outline-white" : "pointer-events-none")}
      style={{ left: `${h.pos.x}%`, top: `${h.pos.y}%`, width: `${size}%` }}
    >
      {art}
      {onChange && (
        <span
          aria-hidden
          onPointerDown={(e) => start(e, true)}
          onPointerMove={move}
          onPointerUp={(e) => {
            e.stopPropagation();
            drag.current = null;
          }}
          className="absolute -bottom-1.5 -right-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-sm border border-neutral-900 bg-white opacity-0 shadow group-hover/hook:opacity-100 group-focus-visible/hook:opacity-100"
        />
      )}
    </span>
  );
}

// Move and zoom an image inside the 9:16 cover. Drag to move, scroll or the slider to zoom; arrows and + / - too.
function CropEditor({ src, name, crop, onChange, ov, onHook }: { src: string; name: string; crop: Crop; onChange: (c: Crop) => void; ov: Overlay; onHook?: (p: HookPatch) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const latest = useRef({ crop, onChange });
  latest.current = { crop, onChange };
  const drag = useRef<{ x: number; y: number; from: Crop } | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const { crop: cr, onChange: set } = latest.current;
      set({ ...cr, zoom: Math.round(clampTo(cr.zoom - e.deltaY * 0.0015, 1, 3) * 100) / 100 });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);
  const pan = (from: Crop, dxPx: number, dyPx: number) => {
    const w = box.current?.clientWidth || 1;
    const k = (100 / w) * 1.4;
    return { ...from, x: Math.round(clampTo(from.x - (dxPx * k) / from.zoom, 0, 100)), y: Math.round(clampTo(from.y - (dyPx * k) / from.zoom, 0, 100)) };
  };
  const keys = (e: ReactKeyboardEvent) => {
    const step = 12;
    const moves: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (moves[e.key]) {
      e.preventDefault();
      onChange(pan(crop, ...moves[e.key]));
    } else if (e.key === "+" || e.key === "=") onChange({ ...crop, zoom: clampTo(crop.zoom + 0.1, 1, 3) });
    else if (e.key === "-") onChange({ ...crop, zoom: clampTo(crop.zoom - 0.1, 1, 3) });
  };
  const moved = crop.x !== NO_CROP.x || crop.y !== NO_CROP.y || crop.zoom !== NO_CROP.zoom;
  return (
    <div className="space-y-2">
      <div
        ref={box}
        tabIndex={0}
        role="img"
        aria-label={`${name} in the cover. Drag to move it, scroll to zoom. Arrow keys and + or - work too.`}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY, from: crop };
        }}
        onPointerMove={(e) => drag.current && onChange(pan(drag.current.from, e.clientX - drag.current.x, e.clientY - drag.current.y))}
        onPointerUp={() => (drag.current = null)}
        onKeyDown={keys}
        onDoubleClick={(e) => e.preventDefault()}
        className="relative mx-auto aspect-[9/16] w-full cursor-grab touch-none select-none overflow-hidden rounded-xl border bg-muted shadow-sm outline-none [container-type:inline-size] focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
      >
        <CroppedImg src={src} crop={crop} />
        <HookOnTop ov={ov} onChange={onHook} />
      </div>
      <div className="flex items-center gap-2">
        <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0" aria-label="Zoom out" disabled={crop.zoom <= 1} onClick={() => onChange({ ...crop, zoom: clampTo(Math.round((crop.zoom - 0.1) * 100) / 100, 1, 3) })}>
          <ZoomOut aria-hidden />
        </Button>
        <input type="range" aria-label="Zoom" min={1} max={3} step={0.05} value={crop.zoom} onChange={(e) => onChange({ ...crop, zoom: Number(e.target.value) })} className="h-7 min-w-0 flex-1 accent-[hsl(var(--foreground))]" />
        <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0" aria-label="Zoom in" disabled={crop.zoom >= 3} onClick={() => onChange({ ...crop, zoom: clampTo(Math.round((crop.zoom + 0.1) * 100) / 100, 1, 3) })}>
          <ZoomIn aria-hidden />
        </Button>
        <Button size="sm" variant="ghost" className="h-7 shrink-0 px-2" disabled={!moved} onClick={() => onChange(NO_CROP)}>
          Reset
        </Button>
      </div>
      <Hint className="text-center">Drag the picture to move it, scroll to zoom. Drag the hook to move it, its corner to resize it.</Hint>
    </div>
  );
}

function StartingFrameStep(p: StepProps) {
  const { c, r, epoch } = p;
  const { updateReel, runStep, runStepLive, log } = useStore();
  const st = r.steps.frame;
  const busy = st.working;
  const cv = r.cover;
  const model = imageModel(cv.imageModel);
  const prose = proseOf(cv.prompt, c);
  const missing = missingIn(cv.prompt, c);
  const tooLong = model.promptLimit !== null && prose.length > model.promptLimit;
  const blocked = !prose || missing.length > 0 || tooLong;
  const photos = refChoices(cv, c, r.uploads);
  const checked = photos.filter((x) => cv.checked.includes(x.photo.id));
  const changed = st.made > 0 && !madeFromCurrent(r, "frame");
  const startsHere = r.video.clips.flatMap((k, i) => (startOf(r, k).kind === "cover" ? [i + 1] : []));
  const [adding, setAdding] = useState(false);
  const hk = cv.hook;
  const [hookBusy, setHookBusy] = useState(false);
  const setHook = (patch: Partial<HookLayer>) => updateReel(r.id, (x) => ({ ...x, cover: { ...x.cover, hook: { ...x.cover.hook, ...patch } } }));
  const hookWords = r.words.hook.trim();

  const setCover = (fn: (x: Reel["cover"]) => Reel["cover"]) => updateReel(r.id, (x) => ({ ...x, cover: fn(x.cover) }));
  const setPrompt = (prompt: Prompt) => updateReel(r.id, (x) => syncChecked({ ...x, cover: { ...x.cover, prompt } }, c));
  const setModel = (id: typeof model.id) => {
    const limit = imageModel(id).refLimit;
    const order = photos.map((x) => x.photo.id);
    setCover((x) => ({ ...x, imageModel: id, checked: order.filter((y) => x.checked.includes(y)).slice(0, limit) }));
  };
  const make = () => {
    const names = checked.map((x) => x.photo.name);
    log(`Mock: would call ${model.name} on ${model.host} at 9:16 for the cover's picture, with no text, from "${prose}" and ${names.length} reference photo${names.length === 1 ? "" : "s"}${names.length ? `: ${names.join(", ")}` : ""}. No credits used.`);
    if (liveOn()) {
      const refs = checked.flatMap((x) => fileRef(x.photo.previewUrl) ?? []);
      log(`Real call: ${model.name} on Leonardo for the cover's picture, with ${refs.length} reference photo${refs.length === 1 ? "" : "s"}.`);
      runStepLive(r.id, "frame", async () => {
        const out = await runLive<{ url: string; leonardoId: string }>("cover", { prompt: `${prose} Vertical 9:16 photo. No text, captions or logos.`, refs, model: cv.imageModel });
        return (x) => {
          const n = (x.cover.generated ?? 0) + 1;
          return { ...x, cover: { ...x.cover, crop: NO_CROP, generated: n, generatedUrls: { ...(x.cover.generatedUrls ?? {}), [n]: out.url }, generatedIds: { ...(x.cover.generatedIds ?? {}), [n]: out.leonardoId } } };
        };
      });
      return;
    }
    runStep(r.id, "frame", undefined, (x) => ({ ...x, cover: { ...x.cover, crop: NO_CROP, generated: (x.cover.generated ?? 0) + 1 } }));
  };
  const addPhoto = (id: string, upload?: Photo) => {
    updateReel(r.id, (x) => ({ ...x, uploads: upload ? [...x.uploads, upload] : x.uploads, cover: { ...x.cover, added: [...(x.cover.added ?? []), id], checked: x.cover.checked.length < model.refLimit ? [...x.cover.checked, id] : x.cover.checked } }));
    setAdding(false);
  };
  const usingImage = cv.source === "image";
  const all = framePhotos(r, c);
  const picked = all.find((x) => x.photo.id === cv.imageId) ?? null;
  // Using an image is instant and free: picking or moving it is the cover being "made", one version past the saved one.
  const asMade = (x: Reel): Reel => {
    const s0 = x.steps.frame;
    // Nothing moved (a scroll at full zoom-out, a click without a drag): it's the same picture, so no new version.
    if (s0.madeWith === valuesOf(x, "frame")) return x;
    const made = Math.max(s0.made, (s0.accepted?.made ?? 0) + 1);
    return { ...x, steps: { ...x.steps, frame: { ...s0, made, madeWith: valuesOf(x, "frame"), madeBasis: {} } } };
  };
  const useImage = (imageId: string | null, upload?: Photo) =>
    updateReel(r.id, (x) => {
      const fresh = imageId !== null && imageId !== x.cover.imageId;
      const id = imageId ?? x.cover.imageId;
      const next = { ...x, uploads: upload ? [...x.uploads, upload] : x.uploads, cover: { ...x.cover, source: "image" as const, imageId: id, crop: fresh ? NO_CROP : x.cover.crop } };
      return next.cover.imageId ? asMade(next) : next;
    });
  const setCrop = (crop: Crop) => updateReel(r.id, (x) => asMade({ ...x, cover: { ...x.cover, crop } }));
  // A generated picture can be moved and zoomed too. That isn't a new picture, so no new version.
  const setGenCrop = (crop: Crop) => updateReel(r.id, (x) => ({ ...x, cover: { ...x.cover, crop } }));
  const ov = overlayOf(c, r);
  const [app, setApp] = useApp(null);
  const [where, setWhere] = useState<Where>("profile");
  // The cover as a 9:16 picture, for the app views.
  const art = usingImage && picked?.photo.previewUrl ? (
    <>
      <CroppedImg src={picked.photo.previewUrl} crop={cv.crop} />
      <HookOnTop ov={ov} />
    </>
  ) : usingImage && picked ? (
    <MockMedia kind="frame" version={all.indexOf(picked) + 7} label={picked.photo.name} className="absolute inset-0 rounded-none border-0" />
  ) : !usingImage && st.made ? (
    <>
      <CroppedImg src={coverSrc(r, cv.generated ?? 0)} crop={cv.crop} />
      <HookOnTop ov={ov} />
    </>
  ) : null;
  const hasPicture = art !== null;
  const makeHook = () => {
    log(`Mock: would call GPT Image 2.6 on Leonardo (v2 /generations, transparency: true) at 9:16 for the hook “${hookWords}”${hk.look.trim() ? `, looking like “${hk.look.trim()}”` : ""}, with the cover's picture as a reference so it fits. Only the hook comes back, on a see-through background. No credits used.`);
    setHookBusy(true);
    const picture = usingImage ? `image:${cv.imageId}` : `generated:${st.made}`;
    if (liveOn()) {
      const ref: LiveRef | null = usingImage ? fileRef(picked?.photo.previewUrl) : cv.generatedIds?.[cv.generated ?? 0] ? { generated: cv.generatedIds[cv.generated ?? 0] } : null;
      runLive<{ url: string }>("hook", { text: hookWords, look: hk.look.trim(), picture: ref ?? undefined }).then(
        (out) => {
          const n = hk.made + 1;
          setHook({ made: n, current: n, source: "generate", versions: [...hk.versions, { n, look: hk.look.trim(), picture, url: out.url }] });
          setHookBusy(false);
        },
        (e: unknown) => {
          setHookBusy(false);
          log(`Real call failed: ${e instanceof Error ? e.message : String(e)}`);
        },
      );
      return;
    }
    window.setTimeout(() => {
      const n = hk.made + 1;
      setHook({ made: n, current: n, source: "generate", versions: [...hk.versions, { n, look: hk.look.trim(), picture }] });
      setHookBusy(false);
    }, 900);
  };
  const inApp = app !== null && art !== null && !busy;

  return (
    <StepBody {...p} step="frame">
      <PreviewLayout
        preview={
          <div className="space-y-2">
            {inApp ? (
              where === "profile" ? (
                <ProfileMock app={app} name={ov.name} cover={art} />
              ) : (
                <Frame916 label="The cover, playing">
                  {art}
                  <AppChrome app={app} name={ov.name} caption={r.words.caption || ov.hook} />
                </Frame916>
              )
            ) : usingImage ? (
              picked?.photo.previewUrl ? (
                <CropEditor key={picked.photo.id} src={picked.photo.previewUrl} name={picked.photo.name} crop={cv.crop} onChange={setCrop} ov={ov} onHook={setHook} />
              ) : picked ? (
                <MockMedia kind="frame" version={all.indexOf(picked) + 7} label={`${picked.photo.name} (${picked.owner})`} />
              ) : (
                <Placeholder>Pick an image. Then drag and zoom it to fit.</Placeholder>
              )
            ) : busy ? (
              <Placeholder working>Making the picture…</Placeholder>
            ) : st.made ? (
              <CropEditor key={`generated-${cv.generated ?? 0}`} src={coverSrc(r, cv.generated ?? 0)} name={`Picture v${st.made}${changed ? " (from the earlier prompt)" : ""}`} crop={cv.crop} onChange={setGenCrop} ov={ov} onHook={setHook} />
            ) : (
              <Placeholder>No picture yet. It shows here, 9:16, once it's made.</Placeholder>
            )}
            {art !== null && !busy && (
              <>
                <AppPicker value={app} onChange={setApp} plain={{ text: "Edit", icon: "edit" }} />
                {app && <WherePicker app={app} value={where} onChange={setWhere} />}
              </>
            )}
            <p className="text-center text-xs text-muted-foreground">What people see on the profile and tap. Clip {startsHere.length ? startsHere.join(", ") : 1} start{startsHere.length > 1 ? "" : "s"} from the picture; the hook isn't sent.</p>
          </div>
        }
      >
        <div className="grid gap-x-8 gap-y-5 2xl:grid-cols-2">
        <section aria-label="Picture" className="min-w-0 space-y-4">
        <h3 className="text-sm font-semibold">
          Picture <span className="font-normal text-muted-foreground">· no words on it</span>
        </h3>
        <Choice
          label="Where the picture comes from"
          value={cv.source}
          disabled={busy}
          options={[
            { key: "image", text: "Use an image" },
            { key: "generate", text: "Generate it" },
          ]}
          onChange={(v) => (v === "image" ? useImage(null) : setCover((x) => ({ ...x, source: "generate", crop: NO_CROP })))}
        />

        {usingImage ? (
          <PhotoPicker c={c} r={r} value={cv.imageId} label="Image to use as the picture" height="h-[min(20rem,40vh)]" onPick={(id, upload) => useImage(id, upload)} />
        ) : (
          <>
            <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
              <div className="grid gap-1.5">
                <Label htmlFor="image-model">Image model</Label>
                <Select value={model.id} onValueChange={(v) => setModel(v as typeof model.id)} disabled={busy}>
                  <SelectTrigger id="image-model" className="h-9 w-[16rem]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {IMAGE_MODELS.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        <span className="flex items-baseline gap-3">
                          <span>{m.name}</span>
                          <span className="text-xs tabular-nums text-muted-foreground">{m.refLimit} photos</span>
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <p className="pb-2 text-xs tabular-nums text-muted-foreground">
                {model.refLimit} photos · {model.promptLimit ? `${model.promptLimit.toLocaleString()} characters` : "prompt limit not published"}
              </p>
            </div>

            <div className="grid gap-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <Label>Describe the picture</Label>
                <span className={cn("ml-auto text-xs tabular-nums", tooLong ? "font-medium text-destructive" : "text-muted-foreground")}>
                  {prose.length.toLocaleString()}
                  {model.promptLimit ? ` / ${model.promptLimit.toLocaleString()}` : ""}
                </span>
              </div>
              <MentionInput key={`${r.id}-cover-${epoch}`} c={c} label="Picture prompt" value={cv.prompt} onChange={setPrompt} placeholder="Dale kneels next to the roof cricket behind the chimney…" disabled={busy} />
              {tooLong && <Hint className="text-destructive">Too long for {model.name}. Shorten it, or pick a model that takes more.</Hint>}
              {missing.length > 0 && (
                <Hint className="text-destructive">
                  {missing.map((m) => m.name).join(" and ")} {missing.length === 1 ? "was" : "were"} deleted from the Profile. Remove {missing.length === 1 ? "that mention" : "those mentions"} first.
                </Hint>
              )}
            </div>

            <RefStrip photos={photos} checked={cv.checked} limit={model.refLimit} busy={busy} onToggle={(id) => setCover((x) => ({ ...x, checked: x.checked.includes(id) ? x.checked.filter((y) => y !== id) : [...x.checked, id] }))} onAdd={() => setAdding(true)} />

            <div className="flex flex-wrap items-center gap-3 border-t pt-4">
              {!busy && (
                <Button size="sm" variant={st.made ? "outline" : "default"} disabled={blocked} onClick={make}>
                  {st.made ? "Generate again" : "Generate"}
                </Button>
              )}
              <MockTag />
              {changed && !busy && <Hint>Changed since v{st.made}.</Hint>}
            </div>
            <PickDialog open={adding} onOpenChange={setAdding} title="Add a reference photo to the picture" note="Sent so the model knows what someone or something looks like. It isn't the picture itself.">
              <PhotoPicker c={c} r={r} value={null} label="Reference photo to add" exclude={photos.map((x) => x.photo.id)} onPick={addPhoto} />
            </PickDialog>
          </>
        )}

        <PictureHistory c={c} r={r} onUseImage={(id) => useImage(id)} onUseGenerated={(v) => log(`Would make picture v${v} the one in use.`)} />
        </section>

        <section aria-label="Hook" className="min-w-0 space-y-3 border-t pt-5 2xl:border-l 2xl:border-t-0 2xl:pl-8 2xl:pt-0">
          <div className="flex items-center gap-3">
            <h3 className="text-sm font-semibold">Hook</h3>
            <Switch className="ml-auto" checked={r.overlay.hook} onCheckedChange={(v) => updateReel(r.id, (x) => ({ ...x, overlay: { ...x.overlay, hook: v } }))} aria-label="Hook on the cover" />
          </div>
          {!r.overlay.hook ? (
            <Hint>Off: the reel opens on the picture alone, with no words.</Hint>
          ) : (
          <>
          <Hint>
            {hookWords ? <>“{hookWords}” · </> : <span className="text-warning">No hook in Words yet · </span>}
            <button type="button" onClick={() => p.go("words")} className="underline underline-offset-2 hover:text-foreground">
              Edit in Words
            </button>
          </Hint>
          <Choice
            label="Where the hook's look comes from"
            value={hk.source}
            disabled={hookBusy}
            options={[
              { key: "generate", text: "Generate it" },
              { key: "upload", text: "Upload an image" },
            ]}
            onChange={(v) => setHook({ source: v })}
          />
          {hk.source === "generate" ? (
            <>
              <div className="grid gap-1.5">
                <Label htmlFor="hook-look">
                  Describe the look <span className="font-normal text-muted-foreground">optional</span>
                </Label>
                <Input id="hook-look" className="h-9" value={hk.look} disabled={hookBusy} placeholder="Big bold white letters, the key word in yellow" onChange={(e) => setHook({ look: e.target.value })} />
                <Hint>GPT Image 2.6 on Leonardo: a see-through layer, made to fit the picture.</Hint>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Button size="sm" variant={hk.made ? "outline" : "default"} disabled={!hookWords || !hasPicture || hookBusy || busy} onClick={makeHook}>
                  {hookBusy ? (
                    <>
                      <Loader2 className="animate-spin" aria-hidden /> Making the hook…
                    </>
                  ) : hk.made ? (
                    "Generate again"
                  ) : (
                    "Generate"
                  )}
                </Button>
                <MockTag />
                {!hasPicture && <Hint>Make or pick the picture first: the hook is designed to fit it.</Hint>}
                {hk.made > 0 && hasPicture && <Hint>Drag it on the preview to move it, its corner to resize it.</Hint>}
              </div>
            </>
          ) : (
            <div className="grid gap-1.5">
              <Label htmlFor="hook-file">Hook image</Label>
              <Input
                id="hook-file"
                type="file"
                accept="image/png,image/webp"
                className="h-9 max-w-[24rem] cursor-pointer"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const read = new FileReader();
                  read.onload = () => setHook({ uploadUrl: String(read.result) });
                  read.readAsDataURL(f);
                }}
              />
              <Hint>A PNG or WebP with a see-through background. Only its lettering is kept; drag it on the preview to move it, its corner to resize it.</Hint>
            </div>
          )}
          {(hk.source === "upload" ? !!hk.uploadUrl : hk.current > 0) && (
            <div className="flex items-center gap-2">
              <Label htmlFor="hook-size" className="w-10 shrink-0">
                Size
              </Label>
              <input id="hook-size" type="range" min={HOOK_MIN} max={HOOK_MAX} step={1} value={hookSize(hk)} onChange={(e) => setHook({ size: Number(e.target.value) })} className="h-7 min-w-0 max-w-[16rem] flex-1 accent-[hsl(var(--foreground))]" />
              <span className="w-24 text-xs tabular-nums text-muted-foreground">{hookSize(hk)}% of the width</span>
              <Button size="sm" variant="ghost" className="h-7 px-2" disabled={hk.size === undefined && hk.pos.x === NEW_HOOK.pos.x && hk.pos.y === NEW_HOOK.pos.y} onClick={() => setHook({ size: undefined, pos: NEW_HOOK.pos })}>
                Reset
              </Button>
            </div>
          )}
          <HookHistory c={c} r={r} onUse={(n) => setHook({ current: n, source: "generate" })} />
          </>
          )}
        </section>
        </div>

      </PreviewLayout>
    </StepBody>
  );
}

// A history gallery in the same format as the photo picker: a bordered box of square tiles, the one in use ticked.
function Gallery({ title, label, children, big }: { title: string; label: string; children: ReactNode; big?: boolean }) {
  return (
    <div className="space-y-1.5 pt-1">
      <p className="text-xs font-medium text-muted-foreground">{title}</p>
      <div className={cn("overflow-y-auto rounded-md border bg-background/40 p-2", big ? "max-h-[20rem]" : "max-h-[13.5rem]")}>
        <div className={cn("grid gap-2", big ? "grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))]" : "grid-cols-[repeat(auto-fill,minmax(5.25rem,1fr))]")} role="radiogroup" aria-label={label}>
          {children}
        </div>
      </div>
    </div>
  );
}
function GalleryTile({ on, label, title, onClick, children, tag }: { on: boolean; label: string; title: string; onClick: () => void; children: ReactNode; tag?: string }) {
  return (
    <button type="button" role="radio" aria-checked={on} title={title} onClick={onClick} className={cn("min-w-0 overflow-hidden rounded-md border text-left outline-none focus-visible:ring-2 focus-visible:ring-ring", on ? "border-foreground ring-1 ring-foreground" : "hover:border-foreground/40")}>
      <span className="relative flex aspect-square items-center justify-center overflow-hidden bg-muted [container-type:inline-size]">
        {children}
        {tag && <span className="absolute left-1 top-1 rounded bg-black/70 px-1 py-px text-[0.5625rem] font-medium uppercase tracking-wide text-white">{tag}</span>}
        {on && (
          <span className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-foreground text-background">
            <Check className="h-3 w-3" strokeWidth={3} aria-hidden />
          </span>
        )}
      </span>
      <span className="block truncate px-1.5 py-1 text-[0.6875rem] text-muted-foreground">{label}</span>
    </button>
  );
}

// The Picture column's history: every picture this reel generated (always kept) and every picture that was in use
// when the step was saved. Each tile says which, and a generated one that was also saved says both.
function PictureHistory({ c, r, onUseImage, onUseGenerated }: { c: Client; r: Reel; onUseImage: (id: string) => void; onUseGenerated: (v: number) => void }) {
  const cv = r.cover;
  const all = framePhotos(r, c);
  const savedKeys = [...new Set([...(cv.saves ?? [])].reverse().map((x) => x.picture))];
  const made = cv.generated ?? 0;
  const genKeys = Array.from({ length: made }, (_, i) => `generated:${made - i}`);
  const keys = [...new Set([...genKeys, ...savedKeys])];
  if (keys.length === 0) return null;
  const inUse = cv.source === "generate" ? `generated:${made}` : `image:${cv.imageId}`;
  return (
    <Gallery title="History" label="Pictures this reel generated or saved">
      {keys.map((k) => {
        const saved = savedKeys.includes(k);
        const gen = k.startsWith("generated:");
        const tag = gen && saved ? "Generated · saved" : gen ? "Generated" : "Saved";
        if (gen) {
          const v = Number(k.slice(10));
          return (
            <GalleryTile key={k} tag={tag} on={inUse === k} label={`Picture v${v}`} title={`Generated picture v${v}`} onClick={() => onUseGenerated(v)}>
              <img src={coverSrc(r, v)} alt="" className="absolute inset-0 h-full w-full object-cover" />
            </GalleryTile>
          );
        }
        const x = all.find((y) => y.photo.id === k.slice(6));
        if (!x) return null;
        return (
          <GalleryTile key={k} tag={tag} on={inUse === k} label={x.owner} title={x.photo.name} onClick={() => onUseImage(x.photo.id)}>
            {x.photo.previewUrl && <img src={x.photo.previewUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />}
          </GalleryTile>
        );
      })}
    </Gallery>
  );
}

// The Hook column's history: every look generated, each shown on today's picture, blurred, so the hook stands out
// and nothing shows a picture that's no longer in use.
function HookHistory({ c, r, onUse }: { c: Client; r: Reel; onUse: (n: number) => void }) {
  const h = r.cover.hook;
  const ov = overlayOf(c, r);
  const bg = coverStill(c, r).src;
  const saved = new Set((r.cover.saves ?? []).map((x) => x.look).filter((x): x is number => x !== null));
  if (h.versions.length === 0) return null;
  return (
    <Gallery big title="History" label="Hook looks">
      {[...h.versions].reverse().map((v) => (
        <GalleryTile key={v.n} tag={saved.has(v.n) ? "Generated · saved" : "Generated"} on={h.source === "generate" && h.current === v.n} label={`Look ${v.n}`} title={v.look ? `Look ${v.n}: ${v.look}` : `Look ${v.n}`} onClick={() => onUse(v.n)}>
          {bg && <img src={bg} alt="" className="absolute inset-0 h-full w-full scale-110 object-cover blur-[3px] brightness-75" />}
          <span className="relative w-[94%] [container-type:inline-size]">{v.url ? <TrimmedImg url={v.url} /> : <HookArt text={ov.hook} look={(v.n - 1) % HOOK_LOOKS} />}</span>
        </GalleryTile>
      ))}
    </Gallery>
  );
}

// A dialog for picking a picture. Big enough for the photo grid, which scrolls inside it.
function PickDialog({ open, onOpenChange, title, note, children }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; note?: string; children: ReactNode }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100vh-2rem)] max-w-[min(44rem,calc(100vw-2rem))] gap-4 overflow-y-auto">
        <div className="space-y-1 pr-8">
          <DialogTitle className="text-base">{title}</DialogTitle>
          {note && <p className="text-sm text-muted-foreground">{note}</p>}
        </div>
        {children}
      </DialogContent>
    </Dialog>
  );
}

// ---- 3. Video: an ordered list of clips ----
// A one-shot reel is a list of one. Each clip is what we see and what's said, made and checked on its own,
// with its takes kept. Drag (or the arrows) to reorder; reordering never needs a clip made again.

const CLIP_LABEL: Record<ClipState, string> = { empty: "No take yet", working: "Making…", made: "Made", changed: "Changed since its take", stale: "Its picture changed" };

// How long a take has been going, counted up each second.
function Elapsed({ from }: { from?: number }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => tick((x) => x + 1), 1000);
    return () => window.clearInterval(t);
  }, []);
  const s = Math.max(0, Math.floor((Date.now() - (from ?? Date.now())) / 1000));
  return <span className="tabular-nums">{Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}</span>;
}

// One look for a take that isn't simply done: where it is, or what went wrong, and the one button that carries on.
function TakeStrip({ tone, icon, title, children, actions }: { tone: "working" | "warning"; icon: ReactNode; title: ReactNode; children: ReactNode; actions?: ReactNode }) {
  return (
    <div role="status" className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border px-3 py-2 text-[0.8125rem]", tone === "warning" ? "border-warning/40 bg-warning/10" : "bg-muted/50")}>
      <span className={cn("shrink-0", tone === "warning" ? "text-warning" : "text-muted-foreground")}>{icon}</span>
      <p className="min-w-0 flex-1">
        <span className={cn("font-medium", tone === "warning" && "text-warning")}>{title}</span> <span className="text-muted-foreground">{children}</span>
      </p>
      {actions && <span className="flex shrink-0 items-center gap-2">{actions}</span>}
    </div>
  );
}

const clampSeconds = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const chainedNote = (n: number) => (n ? `${n} clip${n === 1 ? " starts" : "s start"} where the clip before ends, so ${n === 1 ? "it needs" : "they need"} making again.` : undefined);
// The space between clip cards (space-y-3).
const GAP = 12;
// How close to the top or bottom of the window a drag starts scrolling. The bottom allows for the sticky footer bars.
const EDGE_TOP = 90;
const EDGE_BOTTOM = 170;

function VideoStep(p: StepProps) {
  const { c, r, epoch } = p;
  const { updateReel, runClip, log } = useStore();
  const model = videoModel(r.video.model);
  const total = reelSeconds(r);
  const anyWorking = r.video.clips.some((k) => k.working);
  const frameV = r.steps.frame.accepted?.made ?? 0;
  const n = r.video.clips.length;
  // Dragging, after the research (NN/g, Chrome's guidance, Atlassian's Pragmatic drag and drop): drag by the handle;
  // cards keep their full size; the picked-up card follows the pointer and the others slide out of its way; the page
  // scrolls near the window's edge; Escape cancels; the keyboard does the same (Space, arrows, Space); a move can be undone.
  // `boxes`: each card's top (page coordinates) and height, measured when it's picked up.
  // `moving`: the pointer has moved a few pixels, so a plain click on the handle does nothing.
  type Drag = { id: string; from: number; to: number; startY: number; startScroll: number; y: number; keyboard: boolean; moving: boolean; boxes: { top: number; h: number }[] };
  const [drag, setDrag] = useState<Drag | null>(null);
  const [said, setSaid] = useState("");
  const dragRef = useRef<Drag | null>(null);
  dragRef.current = drag;
  const rowOf = (id: string) => document.querySelector<HTMLElement>(`[data-clip-row="${id}"]`);
  const measure = () =>
    r.video.clips.map((k) => {
      const b = rowOf(k.id)?.getBoundingClientRect();
      return { top: (b?.top ?? 0) + window.scrollY, h: b?.height ?? 0 };
    });
  // How far the picked-up card has moved, and where it would land.
  const dyOf = (d: Drag) => {
    const raw = d.y - d.startY + (window.scrollY - d.startScroll);
    const first = d.boxes[0].top;
    const last = d.boxes[d.boxes.length - 1];
    const me = d.boxes[d.from];
    return Math.max(first - me.top, Math.min(last.top + last.h - (me.top + me.h), raw));
  };
  // Going up, a card makes way once the picked-up card's top edge passes its middle; going down, its bottom edge.
  const landing = (d: Drag, dy: number) => {
    const me = d.boxes[d.from];
    const top = me.top + dy;
    const bottom = top + me.h;
    let to = d.from;
    d.boxes.forEach((b, j) => {
      const mid = b.top + b.h / 2;
      if (j < d.from && top < mid) to--;
      if (j > d.from && bottom > mid) to++;
    });
    return to;
  };
  // Where each card is drawn while dragging. The others move by the picked-up card's height.
  const shiftOf = (d: Drag, j: number) => {
    const step = d.boxes[d.from].h + GAP;
    if (j === d.from) {
      if (!d.keyboard) return dyOf(d);
      if (d.to > d.from) return d.boxes.slice(d.from + 1, d.to + 1).reduce((a, b) => a + b.h + GAP, 0);
      return -d.boxes.slice(d.to, d.from).reduce((a, b) => a + b.h + GAP, 0);
    }
    if (d.from < d.to && j > d.from && j <= d.to) return -step;
    if (d.to < d.from && j >= d.to && j < d.from) return step;
    return 0;
  };
  const setVideo = (fn: (v: Reel["video"]) => Reel["video"]) => updateReel(r.id, (x) => ({ ...x, video: fn(x.video) }));
  const setModel = (id: VideoModelId) =>
    setVideo((v) => {
      const m = videoModel(id);
      return { ...v, model: id, clips: v.clips.map((k) => ({ ...k, seconds: clampSeconds(k.seconds, m.minSeconds, m.maxSeconds), checked: refChoices({ prompt: k.see, seen: k.seen, added: k.added }, c, r.uploads).map((x) => x.photo.id).filter((x) => k.checked.includes(x)).slice(0, m.refLimit) })) };
    });
  const move = (from: number, to: number) =>
    setVideo((v) => {
      if (to < 0 || to >= v.clips.length || from === to) return v;
      const clips = [...v.clips];
      const [k] = clips.splice(from, 1);
      clips.splice(to, 0, k);
      return { ...v, clips };
    });
  const label = (id: string) => {
    const i = r.video.clips.findIndex((k) => k.id === id);
    return r.video.clips[i]?.name || `Clip ${i + 1}`;
  };
  const finish = (commit: boolean) => {
    const d = dragRef.current;
    setDrag(null);
    if (!d) return;
    if (!d.moving) return;
    const name = label(d.id);
    if (!commit || d.to === d.from) {
      setSaid(commit ? `${name} stayed at position ${d.from + 1}.` : `Cancelled. ${name} is back at position ${d.from + 1}.`);
      return;
    }
    const chained = chainedAfterMove(r, d.from, d.to);
    move(d.from, d.to);
    setSaid(`${name} moved to position ${d.to + 1} of ${n}.`);
    toast(`Moved "${name}" to position ${d.to + 1}`, { description: chainedNote(chained), action: { label: "Undo", onClick: () => move(d.to, d.from) } });
    window.requestAnimationFrame(() => rowOf(d.id)?.scrollIntoView({ block: "nearest" }));
  };
  const grab = (e: ReactPointerEvent, i: number) => {
    if (e.button !== 0 || anyWorking) return;
    e.preventDefault();
    const id = r.video.clips[i].id;
    setDrag({ id, from: i, to: i, startY: e.clientY, startScroll: window.scrollY, y: e.clientY, keyboard: false, moving: false, boxes: measure() });
    setSaid(`Picked up ${label(id)}, position ${i + 1} of ${n}.`);
  };
  const handleKey = (e: ReactKeyboardEvent, i: number) => {
    const d = dragRef.current;
    if (!d) {
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        if (anyWorking) return;
        const id = r.video.clips[i].id;
        setDrag({ id, from: i, to: i, startY: 0, startScroll: window.scrollY, y: 0, keyboard: true, moving: true, boxes: measure() });
        setSaid(`Picked up ${label(id)}, position ${i + 1} of ${n}. Arrow keys to move, Space to drop, Escape to cancel.`);
      }
      return;
    }
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      const to = Math.max(0, Math.min(n - 1, d.to + (e.key === "ArrowUp" ? -1 : 1)));
      setDrag({ ...d, to });
      setSaid(`Position ${to + 1} of ${n}.`);
      // Keep the card in view as it moves.
      const shift = shiftOf({ ...d, to }, d.from);
      const top = d.boxes[d.from].top + shift - window.scrollY;
      if (top < EDGE_TOP || top + d.boxes[d.from].h > window.innerHeight - EDGE_BOTTOM) window.scrollBy({ top: top - EDGE_TOP, behavior: "smooth" });
    } else if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      finish(true);
    } else if (e.key === "Escape") {
      e.preventDefault();
      finish(false);
    }
  };
  useEffect(() => {
    if (!drag || drag.keyboard) return;
    const update = (y: number) =>
      setDrag((d) => {
        if (!d) return d;
        if (!d.moving && Math.abs(y - d.startY) < 4) return d;
        const next = { ...d, y, moving: true };
        return { ...next, to: landing(next, dyOf(next)) };
      });
    const onMove = (e: PointerEvent) => update(e.clientY);
    const onUp = () => finish(true);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && finish(false);
    // Near the window's edge, scroll a little every frame, faster the closer the pointer is.
    let frame = 0;
    const tick = () => {
      const d = dragRef.current;
      if (d?.moving) {
        const speed = d.y < EDGE_TOP ? -(EDGE_TOP - d.y) / 4 : d.y > window.innerHeight - EDGE_BOTTOM ? (d.y - (window.innerHeight - EDGE_BOTTOM)) / 4 : 0;
        if (speed) {
          window.scrollBy(0, speed);
          update(d.y);
        }
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("keydown", onKey);
    document.body.style.cursor = "grabbing";
    document.body.style.userSelect = "none";
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("keydown", onKey);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag?.id, drag?.keyboard]);

  return (
    <StepBody {...p} step="video">
      <div className="mb-6 flex flex-wrap items-end gap-x-6 gap-y-3">
        <div className="grid gap-1.5">
          <Label htmlFor="video-model">Video model</Label>
          <Select value={model.id} onValueChange={(v) => setModel(v)} disabled={anyWorking}>
            <SelectTrigger id="video-model" className="h-9 w-[16rem]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="max-h-[22rem]">
              {OFFERED_VIDEO_MODELS.map((m) => (
                <SelectItem key={m.id} value={m.id}>
                  <span className="flex w-full items-baseline gap-3">
                    <span>{m.name}</span>
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {m.minSeconds}–{m.maxSeconds} s
                    </span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <p className="pb-2 text-xs tabular-nums text-muted-foreground">
          {model.minSeconds}–{model.maxSeconds} s a clip · {REEL_SIZE} · always with sound{model.id === DEFAULT_VIDEO_MODEL && " · the default"}
        </p>
      </div>

      <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-sm font-semibold">Clips</h3>
        <span className="text-[0.8125rem] tabular-nums text-muted-foreground">
          {r.video.clips.length} clip{r.video.clips.length === 1 ? "" : "s"} · {total} s
        </span>
        <span className="text-xs text-muted-foreground">Flying Cow's posted reels run {POSTED_RANGE}.</span>
        {!frameV && <Hint className="text-warning">Accept the cover first.</Hint>}
      </div>

      <p className="sr-only" aria-live="assertive">
        {said}
      </p>
      <ol className="space-y-3" aria-label="Clips, in order">
        {r.video.clips.map((k, i) => {
          const here = drag?.moving && drag.id === k.id;
          const shift = drag?.moving ? shiftOf(drag, i) : 0;
          return (
            <li
              key={k.id}
              data-clip-row={k.id}
              className={cn("relative rounded-lg", here ? "z-10 shadow-2xl ring-1 ring-foreground/40" : drag?.moving && "transition-transform duration-200 ease-out")}
              style={drag?.moving ? { transform: `translateY(${shift}px)`, transition: here && !drag.keyboard ? "none" : undefined } : undefined}
            >
              <ClipCard
                c={c}
                r={r}
                k={k}
                i={i}
                n={n}
                epoch={epoch}
                frameV={frameV}
                lifted={!!here}
                onGrab={(e) => grab(e, i)}
                onHandleKey={(e) => handleKey(e, i)}
                onMove={(to) => {
                  const chained = chainedAfterMove(r, i, to);
                  move(i, to);
                  if (chained) toast(chainedNote(chained));
                }}
                onRemove={() => setVideo((v) => ({ ...v, clips: v.clips.filter((x) => x.id !== k.id) }))}
              />
            </li>
          );
        })}
      </ol>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button size="sm" variant="outline" disabled={anyWorking} onClick={() => setVideo((v) => ({ ...v, clips: [...v.clips, newClip(r)] }))}>
          <Plus aria-hidden /> Add a clip
        </Button>
        <MockTag />
      </div>
    </StepBody>
  );
}

// The clip's name, made from what we see a moment after you stop typing. Click it to name it yourself.
function ClipName({ c, r, k }: { c: Client; r: Reel; k: Clip }) {
  const { updateReel, log } = useStore();
  const [editing, setEditing] = useState(false);
  const [naming, setNaming] = useState(false);
  const prose = proseOf(k.see, c);
  const set = (patch: Partial<Clip>) => updateReel(r.id, (x) => ({ ...x, video: { ...x.video, clips: x.video.clips.map((y) => (y.id === k.id ? { ...y, ...patch } : y)) } }));
  useEffect(() => {
    if (k.nameByHand || !prose || k.namedFrom === prose) return;
    const wait = window.setTimeout(() => {
      setNaming(true);
      const done = window.setTimeout(() => {
        const name = shortName(k.see, c);
        log(`Mock: would ask a small, cheap model for a 2–5 word name for "${prose}". Got "${name}". A fraction of a cent.`);
        set({ name, namedFrom: prose });
        setNaming(false);
      }, 600);
      return () => window.clearTimeout(done);
    }, 900);
    return () => window.clearTimeout(wait);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prose, k.nameByHand, k.namedFrom]);
  if (editing)
    return (
      <Input
        autoFocus
        aria-label="Clip name"
        defaultValue={k.name}
        className="h-7 w-64 text-sm font-semibold"
        onBlur={(e) => {
          const name = e.target.value.trim();
          set(name ? { name, nameByHand: true } : { name: "", nameByHand: false, namedFrom: undefined });
          setEditing(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") setEditing(false);
        }}
      />
    );
  return (
    <button type="button" onClick={() => setEditing(true)} title="Rename" className="flex min-w-0 items-center gap-1.5 rounded text-sm font-semibold outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
      <span className="truncate">{k.name || "Untitled clip"}</span>
      {naming && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" aria-label="Naming" />}
    </button>
  );
}

// One clip's pictures in a row, in the order they play: the start frame, the take, the end frame. Each is a picture
// of a fixed size, so picking one never moves the page. Clicking a frame opens a picker.
function FrameSlot({ title, tag, still, onClick, disabled, locked }: { title: string; tag: string; still: StillProps; onClick: () => void; disabled?: boolean; locked?: boolean }) {
  if (locked)
    return (
      <span className="block min-w-0 space-y-1" title="Clip 1 always starts from the cover's picture.">
        <span className="block whitespace-nowrap text-[0.6875rem] font-medium text-muted-foreground">{title}</span>
        <Still {...still} />
        <span className="block truncate text-xs font-medium">{tag}</span>
        <span className="block text-[0.6875rem] leading-tight text-muted-foreground">Always, for clip 1</span>
      </span>
    );
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={`${title}: ${tag}. Change it.`} className="group min-w-0 space-y-1 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed">
      <span className="block whitespace-nowrap text-[0.6875rem] font-medium text-muted-foreground">{title}</span>
      <span className="relative block">
        <Still {...still} className="transition-colors group-hover:border-foreground/50" />
        {!disabled && <span className="absolute inset-x-1 bottom-1 rounded bg-black/65 py-0.5 text-center text-[0.625rem] font-medium text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">Change</span>}
      </span>
      <span className="block truncate text-xs font-medium" title={tag}>
        {tag}
      </span>
    </button>
  );
}

// A choice in the frame picker that isn't a photo: the cover, the end of the clip before, or "wherever it ends".
function PickTile({ on, still, label, sub, onClick, disabled }: { on: boolean; still: StillProps; label: string; sub?: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" role="radio" aria-checked={on} onClick={onClick} disabled={disabled} className={cn("w-28 space-y-1 rounded-lg border p-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50", on ? "border-foreground ring-1 ring-foreground" : "hover:border-foreground/40")}>
      <span className="relative block">
        <Still {...still} />
        {on && (
          <span className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-foreground text-background">
            <Check className="h-3 w-3" strokeWidth={3} aria-hidden />
          </span>
        )}
      </span>
      <span className="block text-xs font-medium leading-tight">{label}</span>
      {sub && <span className="block text-[0.6875rem] leading-tight text-muted-foreground">{sub}</span>}
    </button>
  );
}

function ClipCard({ c, r, k, i, n, epoch, frameV, lifted, onGrab, onHandleKey, onMove, onRemove }: { c: Client; r: Reel; k: Clip; i: number; n: number; epoch: number; frameV: number; lifted: boolean; onGrab: (e: ReactPointerEvent) => void; onHandleKey: (e: ReactKeyboardEvent) => void; onMove: (to: number) => void; onRemove: () => void }) {
  const { updateReel, runClip, runClipLive, redoVoices, useTake, log } = useStore();
  const model = videoModel(r.video.model);
  const state = clipState(r, k);
  const [shown, setShown] = useState<number | null>(null);
  // Watching a take: just a player. Editing stays on the page.
  const [big, setBig] = useState(false);
  const [picking, setPicking] = useState<"start" | "end" | "ref" | null>(null);
  const set = (patch: Partial<Clip>) => updateReel(r.id, (x) => ({ ...x, video: { ...x.video, clips: x.video.clips.map((y) => (y.id === k.id ? { ...y, ...patch } : y)) } }));
  const { voices } = useStore();
  const said = spoken(k);
  const speakers = speakersOf(c, k);
  const need = linesSeconds(k.lines);
  const tooLong = need > model.maxSeconds;
  const prose = proseOf(k.see, c);
  const problem = picksProblem(r, c, k);
  const refPhotos = refChoices({ prompt: k.see, seen: k.seen, added: k.added }, c, r.uploads);
  const sent = refPhotos.filter((x) => k.checked.includes(x.photo.id));
  const blocked = !prose || missingIn(k.see, c).length > 0 || k.working || !frameV || tooLong || !!problem;
  const photoById = (id: string | null) => (id ? framePhotos(r, c).find((x) => x.photo.id === id) ?? null : null);
  const imageName = (id: string | null) => photoById(id)?.photo.name ?? "an image";
  const st0 = startOf(r, k);
  // The clip before ends on a picked image: this one starts on that image itself, not on a frame of a take.
  const before = i > 0 ? r.video.clips[i - 1] : null;
  const pinnedBefore = before && before.end && model.endFrame ? before.end : null;
  const startText = st0.kind === "cover" ? `the cover's picture (v${r.steps.frame.accepted?.made ?? 0})` : st0.kind === "previous" ? (pinnedBefore ? `${imageName(pinnedBefore)}, the image clip ${i} ends on` : `the last frame of clip ${i}, take ${r.video.clips[i - 1] ? takeInUse(r.video.clips[i - 1]) : 0}, taken from its video for free`) : imageName(st0.id);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // What each frame slot shows.
  const prev = i > 0 ? r.video.clips[i - 1] : null;
  const cov = coverStill(c, r);
  const stillOf = (id: string | null): StillProps => {
    const x = photoById(id);
    return x ? (x.photo.previewUrl ? { src: x.photo.previewUrl } : { mock: 7 }) : { empty: "Pick an image" };
  };
  const prevEnd: StillProps = !prev ? { empty: "No clip before" } : prev.end && photoById(prev.end) ? stillOf(prev.end) : prev.takes ? { src: takeFor(r, i - 1, takeInUse(prev)).last } : { empty: `Clip ${i} isn't made yet` };
  const startImage = st0.kind === "image" ? st0.id : null;
  const startStill: StillProps = st0.kind === "cover" ? cov : st0.kind === "previous" ? prevEnd : stillOf(startImage);
  const startTag = st0.kind === "cover" ? "Cover picture" : st0.kind === "previous" ? `End of clip ${i}` : photoById(startImage)?.photo.name ?? "Pick an image";
  const endStill: StillProps = k.end === null ? { empty: "Wherever it ends" } : stillOf(k.end);
  const endTag = k.end === null ? "Free" : photoById(k.end)?.photo.name ?? "Pick an image";

  const pickImage = (to: "start" | "end") => (id: string, upload?: Photo) => {
    updateReel(r.id, (x) => ({
      ...x,
      uploads: upload ? [...x.uploads, upload] : x.uploads,
      video: { ...x.video, clips: x.video.clips.map((y) => (y.id === k.id ? (to === "start" ? { ...y, start: { kind: "image", id } } : { ...y, end: id }) : y)) },
    }));
    setPicking(null);
  };
  const setSee = (see: Prompt) => updateReel(r.id, (x) => syncClipRefs({ ...x, video: { ...x.video, clips: x.video.clips.map((y) => (y.id === k.id ? { ...y, see } : y)) } }, c, k.id));
  const addRef = (id: string, upload?: Photo) => {
    updateReel(r.id, (x) => ({ ...x, uploads: upload ? [...x.uploads, upload] : x.uploads, video: { ...x.video, clips: x.video.clips.map((y) => (y.id === k.id ? { ...y, added: [...(y.added ?? []), id], checked: y.checked.length < model.refLimit ? [...y.checked, id] : y.checked } : y)) } }));
    setPicking(null);
  };
  const nameOf = (id: string) => c.people.find((p) => p.id === id)?.name ?? "Someone";
  const setLines = (fn: (lines: Clip["lines"]) => Clip["lines"]) => set({ lines: fn(k.lines) });
  // A new line goes to someone in the shot who didn't say the last line, so a back-and-forth fills itself in.
  const addLine = () => {
    const inShot = k.see.flatMap((x) => (x.t === "mention" && x.kind === "person" && c.people.some((p) => p.id === x.id) ? [x.id] : []));
    const last = k.lines[k.lines.length - 1]?.speakerId;
    const pick = inShot.find((id) => id !== last) ?? inShot[0] ?? c.people.find((p) => p.id !== last)?.id ?? c.people[0]?.id;
    if (pick) setLines((ls) => [...ls, newLine(pick)]);
  };
  const make = () => {
    const quoted = said.map((l) => `${nameOf(l.speakerId)} says: "${l.words.trim()}"`).join(" ");
    const convert = speakers.length === 0 ? "No lines, so the clip keeps its own sound." : speakers.length === 1 ? `Then ElevenLabs Voice Changer turns the speech into ${speakers[0].name}'s voice (${speakers[0].voiceId}), keeping its timing.` : `Then speech-to-text times each line against the script, Voice Changer runs once per speaker (${speakers.map((p) => p.name).join(", ")}), and each line's stretch is taken from its speaker's run.`;
    const endOn = k.end ? `, end frame ${imageName(k.end)}` : "";
    const refsText = sent.length ? `, ${sent.length} reference photo${sent.length === 1 ? "" : "s"} (${sent.map((x) => x.photo.name).join(", ")})` : "";
    log(`Mock: would call ${model.name} on Leonardo: start frame ${startText}${endOn}${refsText}, prompt "${prose}${quoted ? ` ${quoted}` : ""} ${PROMPT_RULES}", ${k.seconds} s, ${REEL_SIZE}, 9:16, with sound. ${convert} If the words don't match the lines, or two lines overlap, the clip is made again on its own. No credits used.`);
    setShown(null);
    if (liveOn()) {
      // Who's who for the model: each speaker's name with "the man" or "the woman" from their voice.
      const who = (id: string) => {
        const p = c.people.find((x) => x.id === id);
        const g = voices.find((v) => v.voice_id === p?.voiceId)?.labels.gender;
        return `${p?.name ?? "Someone"}${g === "male" ? " (the man)" : g === "female" ? " (the woman)" : ""}`;
      };
      const lines = said.map((l) => ({ voiceId: c.people.find((p) => p.id === l.speakerId)?.voiceId ?? "", name: nameOf(l.speakerId), words: l.words.trim() }));
      const spoken = said.map((l) => `${who(l.speakerId)} says: "${l.words.trim()}"`).join(" ");
      const silent = said.length ? " Anyone without a line keeps their mouth closed the whole time." : " Nobody speaks.";
      const cv = r.cover;
      const pickedCover = framePhotos(r, c).find((x) => x.photo.id === cv.imageId);
      const coverRef: LiveRef | null = cv.source === "image" ? fileRef(pickedCover?.photo.previewUrl) : cv.generatedIds?.[cv.generated ?? 0] ? { generated: cv.generatedIds[cv.generated ?? 0] } : null;
      const start = st0.kind === "cover" ? coverRef : st0.kind === "previous" ? (pinnedBefore ? fileRef(photoById(pinnedBefore)?.photo.previewUrl) : prev?.takes ? fileRef(takeFor(r, i - 1, takeInUse(prev)).last) : null) : fileRef(photoById(st0.id)?.photo.previewUrl);
      if (!start) {
        log("Real call not made: its starting picture has no file the server can read (an image uploaded in this tab, or a cover made while real calls were off).");
        return;
      }
      const payload = {
        prompt: `${prose}${spoken ? ` ${spoken}` : ""}${silent} ${PROMPT_RULES}`,
        seconds: k.seconds,
        start,
        end: k.end ? fileRef(photoById(k.end)?.photo.previewUrl) ?? undefined : undefined,
        refs: sent.flatMap((x) => fileRef(x.photo.previewUrl) ?? []),
        lines,
      };
      log(`Real call: Kling 4.0 on Leonardo for clip ${i + 1} (${k.seconds} s, 720×1280, with sound)${lines.length ? `, then Voice Changer for ${[...new Set(lines.map((l) => l.name))].join(" and ")}` : ""}.`);
      runClipLive(r.id, k.id, async () => {
        const take = await runLive<LiveTake>("clip", payload);
        log(`Clip ${i + 1} is back: $${take.dollars.toFixed(2)} on Leonardo. It heard: "${take.heard || "(no speech)"}"`);
        return take;
      });
      return;
    }
    runClip(r.id, k.id);
  };
  const hear = () => {
    const synth = window.speechSynthesis;
    if (!synth) return;
    synth.cancel();
    for (const l of said) {
      const v = voices.find((x) => x.voice_id === c.people.find((p) => p.id === l.speakerId)?.voiceId);
      const u = new SpeechSynthesisUtterance(l.words);
      u.rate = 0.98;
      u.pitch = v?.labels.gender === "female" ? 1.2 : 0.85;
      synth.speak(u);
    }
  };
  const arrow = <ArrowRight className="h-3.5 w-3.5 self-center justify-self-center text-muted-foreground/70" aria-hidden />;
  // The latest take's voices: not put on, or put on in a voice someone has since changed in the Profile.
  const first = (p: { name: string }) => p.name.split(" ")[0];
  const names = (ps: { name: string }[]) => ps.map(first).join(" and ");
  const voicesOff = !k.working && k.takes > 0 && !!k.voicesOff && speakers.length > 0;
  const voiceNew = !k.working && voicesChanged(c, k);
  const was = new Map<string, string>(k.voicesOf ? (JSON.parse(k.voicesOf) as [string, string][]) : []);
  const changedVoices = speakers.filter((p) => was.get(p.id) !== p.voiceId);
  const redo = () => redoVoices(r.id, k.id);
  const spin = <Loader2 className="h-4 w-4 animate-spin" aria-hidden />;
  const warn = <AlertTriangle className="h-4 w-4" aria-hidden />;
  return (
    <div className={cn("space-y-3 rounded-lg border p-3 sm:p-4", lifted ? "bg-card" : "bg-background/40")}>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          data-handle
          aria-label={`Move ${k.name || `clip ${i + 1}`}. Space to pick up.`}
          title="Drag to reorder"
          onPointerDown={onGrab}
          onKeyDown={onHandleKey}
          className="-ml-1 cursor-grab touch-none rounded p-0.5 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
        >
          <GripVertical className="h-4 w-4" aria-hidden />
        </button>
        <span className="text-xs tabular-nums text-muted-foreground">{i + 1}</span>
        <ClipName c={c} r={r} k={k} />
        {state !== "made" && state !== "working" && (
          <Tag tone={state === "empty" ? "neutral" : "warning"} icon={state === "empty" ? undefined : AlertTriangle}>
            {CLIP_LABEL[state]}
          </Tag>
        )}
        {state === "made" && voicesOff && (
          <Tag tone="warning" icon={AlertTriangle}>
            Voices not changed
          </Tag>
        )}
        {state === "made" && voiceNew && (
          <Tag tone="warning" icon={AlertTriangle}>
            Voice changed since this take
          </Tag>
        )}
        {state === "made" && speakers.length > 0 && !voicesOff && !voiceNew && (
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            <Check className="h-3.5 w-3.5 text-primary" aria-hidden /> {speakers.length === 1 ? `In ${speakers[0].name.split(" ")[0]}'s voice` : `${speakers.map((p) => p.name.split(" ")[0]).join(" and ")}, each in their own voice`}
          </span>
        )}
        <span className="ml-auto flex items-center gap-0.5">
          <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="Move up" disabled={i === 0} onClick={() => onMove(i - 1)}>
            <ArrowUp aria-hidden />
          </Button>
          <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="Move down" disabled={i === n - 1} onClick={() => onMove(i + 1)}>
            <ArrowDown aria-hidden />
          </Button>
          <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-destructive" aria-label={`Delete clip ${i + 1}`} disabled={n === 1 || k.working} onClick={() => setConfirmDelete(true)}>
            <Trash2 aria-hidden />
          </Button>
        </span>
      </div>

      {k.working && (k.stage === "voices" || k.stage === "redo") && (
        <TakeStrip tone="working" icon={spin} title={<>Changing the voices… <Elapsed from={k.startedAt} /></>}>
          {k.stage === "redo" ? "The video and the lips stay as they are. " : "The clip has arrived. "}About 20 seconds. Keep this tab open until it's done.
        </TakeStrip>
      )}
      {k.working && k.stage === "resume" && (
        <TakeStrip tone="working" icon={spin} title={`Finishing the voices on clip ${i + 1}…`}>
          The tab was closed after the clip arrived. It carries on from there, so the clip isn't made or paid for again.
        </TakeStrip>
      )}
      {k.working && (!k.stage || k.stage === "making") && (
        <TakeStrip tone="working" icon={spin} title={<>Making the clip… <Elapsed from={k.startedAt} /></>}>
          Usually about 2 minutes. You can leave this page: it's here when you come back.
        </TakeStrip>
      )}
      {!k.working && k.failed && (
        <TakeStrip
          tone="warning"
          icon={warn}
          title={`Clip ${i + 1} wasn't made.`}
          actions={
            <Button size="sm" variant="outline" disabled={blocked} onClick={make}>
              Try again
            </Button>
          }
        >
          {k.failed}
          {k.takes ? ` Take ${takeInUse(k)} is still the one in use.` : ""}
        </TakeStrip>
      )}
      {state === "made" && voicesOff && (
        <TakeStrip
          tone="warning"
          icon={warn}
          title="Voices not changed."
          actions={
            <>
              <Button size="sm" variant="ghost" onClick={redo}>
                Redo the voices
              </Button>
              <Button size="sm" variant="outline" disabled={blocked} onClick={make}>
                Generate again
              </Button>
            </>
          }
        >
          The clip didn't say the lines as written, so they couldn't be given to {names(speakers)}. It plays in the model's own voice{speakers.length === 1 ? "" : "s"}.
        </TakeStrip>
      )}
      {state === "made" && voiceNew && (
        <TakeStrip
          tone="warning"
          icon={warn}
          title={`${names(changedVoices) || names(speakers)}'s voice changed in the Profile since this take.`}
          actions={
            <Button size="sm" variant="outline" onClick={redo}>
              Redo the voices
            </Button>
          }
        >
          The take still plays in the old voice. Redoing the voices keeps the video and the lips as they are.
        </TakeStrip>
      )}

      {/* Narrow: the frames, then the fields. Wide: frames beside the fields. Very wide: frames, what we see, what's said. */}
      <div className="grid gap-4 xl:grid-cols-[17.5rem_minmax(0,1fr)] min-[1700px]:grid-cols-[18rem_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="w-full max-w-[20rem] space-y-2 xl:max-w-none">
          <div className={cn("grid items-start gap-1", model.endFrame ? "grid-cols-[minmax(0,1fr)_0.875rem_minmax(0,1fr)_0.875rem_minmax(0,1fr)]" : "grid-cols-[minmax(0,1fr)_0.875rem_minmax(0,1fr)] pr-[33%]")}>
            <FrameSlot title="Start frame" tag={startTag} still={startStill} disabled={k.working} locked={i === 0} onClick={() => setPicking("start")} />
            {arrow}
            <div className="min-w-0 space-y-1">
              <span className="block text-[0.6875rem] font-medium text-muted-foreground">Clip</span>
              {k.working ? (
                <Still empty={<Loader2 className="h-5 w-5 animate-spin" aria-label="Making" />} />
              ) : k.takes ? (
                <button type="button" onClick={() => setBig(true)} aria-label={`Watch take ${shown ?? takeInUse(k)} of ${k.name || `clip ${i + 1}`}`} className="relative block w-full rounded-md outline-none transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring">
                  <Still src={takeFor(r, i, shown ?? takeInUse(k)).first} />
                  <span className="absolute inset-0 flex items-center justify-center" aria-hidden>
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-black/45 text-white">
                      <Play className="h-4 w-4" />
                    </span>
                  </span>
                </button>
              ) : (
                <Still empty="No take yet" />
              )}
              <span className="block truncate text-xs font-medium tabular-nums">{k.working ? (k.stage && k.stage !== "making" ? "Voices…" : "Making…") : k.takes ? `Take ${shown ?? takeInUse(k)} · ${k.seconds} s` : `${k.seconds} s`}</span>
            </div>
            {model.endFrame && (
              <>
                {arrow}
                <FrameSlot title="End frame" tag={endTag} still={endStill} disabled={k.working} onClick={() => setPicking("end")} />
              </>
            )}
          </div>
          {problem && <Hint className="text-warning">{problem}</Hint>}
          <EarlierTakes made={k.takes} current={takeInUse(k)} shown={shown} noun="Take " thumb={(n) => takeFor(r, i, n).first} onShow={setShown} onUse={(t) => (useTake(r.id, k.id, t), setShown(null))} />
        </div>

        <div className="grid min-w-0 content-start gap-1.5">
          <Label>What we see</Label>
          <MentionInput key={`${r.id}-${k.id}-${epoch}`} c={c} label={`What we see in clip ${i + 1}`} value={k.see} onChange={setSee} placeholder="Dale taps the roof cricket and looks up at the camera…" disabled={k.working} />
          <Hint>Added to every prompt: “{PROMPT_RULES}”</Hint>
          <RefStrip
            photos={refPhotos}
            checked={k.checked}
            limit={model.refLimit}
            busy={k.working}
            onToggle={(id) => set({ checked: k.checked.includes(id) ? k.checked.filter((y) => y !== id) : [...k.checked, id] })}
            onAdd={() => setPicking("ref")}
          />
        </div>

        <div className="grid min-w-0 content-start gap-1.5 xl:col-start-2 min-[1700px]:col-start-auto">
          <div className="flex flex-wrap items-center gap-2">
            <Label>What's said</Label>
            <span className={cn("ml-auto text-xs tabular-nums", tooLong ? "font-medium text-destructive" : "text-muted-foreground")}>{said.length ? `About ${need} s` : "Nobody speaks"}</span>
          </div>
          {k.lines.length === 0 ? (
            <p className="rounded-md border border-dashed px-3 py-2 text-[0.8125rem] text-muted-foreground">Nobody speaks. The clip keeps the model's own sound.</p>
          ) : (
            <ul className="space-y-2" aria-label={`Lines in clip ${i + 1}`}>
              {k.lines.map((l, j) => (
                <li key={l.id} className="flex items-start gap-2">
                  <Select value={l.speakerId} onValueChange={(v) => setLines((ls) => ls.map((x) => (x.id === l.id ? { ...x, speakerId: v } : x)))} disabled={k.working}>
                    <SelectTrigger aria-label={`Who says line ${j + 1}`} className="h-9 w-[9.5rem] shrink-0">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {c.people.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Textarea aria-label={`Line ${j + 1}`} rows={1} className="min-h-9 min-w-0 flex-1 resize-none py-1.5 [field-sizing:content]" value={l.words} disabled={k.working} placeholder="The exact words" onChange={(e) => setLines((ls) => ls.map((x) => (x.id === l.id ? { ...x, words: e.target.value } : x)))} />
                  <Button size="icon" variant="ghost" className="h-9 w-9 shrink-0 text-muted-foreground hover:text-destructive" aria-label={`Remove line ${j + 1}`} disabled={k.working} onClick={() => setLines((ls) => ls.filter((x) => x.id !== l.id))}>
                    <Trash2 aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="ghost" className="h-8 px-2" disabled={k.working || c.people.length === 0} onClick={addLine}>
              <Plus aria-hidden /> Add a line
            </Button>
            {said.length > 0 && (
              <Button size="sm" variant="ghost" className="h-8 px-2 text-muted-foreground" onClick={hear}>
                <Play aria-hidden /> Hear the lines
              </Button>
            )}
            {c.people.length === 0 && <Hint>Only people speak. Add one in the Profile.</Hint>}
          </div>
          {tooLong && <Hint className="text-destructive">Too long for one clip ({model.name} makes up to {model.maxSeconds} s). Move a line to a new clip.</Hint>}

          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 border-t pt-3">
            <Label htmlFor={`len-${k.id}`} className="shrink-0">
              Length <span className="font-normal tabular-nums text-muted-foreground">{k.seconds} s</span>
            </Label>
            <input id={`len-${k.id}`} type="range" min={model.minSeconds} max={model.maxSeconds} step={1} disabled={k.working} value={k.seconds} onChange={(e) => set({ seconds: Number(e.target.value) })} className="h-8 w-36 accent-[hsl(var(--foreground))]" />
            {!tooLong && need > k.seconds && <Hint className="text-warning">The lines need about {need} s.</Hint>}
            <span className="ml-auto flex items-center gap-2">
              {!k.working && k.takes > 0 && speakers.length > 0 && (
                <Button size="sm" variant="ghost" disabled={state !== "made"} title={state === "made" ? "The same video and lips, with each speaker's voice put on again" : "The clip is out of date, so it has to be made again: the lips are part of the video"} onClick={redo}>
                  <Volume2 aria-hidden /> Redo the voices
                </Button>
              )}
              {!k.working && (
                <Button size="sm" variant={k.takes ? "outline" : "default"} disabled={blocked} onClick={make}>
                  {k.takes ? "Generate again" : "Generate"}
                </Button>
              )}
            </span>
          </div>
        </div>
      </div>

      <PickDialog
        open={picking === "start"}
        onOpenChange={(o) => !o && setPicking(null)}
        title={`Start frame of clip ${i + 1}`}
        note="The exact first frame. The clip carries on from it."
      >
        <div className="flex flex-wrap gap-3" role="radiogroup" aria-label="Start from">
          <PickTile on={st0.kind === "cover"} still={cov} label="The cover's picture" sub={cov.name} onClick={() => (set({ start: { kind: "cover" } }), setPicking(null))} />
          {i > 0 && <PickTile on={st0.kind === "previous"} still={prevEnd} label={`End of clip ${i}`} sub="Its last frame, so the two join up" onClick={() => (set({ start: { kind: "previous" } }), setPicking(null))} />}
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium">Or an image</p>
          <PhotoPicker c={c} r={r} value={startImage} label={`Image clip ${i + 1} starts from`} height="h-[min(20rem,40vh)]" onPick={pickImage("start")} />
        </div>
      </PickDialog>

      <PickDialog open={picking === "end"} onOpenChange={(o) => !o && setPicking(null)} title={`End frame of clip ${i + 1}`} note="Most clips leave this free. Pick an image for a planned pose or a transition: the clip moves to it by its last frame.">
        <div className="flex flex-wrap gap-3" role="radiogroup" aria-label="End on">
          <PickTile on={k.end === null} still={{ empty: "Wherever it ends" }} label="Wherever it ends" sub="The default" onClick={() => (set({ end: null }), setPicking(null))} />
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium">Or an image</p>
          <PhotoPicker c={c} r={r} value={k.end || null} label={`Image clip ${i + 1} ends on`} height="h-[min(20rem,40vh)]" onPick={pickImage("end")} />
        </div>
      </PickDialog>

      <PickDialog open={picking === "ref"} onOpenChange={(o) => !o && setPicking(null)} title={`Add a reference photo to clip ${i + 1}`} note="Sent so the model knows what someone or something looks like. It isn't a frame of the video.">
        <PhotoPicker c={c} r={r} value={null} label="Reference photo to add" exclude={refPhotos.map((x) => x.photo.id)} onPick={addRef} />
      </PickDialog>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{k.name || `Clip ${i + 1}`}”?</AlertDialogTitle>
            <AlertDialogDescription>
              Its {k.takes ? `${k.takes} take${k.takes === 1 ? "" : "s"}, ` : ""}lines and pictures go with it.{staleAfter(r, r.video.clips.filter((x) => x.id !== k.id)).some((x) => x.id === r.video.clips[i + 1]?.id) ? ` Clip ${i + 2} starts where this one ends, so it will need making again.` : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep clip</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={onRemove}>
              Delete clip
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Dialog open={big} onOpenChange={setBig}>
        <DialogContent className="w-auto max-w-[calc(100vw-2rem)] gap-3 p-4">
          <DialogTitle className="pr-8 text-base">
            {k.name || `Clip ${i + 1}`} <span className="font-normal text-muted-foreground">· take {shown ?? takeInUse(k)} · {k.seconds} s</span>
          </DialogTitle>
          <div className="h-[min(78vh,52rem)] aspect-[9/16]">
            <MockMedia kind="video" version={(shown ?? takeInUse(k)) * 3 + i} label={`Take ${shown ?? takeInUse(k)}`} seconds={k.seconds} className="h-full w-auto" take={takeFor(r, i, shown ?? takeInUse(k))} big />
          </div>
          {said.length > 0 && (
            <ul className="max-w-[min(78vh,52rem)] space-y-1 text-sm">
              {said.map((l) => (
                <li key={l.id}>
                  <span className="font-medium">{nameOf(l.speakerId).split(" ")[0]}:</span> <span className="text-muted-foreground">“{l.words.trim()}”</span>
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// Earlier takes stay with the reel but folded away. Show one, then make it the current take if it's better.
function EarlierTakes({ made, current, shown, noun, onShow, onUse, thumb }: { made: number; current: number; shown: number | null; noun: string; onShow: (n: number | null) => void; onUse: (n: number) => void; thumb?: (n: number) => string }) {
  if (made < 2) return null;
  // Every take but the one in use, newest first.
  const earlier = Array.from({ length: made }, (_, i) => made - i).filter((n) => n !== current);
  return (
    <details className="text-[0.8125rem]">
      <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Earlier takes ({earlier.length})</summary>
      <ul className="mt-1.5 divide-y rounded-md border">
        {earlier.map((n) => (
          <li key={n} className={cn("flex items-center gap-2 px-2.5 py-1.5", shown === n && "bg-accent")}>
            {thumb && <img src={thumb(n)} alt="" className="h-12 w-[1.6875rem] shrink-0 rounded border object-cover" />}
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

// ---- 4. Overlay: what code lays on top of the clips, and the music under them ----

// The moment buttons under a reel preview.
const MOMENTS: { key: Moment; text: string }[] = [
  { key: "hook", text: "Start" },
  { key: "main", text: "Throughout" },
  { key: "end", text: "End card" },
];

function ReelPreview({ c, r, moment, setMoment }: { c: Client; r: Reel; moment: Moment; setMoment: (m: Moment) => void }) {
  const [app, setApp] = useApp("facebook");
  const [bigAt, setBigAt] = useState<number | null>(null);
  const has = (r.video.clips[0]?.takes ?? 0) > 0;
  return (
    <div className="space-y-2">
      {has ? <ReelPlayer c={c} r={r} app={app} moment={moment} setMoment={setMoment} onEnlarge={setBigAt} /> : <Placeholder>No clips yet.</Placeholder>}
      <div className="flex justify-center">
        <Choice label="Jump to" value={moment} options={MOMENTS} onChange={setMoment} />
      </div>
      <AppPicker value={app} onChange={setApp} plain={{ text: "No app", icon: "none" }} />
      <Dialog open={bigAt !== null} onOpenChange={(o) => !o && setBigAt(null)}>
        <DialogContent className="w-auto max-w-[calc(100vw-2rem)] gap-3 p-4">
          <DialogTitle className="pr-8 text-base">
            {reelTitle(r)} <span className="font-normal text-muted-foreground">{app ? `· as seen in ${app[0].toUpperCase()}${app.slice(1)}` : ""}</span>
          </DialogTitle>
          <div className="w-[min(calc((100vh-12rem)*9/16),30rem)]">{bigAt !== null && <ReelPlayer c={c} r={r} app={app} moment={moment} setMoment={setMoment} startAt={bigAt} autoPlay />}</div>
          <div className="flex justify-center">
            <Choice label="Jump to" value={moment} options={MOMENTS} onChange={setMoment} />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function OverlayStep(p: StepProps) {
  const { c, r, go } = p;
  const { updateReel } = useStore();
  const [moment, setMoment] = useState<Moment>("hook");
  const ov = overlayOf(c, r);
  const spec = REEL_KINDS.presenter;
  const saidAt = numberSaidIn(c, r);
  const set = (patch: Partial<Reel["overlay"]>) => updateReel(r.id, (x) => ({ ...x, overlay: { ...x.overlay, ...patch } }));
  const logo = c.brand.logos.find((l) => /light/i.test(l.label ?? "")) ?? c.brand.logos[0];
  const onOff = (id: string, on: boolean, setOn: (v: boolean) => void, label: string) => <Switch id={id} checked={on} onCheckedChange={setOn} aria-label={label} />;
  const phone = c.business.phones[0]?.value;
  const firstLine = r.video.clips.flatMap((k) => spoken(k))[0];

  // Each row: what it is, what it does, and its switch. Everything here can be turned off.
  type Row = { part: string; what: ReactNode; control: ReactNode };
  const groups: { moment: Moment; title: string; rows: Row[] }[] = [
    {
      moment: "hook",
      title: "Start",
      rows: [
        {
          part: "Hook",
          what: (
            <>
              {r.overlay.hook ? <>{ov.hook ? `“${ov.hook}”` : <span className="text-warning">No hook</span>}, as designed in </> : <>Off. Turn it on in </>}
              <button type="button" onClick={() => go("frame")} className="underline underline-offset-2 hover:text-foreground">
                Cover
              </button>
              {r.overlay.hook ? ". On screen from the start, then it goes." : "."}
              {r.overlay.hook && <span className="mt-2 flex items-center gap-3">
                <input
                  type="range"
                  aria-label="How long the hook stays on screen"
                  min={1}
                  max={8}
                  step={0.5}
                  value={r.overlay.hookSeconds}
                  disabled={!r.overlay.hook}
                  onChange={(e) => set({ hookSeconds: Number(e.target.value) })}
                  className="h-6 min-w-0 max-w-[16rem] flex-1 accent-[hsl(var(--foreground))]"
                />
                <span className="w-24 text-xs tabular-nums text-foreground">Gone at {r.overlay.hookSeconds} s</span>
              </span>}
            </>
          ),
          control: null,
        },
      ],
    },
    {
      moment: "main",
      title: "Throughout",
      rows: [
        {
          part: "Subtitles",
          what: firstLine ? <>The words people say, written under them as they say them, like “{firstLine.words.trim().split(" ").slice(0, 6).join(" ")}…”. They come from the lines in Video, so there's nothing to type.</> : "Nobody speaks in the clips, so there's nothing to show.",
          control: onOff("subtitles", r.overlay.subtitles, (v) => set({ subtitles: v }), "Subtitles"),
        },
        { part: "Logo in the corner", what: logo ? `Top right, from when the hook goes${r.overlay.hook ? ` (${r.overlay.hookSeconds} s)` : ""}.` : <span className="text-warning">No logo in the Profile.</span>, control: onOff("logo", r.overlay.logo, (v) => set({ logo: v }), "Logo in the corner") },
        {
          part: "Phone in the corner",
          what: phone ? `“Give Us a Call” with ${phone}, bottom right, ${saidAt >= 0 ? `from when it's said in clip ${saidAt + 1}` : `from when the hook goes${r.overlay.hook ? ` (${r.overlay.hookSeconds} s)` : ""}`}. This isn't the end card.` : <span className="text-warning">No phone in the Profile.</span>,
          control: onOff("badge", r.overlay.badge, (v) => set({ badge: v }), "Phone in the corner"),
        },
        { part: "Music", what: <MusicPick r={r} onChange={(music) => set({ music })} />, control: null },
      ],
    },
    {
      moment: "end",
      title: "End card",
      rows: [{ part: "End card", what: `The last ${spec.endSeconds} s: logo, phone, email and website on the brand colour.`, control: onOff("end-card", r.overlay.endCard, (v) => set({ endCard: v }), "End card") }],
    },
  ];

  return (
    <StepBody {...p} step="overlay">
      <PreviewLayout
        preview={
          <div className="space-y-2">
            <ReelPreview c={c} r={r} moment={moment} setMoment={setMoment} />
          </div>
        }
      >
        <Hint>Laid on top of the clips by code, the same way every time. Pick an app under the preview to see its own buttons and caption on top.</Hint>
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
                {moment === g.moment && <span className="ml-auto text-xs text-muted-foreground">In the preview</span>}
              </button>
              {g.rows.map((x) => (
                // Touching a row shows its moment, so what the switch changes is in the preview.
                <div key={x.part} onClickCapture={() => setMoment(g.moment)} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 border-t px-3 py-2.5 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium">{x.part}</p>
                    <p className="text-[0.8125rem] text-muted-foreground">{x.what}</p>
                  </div>
                  <div className="justify-self-end">{x.control}</div>
                </div>
              ))}
            </section>
          ))}
        </div>
      </PreviewLayout>
    </StepBody>
  );
}

// ---- 5. Finish: the result, where each part came from, and the download. No settings. ----

// Where a part came from: a step of this reel, or a section of the client's Profile.
function From({ step, hash, c, go, children }: { step?: StepKey; hash?: string; c: Client; go: (k: StepKey) => void; children: ReactNode }) {
  const cls = "inline-flex max-w-full items-center gap-1 rounded border bg-muted/40 px-1.5 py-0.5 text-xs font-medium text-muted-foreground hover:border-foreground/40 hover:text-foreground";
  if (step)
    return (
      <button type="button" onClick={() => go(step)} className={cls}>
        <span className="truncate">
          Step {stepIndex(step) + 1} · {STEPS[stepIndex(step)].title}
          {children ? <> · {children}</> : null}
        </span>
      </button>
    );
  return (
    <Link to={profilePath(c, hash ?? "")} className={cls}>
      <span className="truncate">Profile · {children}</span>
    </Link>
  );
}

function Thumb({ src, wide }: { src?: string; wide?: boolean }) {
  if (!src) return null;
  return <img src={src} alt="" className={cn("shrink-0 rounded border bg-muted object-cover", wide ? "h-8 w-8 object-contain" : "h-10 w-[1.375rem]")} />;
}

function FinishStep(p: StepProps) {
  const { c, r, go } = p;
  const { log } = useStore();
  const [moment, setMoment] = useState<Moment>("hook");
  const [exporting, setExporting] = useState<number | null>(null);
  const ov = overlayOf(c, r);
  const spec = REEL_KINDS.presenter;
  const clipsSec = reelSeconds(r);
  const startSec = 0;
  const saidAt = numberSaidIn(c, r);
  const endSec = r.overlay.endCard ? spec.endSeconds : 0;
  const total = startSec + clipsSec + endSec;
  const ready = STEPS.slice(0, -1).every((x) => viewOf(r, x.key) === "done");
  const file = `${c.id}-${reelTitle(r).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}.mp4`;
  const voiced = [...new Set(r.video.clips.flatMap((k) => speakersOf(c, k)))];
  const cov = coverStill(c, r);
  const coverFrom = r.cover.source === "image" ? framePhotos(r, c).find((x) => x.photo.id === r.cover.imageId) : null;
  const logoLight = c.brand.logos.find((l) => /light/i.test(l.label ?? "")) ?? c.brand.logos[0];
  const logoDark = c.brand.logos.find((l) => /dark/i.test(l.label ?? "")) ?? c.brand.logos[0];
  const music = r.overlay.music ? `${r.overlay.music.name}, fitted to ${mmss(total)}` : "No music";
  const off = <span className="text-muted-foreground">Off</span>;

  type Row = { part: string; what: ReactNode; from: ReactNode };
  const groups: { moment: Moment | null; title: string; when: string; rows: Row[] }[] = [
    {
      moment: "hook",
      title: "Start",
      when: `0–${r.overlay.hookSeconds} s`,
      rows: [
        {
          part: "Cover",
          what: (
            <span className="flex items-center gap-2">
              <Thumb src={cov.src} />
              <span className="min-w-0">
                {coverFrom ? `${coverFrom.photo.name}, ${coverFrom.owner}'s photo${r.cover.crop.zoom > 1 ? ", zoomed" : ""}` : cov.name}
                <span className="block text-xs text-muted-foreground">The first picture, with the hook: what the profile shows</span>
              </span>
            </span>
          ),
          from: (
            <From c={c} go={go} step="frame">
              {null}
            </From>
          ),
        },
        { part: "Hook", what: !r.overlay.hook ? off : ov.hook ? `“${ov.hook}”` : <span className="text-warning">None</span>, from: <From c={c} go={go} step="words">Hook</From> },
      ],
    },
    {
      moment: "main",
      title: "Throughout",
      when: `${startSec}–${startSec + clipsSec} s`,
      rows: [
        { part: "Clips", what: `${r.video.clips.length} clips, ${clipsSec} s, in order: ${r.video.clips.map((k, i) => k.name || `Clip ${i + 1}`).join(" · ")}`, from: <From c={c} go={go} step="video">{null}</From> },
        { part: "Voices", what: voiced.length ? voiced.map((x) => x.name).join(", ") : "Nobody speaks", from: <From c={c} go={go} hash="people">People</From> },
        { part: "Subtitles", what: r.overlay.subtitles ? "The words people say, under them as they say them" : off, from: <From c={c} go={go} step="video">Lines</From> },
        {
          part: "Logo in the corner",
          what: !r.overlay.logo ? off : (
            <span className="flex items-center gap-2">
              <Thumb src={logoLight?.previewUrl} wide />
              {logoLight ? logoLight.value : <span className="text-warning">None</span>}
            </span>
          ),
          from: <From c={c} go={go} hash="brand">Brand</From>,
        },
        { part: "Phone in the corner", what: !r.overlay.badge ? off : c.business.phones[0] ? `${c.business.phones[0].value}${saidAt >= 0 ? `, from clip ${saidAt + 1}` : ""}` : <span className="text-warning">No phone</span>, from: <From c={c} go={go} hash="business">Business</From> },
        { part: "Music", what: music, from: <From c={c} go={go} step="overlay">{null}</From> },
      ],
    },
    {
      moment: "end",
      title: "End card",
      when: r.overlay.endCard ? `last ${spec.endSeconds} s` : "off",
      rows: r.overlay.endCard
        ? [
            {
              part: "Logo",
              what: (
                <span className="flex items-center gap-2">
                  <Thumb src={logoDark?.previewUrl} wide />
                  {logoDark?.value ?? "None"}
                </span>
              ),
              from: <From c={c} go={go} hash="brand">Brand</From>,
            },
            { part: "Contact", what: [ov.phone, ov.email, ov.website].filter(Boolean).join(" · "), from: <From c={c} go={go} hash="business">Business</From> },
            {
              part: "Colours",
              what: (
                <span className="inline-flex flex-wrap gap-3 tabular-nums">
                  {[ov.main, ov.accent].map((hex) => (
                    <span key={hex} className="inline-flex items-center gap-1.5">
                      <span className="h-3.5 w-3.5 rounded-sm border" style={{ background: hex }} aria-hidden /> {hex}
                    </span>
                  ))}
                </span>
              ),
              from: <From c={c} go={go} hash="brand">Brand</From>,
            },
          ]
        : [{ part: "End card", what: off, from: <From c={c} go={go} step="overlay">{null}</From> }],
    },
  ];

  // The export runs in this browser: join the clips, lay the overlay on top, encode the file. No render service.
  // The prototype plays the reel into a canvas and records it, so it takes as long as the reel.
  const tl = useTimeline(c, r);
  const exportMp4 = async () => {
    log(`Exporting ${file} in this browser: ${r.video.clips.length} clips joined with hard cuts${r.overlay.music ? `, ${r.overlay.music.name} under them` : ""}${r.overlay.hook ? ", the hook" : ""}${r.overlay.subtitles ? ", subtitles" : ""}${r.overlay.logo ? ", logo" : ""}${r.overlay.badge ? ", phone in the corner" : ""}${r.overlay.endCard ? ", end card" : ""}. ${REEL_PIXELS}, ${clock(tl.total)}. Nothing is uploaded.`);
    setExporting(0);
    try {
      const { blob, ext } = await recordReel(await planOf(c, r, tl), (t) => setExporting(Math.round((t / tl.total) * 100)));
      const name = file.replace(/\.mp4$/, `.${ext}`);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = name;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
      toast.success(`${name} downloaded`);
    } catch (e) {
      toast.error(`The export failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setExporting(null);
    }
  };

  return (
    <StepBody {...p} step="finish">
      <PreviewLayout
        preview={
          <div className="space-y-2">
            <ReelPreview c={c} r={r} moment={moment} setMoment={setMoment} />
            <p className="text-center text-xs tabular-nums text-muted-foreground">
              {clock(tl.total)} · {REEL_PIXELS}
            </p>
          </div>
        }
      >
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={!ready || exporting !== null} onClick={() => void exportMp4()}>
            {exporting !== null ? <Loader2 className="animate-spin" aria-hidden /> : <Download aria-hidden />} {exporting !== null ? "Exporting…" : "Download MP4"}
          </Button>
          <span className="text-xs tabular-nums text-muted-foreground">{file}</span>
          {!ready && <Hint>A step before this one is out of date.</Hint>}
        </div>
        {exporting !== null && (
          <div className="grid max-w-sm gap-1.5">
            <Progress value={exporting} aria-label="Export progress" className="h-1.5" />
            <Hint>Making the file in this browser: it plays the reel through once ({clock(tl.total)}). Keep this tab in front.</Hint>
          </div>
        )}

        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Where each part comes from</h3>
          <div className="divide-y overflow-hidden rounded-md border">
            {groups.map((g) => (
              <section key={g.title} aria-label={g.title}>
                <button
                  type="button"
                  onClick={() => g.moment && setMoment(g.moment)}
                  aria-pressed={moment === g.moment}
                  className={cn("flex w-full items-baseline gap-2 px-3 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring", moment === g.moment ? "bg-accent" : "bg-muted/40 hover:bg-accent/60")}
                >
                  <span className="text-sm font-semibold">{g.title}</span>
                  <span className="text-xs tabular-nums text-muted-foreground">{g.when}</span>
                  {moment === g.moment && <span className="ml-auto text-xs text-muted-foreground">In the preview</span>}
                </button>
                <dl>
                  {g.rows.map((x) => (
                    <div key={x.part} className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-1 border-t px-3 py-2 text-sm sm:grid-cols-[6.5rem_minmax(0,1fr)_minmax(0,12rem)]">
                      <dt className="text-muted-foreground">{x.part}</dt>
                      <dd className="min-w-0">{x.what}</dd>
                      <dd className="col-start-2 min-w-0 sm:col-start-auto sm:justify-self-end">{x.from}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold">Post caption</h3>
            <span className="text-xs text-muted-foreground">Not in the video. Paste it under the reel when you post it.</span>
            <span className="ml-auto">
              <From c={c} go={go} step="words">
                Post caption
              </From>
            </span>
          </div>
          <p className="whitespace-pre-wrap rounded-md bg-muted/40 px-3 py-2 text-sm">{r.words.caption}</p>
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
      </PreviewLayout>
    </StepBody>
  );
}

// The first clip whose lines say the Profile's phone number (its last 7 digits), or -1.
function numberSaidIn(c: Client, r: Reel) {
  const digits = c.business.phones[0]?.value.replace(/\D/g, "").slice(-7);
  if (!digits) return -1;
  return r.video.clips.findIndex((k) => spoken(k).some((l) => l.words.replace(/\D/g, "").includes(digits)));
}

// The reel's full length: the clips and the end card.
const reelTotal = (r: Reel) => reelSeconds(r) + (r.overlay.endCard ? REEL_KINDS.presenter.endSeconds : 0);
const mmss = (n: number) => `${Math.floor(n / 60)}:${String(Math.round(n % 60)).padStart(2, "0")}`;

// Music is uploaded, never edited. Code fits it to the reel: a longer track is cut to the reel's length and fades out
// over the last 2 s, a shorter one fades out at its own end, and it always sits quieter under the voices.
function MusicPick({ r, onChange }: { r: Reel; onChange: (m: Reel["overlay"]["music"]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const m = r.overlay.music;
  const total = reelTotal(r);
  const pick = (f: File) => {
    const url = URL.createObjectURL(f);
    const a = new Audio(url);
    a.onloadedmetadata = () => onChange({ name: f.name, seconds: a.duration, url });
  };
  return (
    <span className="block space-y-2">
      <input ref={input} type="file" accept="audio/*" className="hidden" onChange={(e) => e.target.files?.[0] && pick(e.target.files[0])} />
      {m ? (
        <>
          <span className="block">
            <span className="font-medium text-foreground">{m.name}</span> · {mmss(m.seconds)}.{" "}
            {m.seconds > total + 0.5 ? `The reel is ${mmss(total)}, so it uses the first ${mmss(total)} and fades out over the last 2 s.` : m.seconds < total - 0.5 ? `It's shorter than the reel (${mmss(total)}), so it fades out at ${mmss(m.seconds)} and the rest has no music.` : "It's the reel's length."}{" "}
            It plays quieter under the voices.
          </span>
          {m.url && <audio src={m.url} controls className="h-8 w-full max-w-xs" />}
          <span className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => input.current?.click()}>
              <Upload aria-hidden /> Replace
            </Button>
            <Button size="sm" variant="ghost" onClick={() => onChange(null)}>
              Remove
            </Button>
          </span>
        </>
      ) : (
        <>
          <span className="block">No music. Any length works: it's cut or faded to fit the reel, and plays quieter under the voices.</span>
          <Button size="sm" variant="outline" onClick={() => input.current?.click()}>
            <Upload aria-hidden /> Upload music
          </Button>
        </>
      )}
    </span>
  );
}
