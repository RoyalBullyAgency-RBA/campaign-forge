import {
  createFileRoute,
  Link,
  notFound,
  useBlocker,
  useHydrated,
  useNavigate,
  useRouter,
} from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Check, ImageIcon, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { deleteReel, reelPage, saveWords, type ReelPage, type SavedFirst } from "@/functions/reels";
import { APP_NAME } from "@/lib/app-name";
import {
  NO_WORDS,
  openStep,
  reelTitle,
  STEP_SEARCH,
  STEP_TITLE,
  STEPS,
  VIEW_LABEL,
  viewOf,
  whereItIs,
  wordsDrafted,
  wordsMissing,
  WORDS_LENGTH,
  type SavedSteps,
  type StepKey,
  type StepView,
  type Words,
} from "@/lib/reels";
import { showError } from "@/lib/show-error";
import { formatAgo, formatMoment } from "@/lib/time";
import { cn } from "@/lib/utils";
import { useTimeZone } from "@/ui/me-context";
import { HELP } from "@/ui/page";

// One reel, made in five steps down the left: Words, Cover, Video, Overlay and Finish. A step
// opens once the steps before it are done, and any step reached can be gone back to. Each step is
// saved on its own; what's on a step until then is a draft, seen only inside that step, so the
// reel's title, where it is and when it was last edited are what was saved. Leaving a step with a
// draft, wherever it's left from, asks first; closing the tab shows only the browser's own box.
// `?step=cover` opens a step; without it, the reel opens on the step it's at.
export const Route = createFileRoute("/_team/clients/$client/reels/$reel")({
  validateSearch: STEP_SEARCH,
  loader: async ({ context, params }) => {
    if (!context.page) return null;
    const page = await reelPage({ data: { client: params.client, reel: params.reel } });
    if (!page) {
      // An address with no such reel of this client, as a mistyped one or one deleted.
      notFound({ throw: true });
      throw new Error("notFound() throws when it's asked to.");
    }
    return page;
  },
  head: ({ loaderData }) => ({
    meta: [{ title: `${loaderData ? `${reelTitle(loaderData.reel.words)} · ` : ""}${APP_NAME}` }],
  }),
  component: ReelEditor,
});

type Reel = ReelPage["reel"];

/** Whether each of the reel's steps was saved. */
const savedOf = (reel: Reel): SavedSteps => ({
  words: reel.steps.words.savedAt !== null,
  cover: reel.steps.cover.savedAt !== null,
  video: reel.steps.video.savedAt !== null,
  overlay: reel.steps.overlay.savedAt !== null,
  finish: reel.steps.finish.savedAt !== null,
});

function ReelEditor() {
  const { page } = Route.useRouteContext();
  const loaded = Route.useLoaderData();
  // Only a teammate sees a client's page, and the client's route found it for them.
  if (!page || !loaded) return null;
  // The page starts again from what was saved each time its words are saved, so the words shown
  // are the saved ones until they're changed again.
  return (
    <Editor
      key={`${loaded.reel.id}-${loaded.reel.steps.words.version}`}
      client={page.client}
      loaded={loaded}
    />
  );
}

/** What a step's save that was refused says: who saved it first, and when. */
const savedFirstText = (first: SavedFirst, timeZone: string) =>
  `${first.by ?? "Someone"} saved ${STEP_TITLE[first.step]} at ${formatMoment(
    new Date(first.at),
    timeZone,
  )}. Yours wasn't saved.`;

function Editor({ client, loaded }: { client: { id: string; name: string }; loaded: ReelPage }) {
  const { reel, readAt } = loaded;
  const router = useRouter();
  const navigate = useNavigate();
  const timeZone = useTimeZone();
  const asked = Route.useSearch().step;
  const saved = savedOf(reel);
  // A step not reached yet can't be opened, even by its address: the reel opens where it is.
  const at = openStep(saved, asked);
  const go = (step: StepKey, saved = false) =>
    // A step just saved has no draft left to ask about, though the page still holds what it read.
    navigate({ to: ".", search: { step }, resetScroll: false, ignoreBlocker: saved });
  // A move a draft holds up, where the person stays, never ends, so a button that moves between
  // steps starts the move and is free again at once, rather than waiting on it.
  const move = (step: StepKey) => {
    void go(step);
  };

  const savedWords = reel.words ?? NO_WORDS;
  const [words, setWords] = useState<Words>(savedWords);
  const drafted = wordsDrafted(words, savedWords);

  /** Saves the words over the version read. Whether they were: a teammate's later save wins. */
  const saveTheWords = async (): Promise<boolean> => {
    const result = await saveWords({
      data: { reel: reel.id, version: reel.steps.words.version, words },
    });
    if (!result.ok) showError(savedFirstText(result.error, timeZone));
    return result.ok;
  };

  const keepWords = async (onward: boolean) => {
    if (!(await saveTheWords())) return;
    if (onward) await go("cover", true);
    await router.invalidate();
  };

  /** Puts the words back as they were saved, with a Redo that puts these back: Words' only. */
  const undoWords = () => {
    const undone = words;
    setWords(savedWords);
    return toast("Changes to Words undone", {
      duration: 10_000,
      action: { label: "Redo", onClick: () => setWords(undone) },
    });
  };

  const title = reelTitle(reel.words);
  return (
    <>
      <Link
        to="/clients/$client/reels"
        params={{ client: client.id }}
        className={cn(
          HELP,
          "mb-3 inline-flex items-center gap-1.5 rounded-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
        )}
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
        {client.name} reels
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-4 pb-6">
        <div className="min-w-0">
          <h1 className="truncate text-xl font-semibold leading-7 tracking-tight">{title}</h1>
          <p className={cn(HELP, "mt-0.5")}>
            {whereItIs(saved)} · Last edited{" "}
            {formatAgo(new Date(reel.editedAt), new Date(readAt), timeZone)}
          </p>
        </div>
        <DeleteReel client={client} reel={reel.id} title={title} />
      </div>
      <div className="grid gap-6 lg:grid-cols-[14rem_minmax(0,1fr)] xl:gap-8">
        <div className="space-y-6 lg:sticky lg:top-[6rem] lg:self-start">
          <StepNav saved={saved} at={at} go={move} />
          <ReelSoFar />
        </div>
        <section aria-label="Reel steps" className="min-w-0 self-start rounded-lg border bg-card">
          {at === "words" ? (
            <WordsStep
              view={viewOf(saved, "words")}
              words={words}
              drafted={drafted}
              onChange={setWords}
              keep={keepWords}
              undo={undoWords}
              next={() => move("cover")}
            />
          ) : (
            <LaterStep step={at} view={viewOf(saved, at)} back={move} />
          )}
        </section>
      </div>
      {/* Only Words has anything of its own to change yet, so only Words has a draft to ask about. */}
      <LeaveDraft
        step="words"
        drafted={at === "words" && drafted}
        stays={(search) => openStep(saved, STEP_SEARCH.parse(search).step) === at}
        missing={wordsMissing(words)}
        undo={() => setWords(savedWords)}
        save={saveTheWords}
      />
    </>
  );
}

/** The five steps down the left: a done one ticked, one not reached yet greyed out and shut. */
function StepNav({
  saved,
  at,
  go,
}: {
  saved: SavedSteps;
  at: StepKey;
  go: (step: StepKey) => void;
}) {
  return (
    <nav
      aria-label="Steps"
      className="flex gap-1 overflow-x-auto lg:flex-col lg:gap-0.5 lg:overflow-visible"
    >
      {STEPS.map((step, index) => {
        const view = viewOf(saved, step);
        const here = step === at;
        const before = STEPS[index - 1];
        return (
          <Button
            key={step}
            variant="ghost"
            disabled={view === "locked"}
            onClick={() => go(step)}
            aria-current={here ? "step" : undefined}
            title={view === "locked" && before ? `Opens after ${STEP_TITLE[before]}` : undefined}
            className={cn(
              "h-8 shrink-0 justify-start gap-2.5 px-2.5 text-left font-normal disabled:opacity-100",
              here
                ? "bg-accent font-medium text-accent-foreground"
                : view === "locked"
                  ? "text-muted-foreground/70"
                  : "text-muted-foreground hover:text-foreground",
            )}
          >
            <StepMark number={index + 1} view={view} />
            <span className="sr-only">{VIEW_LABEL[view]}: </span>
            <span className="min-w-0 flex-1 truncate">{STEP_TITLE[step]}</span>
          </Button>
        );
      })}
    </nav>
  );
}

/** A step's mark in the list: a filled tick once it's done, its number until then. */
function StepMark({ number, view }: { number: number; view: StepView }) {
  if (view === "done") {
    return (
      <span
        aria-hidden
        className="flex h-[1.125rem] w-[1.125rem] shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"
      >
        <Check className="h-3 w-3" strokeWidth={3.5} />
      </span>
    );
  }
  return (
    <span
      aria-hidden
      className={cn(
        "flex h-[1.125rem] w-[1.125rem] shrink-0 items-center justify-center rounded-full border text-[0.625rem] font-semibold tabular-nums",
        view === "locked" ? "border-dashed border-muted-foreground/60" : "border-current",
      )}
    >
      {number}
    </span>
  );
}

/** The small player for everything made so far, under the steps. Nothing is made in Words. */
function ReelSoFar() {
  return (
    <div className="hidden lg:block">
      <p className="px-2.5 pb-2 text-xs font-medium text-muted-foreground">The reel so far</p>
      <div className="mx-2.5 flex aspect-[9/16] w-40 flex-col items-center justify-center gap-2 rounded-md border border-dashed text-sm text-muted-foreground">
        <ImageIcon className="h-5 w-5" aria-hidden />
        Nothing yet.
      </div>
    </div>
  );
}

/** A step's heading, with how it stands, its body, and its bar of buttons along the bottom. */
function StepFrame({
  step,
  view,
  children,
  bar,
}: {
  step: StepKey;
  view: StepView;
  children: ReactNode;
  bar: ReactNode;
}) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 px-4 pt-5 sm:px-6">
        <h2 className="text-lg font-semibold leading-7">
          {STEPS.indexOf(step) + 1}. {STEP_TITLE[step]}
        </h2>
        {step !== "finish" && (
          <span
            className={cn(
              "inline-flex h-5 items-center rounded border px-1.5 text-xs font-medium text-muted-foreground",
              view === "done" && "border-primary/40 text-foreground",
            )}
          >
            {VIEW_LABEL[view]}
          </span>
        )}
      </div>
      <div className="px-4 py-5 sm:px-6">{children}</div>
      <div className="flex flex-wrap items-center gap-2 border-t px-4 py-3 sm:px-6">{bar}</div>
    </>
  );
}

/** A labelled field, with a few words on where it ends up and, on the right, its length. */
function Field({
  id,
  label,
  where,
  count,
  children,
}: {
  id: string;
  label: string;
  where: string;
  count?: number;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-1.5">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <label htmlFor={id} className="text-sm font-medium leading-6">
          {label}
        </label>
        <span id={`${id}-where`} className="text-xs text-muted-foreground">
          {where}
        </span>
        {count !== undefined && (
          <span className="ml-auto text-xs tabular-nums text-muted-foreground">
            {count} {count === 1 ? "character" : "characters"}
          </span>
        )}
      </div>
      {children}
    </div>
  );
}

/** Step 1: the reel's title, hook and post caption, typed by hand. */
function WordsStep({
  view,
  words,
  drafted,
  onChange,
  keep,
  undo,
  next,
}: {
  view: StepView;
  words: Words;
  drafted: boolean;
  onChange: (words: Words) => void;
  keep: (onward: boolean) => Promise<void>;
  /** Undoes the step's changes, and says so with a Redo: the toast's id. */
  undo: () => string | number;
  next: () => void;
}) {
  const ready = useHydrated();
  const missing = wordsMissing(words);
  // Redo is offered only while its step is open: gone from the step, the changes it'd put back
  // would be a draft nobody can see.
  const redo = useRef<string | number | null>(null);
  useEffect(
    () => () => {
      if (redo.current !== null) toast.dismiss(redo.current);
    },
    [],
  );
  const set = (key: keyof Words) => (value: string) => onChange({ ...words, [key]: value });
  return (
    <StepFrame
      step="words"
      view={view}
      bar={
        <>
          <Button variant="ghost" size="sm" disabled>
            <ArrowLeft aria-hidden /> Back
          </Button>
          <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
            {drafted && (
              <>
                <span className="flex items-center gap-1.5 text-[0.8125rem] font-medium text-amber-300">
                  <span className="h-2 w-2 rounded-full bg-amber-300" aria-hidden /> Unsaved changes
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    redo.current = undo();
                  }}
                >
                  Undo changes
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={missing !== null}
                  onClick={() => keep(false)}
                >
                  Save
                </Button>
              </>
            )}
            {missing && <p className={cn(HELP, "max-w-[32ch] text-right")}>{missing}</p>}
            {view === "done" && !drafted ? (
              <Button size="sm" onClick={next}>
                Next <ArrowRight aria-hidden />
              </Button>
            ) : (
              <Button size="sm" disabled={missing !== null} onClick={() => keep(true)}>
                <Check aria-hidden /> Looks good <ArrowRight aria-hidden /> Next
              </Button>
            )}
          </div>
        </>
      }
    >
      <div className="grid gap-5">
        <Field
          id="reel-title"
          label="Title"
          where="Only names the reel in this app. Not in the video."
        >
          <Input
            id="reel-title"
            aria-describedby="reel-title-where"
            autoComplete="off"
            maxLength={WORDS_LENGTH.title}
            disabled={!ready}
            value={words.title}
            onChange={(event) => set("title")(event.target.value)}
          />
        </Field>
        <Field
          id="reel-hook"
          label="Hook"
          where="On the cover, so it's the first thing people see. Its look is made in Cover; how long it stays, in Overlay."
          count={words.hook.length}
        >
          <Input
            id="reel-hook"
            aria-describedby="reel-hook-where"
            autoComplete="off"
            maxLength={WORDS_LENGTH.hook}
            disabled={!ready}
            value={words.hook}
            onChange={(event) => set("hook")(event.target.value)}
          />
        </Field>
        <Field
          id="reel-caption"
          label="Post caption"
          where="Not in the video. You paste it under the reel when you post it; Finish has a Copy button."
          count={words.caption.length}
        >
          <Textarea
            id="reel-caption"
            aria-describedby="reel-caption-where"
            rows={3}
            maxLength={WORDS_LENGTH.caption}
            disabled={!ready}
            value={words.caption}
            onChange={(event) => set("caption")(event.target.value)}
          />
        </Field>
      </div>
    </StepFrame>
  );
}

/**
 * Asks before a step with a draft is left, wherever it's left from: another step, the sidebar or
 * any link. Stay here keeps the draft; Undo changes and go puts the step back as it was saved; Save
 * and go saves it first, and stays if the save is refused. Closing or reloading the tab gets only
 * the browser's own box, which is all a page may show then.
 */
function LeaveDraft({
  step,
  drafted,
  stays,
  missing,
  undo,
  save,
}: {
  step: StepKey;
  drafted: boolean;
  /** Whether a move within the reel's page, to this address's search, stays on the step. */
  stays: (search: Record<string, unknown>) => boolean;
  /** What the draft still needs before it can be saved, or null. */
  missing: string | null;
  undo: () => void;
  save: () => Promise<boolean>;
}) {
  const router = useRouter();
  const blocker = useBlocker({
    shouldBlockFn: ({ current, next }) => next.pathname !== current.pathname || !stays(next.search),
    enableBeforeUnload: drafted,
    disabled: !drafted,
    withResolver: true,
  });
  if (blocker.status !== "blocked") return null;
  const { proceed, reset } = blocker;

  const saveAndGo = async () => {
    if (!(await save())) {
      reset();
      return;
    }
    proceed();
    await router.invalidate();
  };

  return (
    <AlertDialog open onOpenChange={(open) => !open && reset()}>
      <AlertDialogContent className="max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>Unsaved changes in {STEP_TITLE[step]}</AlertDialogTitle>
          <AlertDialogDescription>
            Save them before you go, or undo them to put this step back to how it was.
            {missing && ` ${missing.replace(/^Needs/, "To save, it needs")}`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel asChild>
            <Button variant="outline">Stay here</Button>
          </AlertDialogCancel>
          <Button
            variant="outline"
            onClick={() => {
              undo();
              proceed();
            }}
          >
            Undo changes and go
          </Button>
          <Button disabled={missing !== null} onClick={saveAndGo}>
            Save and go
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** What each later step makes, until it's built. */
const LATER: Record<Exclude<StepKey, "words">, string> = {
  cover:
    "The picture people see on the profile, with the hook on top. Clip 1 starts from the picture.",
  video: "The clips, each made on its own, in order.",
  overlay: "What's drawn on top of the clips: the hook, subtitles, the logo and the end card.",
  finish: "The whole reel, to download as an MP4, and its post caption to copy.",
};

/** A step after Words: what it makes, and nothing made yet. */
function LaterStep({
  step,
  view,
  back,
}: {
  step: Exclude<StepKey, "words">;
  view: StepView;
  back: (step: StepKey) => void;
}) {
  const before = STEPS[STEPS.indexOf(step) - 1] ?? "words";
  return (
    <StepFrame
      step={step}
      view={view}
      bar={
        <>
          <Button variant="ghost" size="sm" onClick={() => back(before)}>
            <ArrowLeft aria-hidden /> Back
          </Button>
          <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
            <p className={HELP}>Nothing made yet.</p>
            <Button size="sm" disabled>
              <Check aria-hidden /> Looks good <ArrowRight aria-hidden /> Next
            </Button>
          </div>
        </>
      }
    >
      <p className={HELP}>{LATER[step]}</p>
    </StepFrame>
  );
}

/** A delete button: white on a red dark enough to read it by (WCAG 1.4.3). */
const DELETE = "bg-red-700 text-white hover:bg-red-700/90";

/** Delete reel, which asks first. */
function DeleteReel({
  client,
  reel,
  title,
}: {
  client: { id: string };
  reel: string;
  title: string;
}) {
  const router = useRouter();
  const navigate = useNavigate();
  const [asking, setAsking] = useState(false);

  const remove = async () => {
    const deleted = await deleteReel({ data: { reel } });
    if (!deleted.ok) {
      showError(deleted.error);
      return;
    }
    setAsking(false);
    // Off its page first, which would find it gone, then the list reads the reels again. A deleted
    // reel has no draft left to save or undo, so leaving it asks nothing.
    await navigate({
      to: "/clients/$client/reels",
      params: { client: client.id },
      ignoreBlocker: true,
    });
    await router.invalidate();
    toast.success(`"${title}" deleted`);
  };

  return (
    <AlertDialog open={asking} onOpenChange={setAsking}>
      {/* The button is the dialog's trigger, so closing the dialog puts focus back on it. */}
      <AlertDialogTrigger asChild>
        <Button variant="ghost" size="sm" className="text-muted-foreground">
          <Trash2 aria-hidden /> Delete reel
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent className="max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>Delete &quot;{title}&quot;?</AlertDialogTitle>
          <AlertDialogDescription>
            This deletes the reel and everything made for it: words, frames, videos and voice-overs.
            You can&apos;t undo this.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel asChild>
            <Button variant="outline">Keep reel</Button>
          </AlertDialogCancel>
          <Button variant="destructive" className={DELETE} onClick={remove}>
            Delete reel
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
