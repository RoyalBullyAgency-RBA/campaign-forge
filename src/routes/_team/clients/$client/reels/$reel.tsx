import {
  createFileRoute,
  Link,
  notFound,
  useBlocker,
  useHydrated,
  useNavigate,
  useRouter,
} from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Check, ImageIcon, Trash2, TriangleAlert } from "lucide-react";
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
import {
  deleteReel,
  generateHook,
  generatePicture,
  reelPage,
  saveCover,
  saveWords,
  uploadForm,
  uploadHook,
  uploadPicture,
  type HookLettering,
  type Made,
  type Picture,
  type ReelPage,
  type SavedFirst,
} from "@/functions/reels";
import { APP_NAME } from "@/lib/app-name";
import { letteringOf, type Hook } from "@/lib/hook-layer";
import {
  coverDrafted,
  coverHistory,
  coverMissing,
  NO_COVER,
  NO_CROP,
  NO_WORDS,
  openStep,
  samePicture,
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
  type Cover,
  type HistoryEntry,
  type SavedSteps,
  type StepKey,
  type StepView,
  type Words,
} from "@/lib/reels";
import type { Holder } from "@/lib/prompts";
import { showError } from "@/lib/show-error";
import { formatAgo, formatMoment } from "@/lib/time";
import { cn } from "@/lib/utils";
import { useTimeZone } from "@/ui/me-context";
import { HELP } from "@/ui/page";
import { GeneratePicture, type PictureAsk } from "@/ui/picture-prompt";
import { AppPicker, OnThePage, Playing, type App, type Seen } from "@/ui/reel-apps";
import { CoverHistory, CropFrame, CroppedImage, PicturePicker } from "@/ui/reel-cover";
import { HookLayer, HookPanel } from "@/ui/reel-hook";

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

/** A step's own changes, which a teammate puts back on top of a teammate's save of it. */
type Mine = { step: "words"; words: Words } | { step: "cover"; cover: Cover };

/** My changes put back on top of the version of their step I opened, as a draft over it. */
type PutBack = Mine & { version: number; times: number };

function ReelEditor() {
  const { page } = Route.useRouteContext();
  const loaded = Route.useLoaderData();
  const [putBack, setPutBack] = useState<PutBack | null>(null);
  // The steps shown now, for a put back asked for after the page read them.
  const shown = useRef<Reel["steps"] | null>(null);
  shown.current = loaded?.reel.steps ?? null;
  // Only a teammate sees a client's page, and the client's route found it for them.
  if (!page || !loaded) return null;
  const { steps } = loaded.reel;
  // Mine, put back on top, goes over the version that was open when it was asked for, and only
  // that one: a save since then shows that save as it was saved.
  const mine = putBack && putBack.version === steps[putBack.step].version ? putBack : null;
  // The page starts again from what was saved each time a step is saved, so what a step shows is
  // what was saved until it's changed again, and again when mine are put back on top.
  return (
    <Editor
      key={`${loaded.reel.id}-${steps.words.version}-${steps.cover.version}-${mine?.times ?? 0}`}
      client={page.client}
      loaded={loaded}
      drafted={mine}
      putBack={(changes) => {
        const over = shown.current?.[changes.step].version;
        if (over === undefined) return;
        setPutBack((before) => ({ ...changes, version: over, times: (before?.times ?? 0) + 1 }));
      }}
    />
  );
}

/** What a step's save that was refused says: who saved it first, and when. */
const savedFirstText = (first: SavedFirst, timeZone: string) =>
  `${first.by ?? "Someone"} saved ${STEP_TITLE[first.step]} at ${formatMoment(
    new Date(first.at),
    timeZone,
  )}. Yours wasn't saved.`;

/** The first name of whoever saved first, or null once they've left the team. */
const firstName = (first: SavedFirst): string | null => first.by?.trim().split(/\s+/)[0] || null;

/** Whose save stands, as a button opens it: "Open Dana's", or "Open theirs". */
const openTheirsText = (first: SavedFirst): string => {
  const name = firstName(first);
  return `Open ${name ? `${name}'s` : "theirs"}`;
};

function Editor({
  client,
  loaded,
  drafted: putBack,
  putBack: putBackOnTop,
}: {
  client: { id: string; name: string };
  loaded: ReelPage;
  /** My changes to a step, put back on top of the version opened, or null to start from what was saved. */
  drafted: Mine | null;
  /** Puts these changes back on top of whichever version of their step is open by then. */
  putBack: (mine: Mine) => void;
}) {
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
  const [words, setWords] = useState<Words>(putBack?.step === "words" ? putBack.words : savedWords);
  const drafted = wordsDrafted(words, savedWords);
  const savedCover = reel.cover ?? NO_COVER;
  const [cover, setCover] = useState<Cover>(putBack?.step === "cover" ? putBack.cover : savedCover);
  const coverIsDraft = coverDrafted(cover, savedCover);
  // Images uploaded for the reel, and pictures generated for it, since the page read its pictures.
  const [uploaded, setUploaded] = useState<Picture[]>([]);
  const [madeSince, setMadeSince] = useState<Made[]>([]);
  const made = [...loaded.made, ...madeSince];
  // Lettering made for the hook since the page read the reel's.
  const [letteredSince, setLetteredSince] = useState<HookLettering[]>([]);
  const lettering = [
    ...loaded.hooks,
    ...letteredSince.filter((one) => !loaded.hooks.some((had) => had.file === one.file)),
  ];
  const pictures = [
    ...loaded.pictures,
    ...uploaded.filter((one) => !loaded.pictures.some((had) => samePicture(had.ref, one.ref))),
  ];
  // A save refused because a teammate saved first: said in a box at once, and on the step until
  // theirs is opened, which reads the page again and starts it over from their save.
  const [refused, setRefused] = useState<SavedFirst | null>(null);
  const [asking, setAsking] = useState(false);

  /** Saves the words over the version read. Whether they were: a teammate's later save wins. */
  const saveTheWords = async (): Promise<boolean> => {
    const result = await saveWords({
      data: { reel: reel.id, version: reel.steps.words.version, words },
    });
    if (!result.ok) {
      setRefused(result.error);
      setAsking(true);
    }
    return result.ok;
  };

  /** Saves the cover over the version read. Whether it was: a teammate's later save wins. */
  const saveTheCover = async (): Promise<boolean> => {
    const { picture } = cover;
    if (!picture) return false;
    const result = await saveCover({
      data: {
        reel: reel.id,
        version: reel.steps.cover.version,
        cover: { picture, crop: cover.crop, hook: cover.hook },
      },
    });
    if (!result.ok) {
      if (typeof result.error === "string") {
        showError(result.error);
      } else {
        setRefused(result.error);
        setAsking(true);
      }
    }
    return result.ok;
  };

  /**
   * Opens the teammate's save in place of mine, with a way to put mine back on top of it: whole,
   * as a draft, never mixed with theirs.
   */
  const openTheirs = async (first: SavedFirst) => {
    const mine: Mine = first.step === "cover" ? { step: "cover", cover } : { step: "words", words };
    const name = firstName(first);
    setAsking(false);
    await router.invalidate();
    toast(`Showing ${STEP_TITLE[first.step]} as ${name ? `${name} saved it` : "it was saved"}`, {
      duration: 10_000,
      action: { label: "Put mine back on top", onClick: () => putBackOnTop(mine) },
    });
  };

  const keepWords = async (onward: boolean) => {
    if (!(await saveTheWords())) return;
    if (onward) await go("cover", true);
    await router.invalidate();
  };

  const keepCover = async (onward: boolean) => {
    if (!(await saveTheCover())) return;
    if (onward) await go("video", true);
    await router.invalidate();
  };

  /** Puts the cover back as it was saved, with a Redo that puts this one back: Cover's only. */
  const undoCover = () => {
    const undone = cover;
    setCover(savedCover);
    return toast("Changes to Cover undone", {
      duration: 10_000,
      action: { label: "Redo", onClick: () => setCover(undone) },
    });
  };

  /** Keeps an image for this reel and puts it in the cover, centred and filling the frame. */
  const uploadToCover = async (file: File) => {
    const result = await uploadPicture({ data: uploadForm(reel.id, file) });
    if (!result.ok) {
      showError(result.error);
      return;
    }
    const picture = result.value;
    setUploaded((before) => [...before, picture]);
    setCover((now) => ({ ...now, picture: picture.ref, crop: NO_CROP }));
  };

  /**
   * Generates a picture for the cover over the version of it read, and puts it in the cover,
   * centred and filling the frame. A teammate's later save of the cover refuses it before anything
   * is asked of Leonardo; Leonardo's own words say why it refused or failed.
   */
  const generateForCover = async (ask: PictureAsk) => {
    const result = await generatePicture({
      data: { reel: reel.id, version: reel.steps.cover.version, ...ask },
    });
    if (!result.ok) {
      if (typeof result.error === "string") {
        showError(result.error);
      } else {
        setRefused(result.error);
        setAsking(true);
      }
      return;
    }
    const { picture } = result.value;
    setUploaded((before) => [...before, picture]);
    setMadeSince((before) => [...before, result.value.made]);
    setCover((now) => ({ ...now, picture: picture.ref, crop: NO_CROP }));
  };

  /** Puts this lettering on the cover's hook, from where it came from, where the hook sits. */
  const letter = (made: HookLettering) => {
    setLetteredSince((before) => [...before, made]);
    setCover((now) => ({
      ...now,
      hook:
        made.source === "generated"
          ? { ...now.hook, on: true, source: "generate", generated: made.file }
          : { ...now.hook, on: true, source: "upload", uploaded: made.file },
    }));
  };

  /**
   * Generates lettering for the hook in the look described, over the version of the cover read,
   * to fit the picture in it now, and puts it on the cover. A teammate's later save of the cover
   * refuses it before anything is asked of Leonardo; Leonardo's own words say why it refused or
   * failed.
   */
  const generateHookLettering = async () => {
    const { picture } = cover;
    if (!picture) return;
    const result = await generateHook({
      data: {
        reel: reel.id,
        version: reel.steps.cover.version,
        picture,
        look: cover.hook.look,
      },
    });
    if (!result.ok) {
      if (typeof result.error === "string") {
        showError(result.error);
      } else {
        setRefused(result.error);
        setAsking(true);
      }
      return;
    }
    letter(result.value);
  };

  /** Keeps a see-through image as the hook's lettering and puts it on the cover. */
  const uploadHookLettering = async (file: File) => {
    const result = await uploadHook({ data: uploadForm(reel.id, file) });
    if (!result.ok) {
      showError(result.error);
      return;
    }
    letter(result.value);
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
  // A refused save is said on the step it was refused on.
  const refusedHere = refused?.step === at && (
    <Refused
      text={`${savedFirstText(refused, timeZone)} You're looking at your own copy.`}
      open={openTheirsText(refused)}
      onOpen={() => openTheirs(refused)}
    />
  );
  // The open step's draft, which leaving the step asks about: only Words and Cover have one yet.
  const draft =
    at === "words"
      ? {
          drafted,
          missing: wordsMissing(words),
          undo: () => setWords(savedWords),
          save: saveTheWords,
        }
      : at === "cover"
        ? {
            drafted: coverIsDraft,
            missing: coverMissing(cover),
            undo: () => setCover(savedCover),
            save: saveTheCover,
          }
        : null;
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
          <ReelSoFar cover={reel.cover} pictures={pictures} lettering={lettering} />
        </div>
        <section aria-label="Reel steps" className="min-w-0 self-start rounded-lg border bg-card">
          {at === "words" ? (
            <WordsStep
              refused={refusedHere}
              view={viewOf(saved, "words")}
              words={words}
              drafted={drafted}
              onChange={setWords}
              keep={keepWords}
              undo={undoWords}
              next={() => move("cover")}
            />
          ) : at === "cover" ? (
            <CoverStep
              refused={refusedHere}
              view={viewOf(saved, "cover")}
              cover={cover}
              pictures={pictures}
              holders={loaded.holders}
              made={made}
              history={coverHistory(made, loaded.saves)}
              account={client.name}
              caption={savedWords.caption}
              words={savedWords.hook}
              lettering={lettering}
              drafted={coverIsDraft}
              onChange={setCover}
              upload={uploadToCover}
              generate={generateForCover}
              generateHook={generateHookLettering}
              uploadHook={uploadHookLettering}
              keep={keepCover}
              undo={undoCover}
              back={() => move("words")}
              next={() => move("video")}
            />
          ) : (
            <LaterStep step={at} view={viewOf(saved, at)} back={move} />
          )}
        </section>
      </div>
      <LeaveDraft
        step={at}
        drafted={draft?.drafted ?? false}
        stays={(search) => openStep(saved, STEP_SEARCH.parse(search).step) === at}
        missing={draft?.missing ?? null}
        undo={() => draft?.undo()}
        save={() => draft?.save() ?? Promise.resolve(true)}
      />
      {refused && (
        <SavedFirstBox
          first={refused}
          open={asking}
          onClose={() => setAsking(false)}
          onOpenTheirs={() => openTheirs(refused)}
        />
      )}
    </>
  );
}

/** The line a step shows while a teammate's save stands over mine and theirs isn't open. */
function Refused({
  text,
  open,
  onOpen,
}: {
  text: string;
  open: string;
  onOpen: () => Promise<void>;
}) {
  return (
    <div
      role="status"
      className="mb-5 flex flex-wrap items-center gap-3 rounded-md border border-amber-300/40 bg-amber-300/10 px-3 py-2.5 text-sm text-amber-200"
    >
      <TriangleAlert className="h-4 w-4 shrink-0" aria-hidden />
      <p className="min-w-0 flex-1">{text}</p>
      <Button
        size="sm"
        variant="outline"
        className="border-amber-300/50 bg-transparent text-amber-200 hover:bg-amber-300/15 hover:text-amber-100"
        onClick={onOpen}
      >
        {open}
      </Button>
    </div>
  );
}

/**
 * Says a save was refused, as soon as it is: who saved first and when, that theirs stands, and that
 * mine isn't lost. Keep looking at mine leaves the step as it is; Open theirs shows their save.
 */
function SavedFirstBox({
  first,
  open,
  onClose,
  onOpenTheirs,
}: {
  first: SavedFirst;
  open: boolean;
  onClose: () => void;
  onOpenTheirs: () => Promise<void>;
}) {
  const timeZone = useTimeZone();
  return (
    <AlertDialog open={open} onOpenChange={(still) => !still && onClose()}>
      <AlertDialogContent className="max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>{savedFirstText(first, timeZone)}</AlertDialogTitle>
          <AlertDialogDescription>
            {firstName(first) ?? "Someone"} saved after you opened this step, so theirs stands and
            nothing of it was changed. Open theirs to carry on. Your changes aren&apos;t lost: you
            can put them back on top once you&apos;ve seen theirs.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel asChild>
            <Button variant="outline">Keep looking at mine</Button>
          </AlertDialogCancel>
          <Button onClick={onOpenTheirs}>{openTheirsText(first)}</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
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

/** A link to the lettering this hook uses, or null when it uses none. */
const letteringUrl = (hook: Hook, lettering: HookLettering[]): string | null =>
  lettering.find((one) => one.file === letteringOf(hook))?.url ?? null;

/**
 * The small player for everything made so far, under the steps: nothing until the cover is saved,
 * then the cover as it was saved, with its hook. A draft isn't made yet, so it isn't here.
 */
function ReelSoFar({
  cover,
  pictures,
  lettering,
}: {
  cover: Cover | null;
  pictures: Picture[];
  lettering: HookLettering[];
}) {
  const picture = cover && pictures.find((one) => samePicture(one.ref, cover.picture));
  return (
    <div className="hidden lg:block">
      <p className="px-2.5 pb-2 text-xs font-medium text-muted-foreground">The reel so far</p>
      {cover && picture ? (
        <figure
          aria-label="The cover, no video yet"
          className="relative mx-2.5 aspect-[9/16] w-40 overflow-hidden rounded-md border bg-muted"
        >
          <CroppedImage src={picture.url} crop={cover.crop} />
          <HookLayer hook={cover.hook} url={letteringUrl(cover.hook, lettering)} />
          <figcaption className="absolute inset-x-0 bottom-0 truncate bg-black/70 px-2 py-1 text-[0.6875rem] text-white">
            The cover, no video yet
          </figcaption>
        </figure>
      ) : (
        <div className="mx-2.5 flex aspect-[9/16] w-40 flex-col items-center justify-center gap-2 rounded-md border border-dashed text-sm text-muted-foreground">
          <ImageIcon className="h-5 w-5" aria-hidden />
          Nothing yet.
        </div>
      )}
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

/**
 * A step's bar of buttons: Back, and, while the step has a draft, Unsaved changes with Undo changes
 * and Save; then Looks good, which saves and moves on, or Next once the step is done and unchanged.
 */
function KeepBar({
  back,
  view,
  drafted,
  missing,
  keep,
  undo,
  next,
}: {
  /** Goes to the step before, or null on the first. */
  back: (() => void) | null;
  view: StepView;
  drafted: boolean;
  /** What the step still needs before it can be saved, or null. */
  missing: string | null;
  keep: (onward: boolean) => Promise<void>;
  /** Undoes the step's changes, and says so with a Redo: the toast's id. */
  undo: () => string | number;
  next: () => void;
}) {
  // Redo is offered only while its step is open: gone from the step, the changes it'd put back
  // would be a draft nobody can see.
  const redo = useRef<string | number | null>(null);
  useEffect(
    () => () => {
      if (redo.current !== null) toast.dismiss(redo.current);
    },
    [],
  );
  return (
    <>
      <Button variant="ghost" size="sm" disabled={back === null} onClick={() => back?.()}>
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
  );
}

/** Step 1: the reel's title, hook and post caption, typed by hand. */
function WordsStep({
  refused,
  view,
  words,
  drafted,
  onChange,
  keep,
  undo,
  next,
}: {
  /** What a refused save says on the step, or nothing. */
  refused: ReactNode;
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
  const set = (key: keyof Words) => (value: string) => onChange({ ...words, [key]: value });
  return (
    <StepFrame
      step="words"
      view={view}
      bar={
        <KeepBar
          back={null}
          view={view}
          drafted={drafted}
          missing={wordsMissing(words)}
          keep={keep}
          undo={undo}
          next={next}
        />
      }
    >
      {refused}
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
 * Step 2: the cover's picture, one of the client's photos or an image uploaded for this reel,
 * dragged and zoomed inside the 9:16 frame people see on the profile. Clip 1 starts from it.
 */
function CoverStep({
  refused,
  view,
  cover,
  pictures,
  holders,
  made,
  history,
  account,
  caption,
  words,
  lettering,
  drafted,
  onChange,
  upload,
  generate,
  generateHook,
  uploadHook,
  keep,
  undo,
  back,
  next,
}: {
  /** What a refused save says on the step, or nothing. */
  refused: ReactNode;
  view: StepView;
  cover: Cover;
  /** Every picture the cover can use. */
  pictures: Picture[];
  /** The client's people and objects, which a prompt can mention. */
  holders: Holder[];
  /** The pictures generated for the reel, the first made first. */
  made: Made[];
  /** The cover's History: every picture generated for it, and every one it was saved with. */
  history: HistoryEntry[];
  /** The account the reel is posted from, as the apps name it. */
  account: string;
  /** The post caption, as Words saved it. */
  caption: string;
  /** The hook's words, as Words saved them. */
  words: string;
  /** Every lettering made for the reel's hook, the first made first. */
  lettering: HookLettering[];
  drafted: boolean;
  onChange: (cover: Cover) => void;
  /** Keeps an image for this reel and puts it in the cover. */
  upload: (file: File) => Promise<void>;
  /** Generates a picture and puts it in the cover. */
  generate: (ask: PictureAsk) => Promise<void>;
  /** Generates lettering for the hook and puts it on the cover. */
  generateHook: () => Promise<void>;
  /** Keeps a see-through image as the hook's lettering and puts it on the cover. */
  uploadHook: (file: File) => Promise<void>;
  keep: (onward: boolean) => Promise<void>;
  /** Undoes the step's changes, and says so with a Redo: the toast's id. */
  undo: () => string | number;
  back: () => void;
  next: () => void;
}) {
  const ready = useHydrated();
  const picture = pictures.find((one) => samePicture(one.ref, cover.picture));
  // Where the picture comes from: picked from the photos, or generated from a prompt.
  const [source, setSource] = useState<"use" | "generate">(
    cover.picture?.from === "generated" ? "generate" : "use",
  );
  // How the cover is shown: Edit, or as one of the apps shows it, on its page or playing.
  const [app, setApp] = useState<App | null>(null);
  const [seen, setSeen] = useState<Seen>("page");
  // A newly picked picture starts centred and filling the frame; the one in it stays as it is.
  const pick = (one: Picture) => {
    if (!samePicture(one.ref, cover.picture)) {
      onChange({ ...cover, picture: one.ref, crop: NO_CROP });
    }
  };
  const hookUrl = letteringUrl(cover.hook, lettering);
  const setHook = (hook: Hook) => onChange({ ...cover, hook });
  // The cover as people see it: the picture as it sits, and the hook on it.
  const art = picture && (
    <>
      <CroppedImage src={picture.url} crop={cover.crop} />
      <HookLayer hook={cover.hook} url={hookUrl} />
    </>
  );
  return (
    <StepFrame
      step="cover"
      view={view}
      bar={
        <KeepBar
          back={back}
          view={view}
          drafted={drafted}
          missing={coverMissing(cover)}
          keep={keep}
          undo={undo}
          next={next}
        />
      }
    >
      {refused}
      <div className="grid gap-6 md:grid-cols-[minmax(12rem,16rem)_minmax(0,1fr)]">
        <div className="mx-auto w-full max-w-[16rem] space-y-2 md:sticky md:top-[6rem] md:self-start">
          {picture && app ? (
            seen === "page" ? (
              <OnThePage app={app} name={account} cover={art} />
            ) : (
              <Playing app={app} name={account} caption={caption} cover={art} />
            )
          ) : picture ? (
            <CropFrame
              // A newly picked picture starts from its own crop.
              key={`${picture.ref.from}:${picture.ref.file}`}
              src={picture.url}
              name={picture.name}
              crop={cover.crop}
              onChange={(crop) => onChange({ ...cover, crop })}
              disabled={!ready}
              overlay={
                cover.hook.on && hookUrl ? (
                  <HookLayer hook={cover.hook} url={hookUrl} onChange={setHook} disabled={!ready} />
                ) : null
              }
            />
          ) : (
            <div className="flex aspect-[9/16] w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-6 text-center text-[0.8125rem] text-muted-foreground">
              <ImageIcon className="h-6 w-6" aria-hidden />
              {source === "generate"
                ? "No picture yet. It shows here, 9:16, once it's made."
                : "Pick an image. Then drag and zoom it to fit."}
            </div>
          )}
          {picture && (
            <AppPicker app={app} seen={seen} onApp={setApp} onSeen={setSeen} disabled={!ready} />
          )}
          <p className={cn(HELP, "text-center")}>
            What people see on the profile and tap. Clip 1 starts from the picture; the hook
            isn&apos;t sent.
          </p>
        </div>
        <div className="min-w-0 space-y-6">
          <section aria-label="Picture" className="space-y-4">
            <h3 className="text-sm font-semibold">
              Picture <span className="font-normal text-muted-foreground">· no words on it</span>
            </h3>
            <div
              role="radiogroup"
              aria-label="Where the picture comes from"
              className="inline-flex rounded-md border p-0.5"
            >
              {(
                [
                  ["use", "Use an image"],
                  ["generate", "Generate it"],
                ] as const
              ).map(([key, label]) => (
                <Button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={source === key}
                  variant={source === key ? "secondary" : "ghost"}
                  size="sm"
                  className="h-8"
                  disabled={!ready}
                  onClick={() => setSource(key)}
                >
                  {label}
                </Button>
              ))}
            </div>
            <div hidden={source !== "use"}>
              <PicturePicker
                pictures={pictures.filter((one) => one.ref.from !== "generated")}
                picked={cover.picture}
                onPick={pick}
                upload={upload}
                disabled={!ready}
              />
            </div>
            <div hidden={source !== "generate"}>
              <GeneratePicture
                holders={holders}
                photos={pictures.filter((one) => one.ref.from === "profile")}
                generated={made.length}
                last={made[made.length - 1] ?? null}
                generate={generate}
                disabled={!ready}
              />
            </div>
            <CoverHistory
              entries={history}
              pictures={pictures}
              picked={cover.picture}
              onUse={(entry) => onChange({ ...cover, picture: entry.picture, crop: entry.crop })}
              disabled={!ready}
            />
          </section>
          <HookPanel
            hook={cover.hook}
            words={words}
            lettering={lettering}
            picture={picture?.url ?? null}
            onChange={setHook}
            generate={generateHook}
            upload={uploadHook}
            toWords={back}
            disabled={!ready}
          />
        </div>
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
const LATER: Record<Exclude<StepKey, "words" | "cover">, string> = {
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
  step: Exclude<StepKey, "words" | "cover">;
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
