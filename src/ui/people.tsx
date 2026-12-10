// A client's People on its Profile: everyone who speaks in its content, a mascot included. Each
// has a card with their photos, their voice, picked from the agency's ElevenLabs account, and how
// their name is said. Add person and Edit open a card to change: its name, title, photos, voice
// and how the name is said wait for Save, and Cancel leaves the person as they were. Change on a
// card that isn't open saves a new voice at once. A voice is picked from the account, or cloned
// from a recording once the person's consent is on file. Hear it reads the name aloud in the
// person's voice with the client's voice model; when it's said wrong, the name typed the way it
// sounds is read in its place. Remove person asks first.
import { useRouter } from "@tanstack/react-router";
import { AudioLines, ImagePlus, Pencil, Play, Plus, Search, Trash2, X } from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type ReactNode,
  type Ref,
} from "react";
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
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { VOICE_MODEL_NAMES, type VoiceModel } from "@/functions/clients";
import {
  addPerson,
  changeVoice,
  cloneVoice,
  hearName,
  removePerson,
  savePerson,
  voiceLibrary,
  voicePreview,
  voiceSlots,
  type Person,
} from "@/functions/people";
import { headOf } from "@/lib/brand";
import {
  asRecording,
  cloneForm,
  cloneName,
  megabytes,
  RECORDING_ACCEPT,
  RECORDINGS_MAX,
  slotFree,
  slotsLine,
  TOO_MANY_RECORDINGS,
  VOICE_NAME_LENGTH,
} from "@/lib/clones";
import { PERSON_NAME_LENGTH, personForm, SAY_AS_LENGTH, TITLE_LENGTH } from "@/lib/client-people";
import { asPhoto, PHOTO_ACCEPT, PHOTOS_MAX, TOO_MANY_PHOTOS } from "@/lib/photos";
import { success, type Result } from "@/lib/result";
import { showError } from "@/lib/show-error";
import { cn } from "@/lib/utils";
import {
  KIND_LABEL,
  VOICE_KINDS,
  voicesFound,
  type KindFilter,
  type Voice,
  type VoiceKind,
} from "@/lib/voices";
import { ActionForm } from "@/ui/action";
import { HELP, SettingRow } from "@/ui/page";
import { useAction } from "@/ui/use-action";

/** The card that's open on the Profile: a card's name, a person's id, or a new person's. */
export const NEW_PERSON = "new-person";

/** The client the People are on, as their cards need it. */
type ClientRef = { id: string; name: string; voiceModel: VoiceModel };

/** A voice as a card holds it. Its preview is asked of ElevenLabs when it isn't known. */
type HeldVoice = { id: string; name: string; kind: VoiceKind; preview?: string | null };

const BOX = "rounded-md border px-3 py-1.5 text-sm";

/** One sound at a time: a preview that starts stops the one before. */
const sound: { playing: HTMLAudioElement | null } = { playing: null };

async function play(src: string): Promise<void> {
  sound.playing?.pause();
  const audio = new Audio(src);
  sound.playing = audio;
  try {
    await audio.play();
  } catch (error) {
    // Another preview stopped this one before it began, as the person asked.
    if (error instanceof DOMException && error.name === "AbortError") return;
    throw error;
  }
}

/**
 * How a voice sounds, as an address to play: ElevenLabs' own preview when the card knows it, or
 * asked of the server, which reads a line in a voice that has none, such as a clone just made.
 */
async function previewOf(client: string, voice: HeldVoice): Promise<Result<string>> {
  if (typeof voice.preview === "string") return success(voice.preview);
  return voicePreview({ data: { client, voice: voice.id } });
}

function PreviewButton({ client, voice }: { client: string; voice: HeldVoice }) {
  const hear = async () => {
    const preview = await previewOf(client, voice);
    if (!preview.ok) {
      showError(preview.error);
      return;
    }
    await play(preview.value);
  };
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="shrink-0"
      aria-label={`Play preview of ${voice.name}`}
      title={
        voice.preview === null
          ? "ElevenLabs has no preview of this voice yet, so this reads a line in it. Uses a few credits."
          : "ElevenLabs' own preview of this voice. Free."
      }
      onClick={hear}
    >
      <Play aria-hidden />
      Preview
    </Button>
  );
}

function KindBadge({ kind }: { kind: VoiceKind }) {
  return (
    <span className="shrink-0 rounded-md border px-1.5 py-0.5 text-xs font-medium">
      {KIND_LABEL[kind]}
    </span>
  );
}

/** A person's voice, with Preview, and the button that opens the voices to pick another. */
function VoiceRow({
  client,
  voice,
  pickFor,
  choose,
  onPick,
}: {
  client: ClientRef;
  voice: HeldVoice | null;
  /** Who the voice is for, as the list of voices names them. */
  pickFor: string;
  /** What the button that opens the list says. */
  choose: string;
  /** Called with the voice picked. Its promise settles once the pick is kept. */
  onPick: (voice: Voice) => Promise<void> | void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex w-full flex-wrap items-center gap-2 md:max-w-[32rem] md:flex-nowrap">
      {voice ? (
        <>
          <div
            className={cn(BOX, "flex min-w-0 flex-1 items-center gap-2 bg-background")}
            title={voice.name}
          >
            <AudioLines className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className="min-w-0 truncate font-medium">{voice.name}</span>
            <span className="ml-auto">
              <KindBadge kind={voice.kind} />
            </span>
          </div>
          <PreviewButton client={client.id} voice={voice} />
        </>
      ) : (
        <p className={cn(BOX, "min-w-0 flex-1 border-dashed text-muted-foreground")}>
          No voice chosen
        </p>
      )}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="shrink-0"
        onClick={() => setOpen(true)}
      >
        {choose}
      </Button>
      {open && (
        <VoiceDialog
          client={client}
          pickFor={pickFor}
          current={voice?.id ?? null}
          close={() => setOpen(false)}
          onPick={async (picked) => {
            await onPick(picked);
            setOpen(false);
          }}
        />
      )}
    </div>
  );
}

const FILTERS: { kind: KindFilter; label: string }[] = [
  { kind: "all", label: "All" },
  ...VOICE_KINDS.map((kind) => ({ kind, label: KIND_LABEL[kind] })),
];

/** What ElevenLabs was asked, as it's being read. */
type Asked<T> =
  { state: "loading" } | { state: "failed"; error: string } | { state: "ready"; value: T };

/**
 * What ElevenLabs is asked once the part of the page that shows it opens. `ask` is a server
 * function, the same one each time, so it's asked once.
 */
function useAsked<T>(ask: () => Promise<Result<T>>): Asked<T> {
  const [asked, setAsked] = useState<Asked<T>>({ state: "loading" });
  useEffect(() => {
    let open = true;
    ask().then(
      (read) => {
        if (!open) return;
        setAsked(
          read.ok ? { state: "ready", value: read.value } : { state: "failed", error: read.error },
        );
      },
      (error: unknown) => {
        if (!open) return;
        setAsked({
          state: "failed",
          error: error instanceof Error ? error.message : String(error),
        });
      },
    );
    return () => {
      open = false;
    };
  }, [ask]);
  return asked;
}

/** The voices to pick from, and the form that clones one from a recording. */
type VoiceTab = "pick" | "clone";

const isVoiceTab = (tab: string): tab is VoiceTab => tab === "pick" || tab === "clone";

/**
 * The agency's ElevenLabs voices, to search, filter by kind, preview and pick one from, or a new
 * one to clone from a recording.
 */
function VoiceDialog({
  client,
  pickFor,
  current,
  close,
  onPick,
}: {
  client: ClientRef;
  pickFor: string;
  current: string | null;
  close: () => void;
  onPick: (voice: Voice) => Promise<void> | void;
}) {
  const [tab, setTab] = useState<VoiceTab>("pick");
  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent className="flex max-h-[calc(100vh-5rem)] max-w-3xl flex-col gap-0 p-0">
        <DialogHeader className="border-b px-5 py-4 text-left">
          <DialogTitle className="text-base">Choose a voice for {pickFor}</DialogTitle>
          <DialogDescription>
            Voices come from the agency&apos;s ElevenLabs account.
          </DialogDescription>
        </DialogHeader>
        <Tabs
          value={tab}
          onValueChange={(value) => isVoiceTab(value) && setTab(value)}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="px-5 pt-4">
            <TabsList>
              <TabsTrigger value="pick">Pick a voice</TabsTrigger>
              <TabsTrigger value="clone">Clone from a recording</TabsTrigger>
            </TabsList>
          </div>
          <TabsContent value="pick" className="mt-0 min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-4">
            <VoicePicker client={client} current={current} onPick={onPick} />
          </TabsContent>
          <TabsContent value="clone" className="mt-0 min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-4">
            <CloneForm client={client} pickFor={pickFor} onPick={onPick} />
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}

/** The agency's voices, read from ElevenLabs once the list opens, to search, filter and pick from. */
function VoicePicker({
  client,
  current,
  onPick,
}: {
  client: ClientRef;
  current: string | null;
  onPick: (voice: Voice) => Promise<void> | void;
}) {
  const library = useAsked(voiceLibrary);
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState<KindFilter>("all");
  const found = library.state === "ready" ? voicesFound(library.value, search, kind) : [];
  return (
    <>
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search voices"
          aria-label="Search voices"
          autoComplete="off"
          className="h-9 pl-9"
        />
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Filter by kind">
        {FILTERS.map((filter) => (
          <Button
            key={filter.kind}
            type="button"
            variant="outline"
            size="sm"
            aria-pressed={kind === filter.kind}
            className={cn(
              "h-7 px-2.5 text-[0.8125rem]",
              kind === filter.kind
                ? "bg-accent text-accent-foreground"
                : "font-normal text-muted-foreground",
            )}
            onClick={() => setKind(filter.kind)}
          >
            {filter.label}
          </Button>
        ))}
      </div>
      {library.state === "loading" && (
        <p role="status" className={cn(HELP, "mt-4")}>
          Reading the agency&apos;s voices from ElevenLabs.
        </p>
      )}
      {library.state === "failed" && (
        <p role="alert" className="mt-4 text-sm text-red-400">
          {library.error}
        </p>
      )}
      {library.state === "ready" && found.length === 0 && (
        <p className={cn(HELP, "mt-4 rounded-md border px-4 py-6 text-center")}>No voices match.</p>
      )}
      {found.length > 0 && (
        <ul aria-label="Voices" className="mt-4 divide-y rounded-md border">
          {found.map((voice) => (
            <li
              key={voice.id}
              className={cn(
                "flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5",
                voice.id === current && "bg-muted/50",
              )}
            >
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-medium">{voice.name}</span>
                  <KindBadge kind={voice.kind} />
                </p>
                {voice.about && <p className={HELP}>{voice.about}</p>}
              </div>
              <PreviewButton client={client.id} voice={voice} />
              {voice.id === current ? (
                <span className="w-[4.5rem] text-center text-sm font-medium text-muted-foreground">
                  Current
                </span>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  className="w-[4.5rem]"
                  onClick={() => onPick(voice)}
                >
                  Select
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/**
 * A voice cloned from a recording in the agency's ElevenLabs account. It can't start until the
 * person's consent is on file. When ElevenLabs refuses the recording, the form says why, and the
 * person keeps the voice they had.
 */
function CloneForm({
  client,
  pickFor,
  onPick,
}: {
  client: ClientRef;
  pickFor: string;
  onPick: (voice: Voice) => Promise<void> | void;
}) {
  const field = useId();
  const slots = useAsked(voiceSlots);
  const [consent, setConsent] = useState(false);
  const [recordings, setRecordings] = useState<File[]>([]);
  const [removeNoise, setRemoveNoise] = useState(false);
  const [name, setName] = useState(() => cloneName(pickFor, client.name));
  const [refused, setRefused] = useState<string | null>(null);
  const chooser = useRef<HTMLInputElement>(null);

  const full = slots.state === "ready" && !slotFree(slots.value);
  const ready = consent && recordings.length > 0 && name.trim() !== "" && !full;

  const onFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])];
    // The same file can be picked again once it's removed.
    event.target.value = "";
    setRefused(null);
    const picked: File[] = [];
    for (const file of files) {
      const checked = asRecording(file.name, file.size);
      if (!checked.ok) {
        setRefused(checked.error);
        continue;
      }
      if (recordings.length + picked.length >= RECORDINGS_MAX) {
        setRefused(TOO_MANY_RECORDINGS);
        break;
      }
      picked.push(file);
    }
    setRecordings([...recordings, ...picked]);
  };

  const { run: clone, busy: cloning } = useAction(async () => {
    if (!ready) return;
    setRefused(null);
    const made = await cloneVoice({
      data: cloneForm({ name: name.trim(), removeNoise, recordings }),
    });
    if (!made.ok) {
      setRefused(made.error);
      return;
    }
    await onPick(made.value);
  });

  return (
    <div className="space-y-5">
      {slots.state === "loading" && (
        <p role="status" className={HELP}>
          Reading the plan&apos;s voice slots from ElevenLabs.
        </p>
      )}
      {slots.state === "failed" && (
        <p role="alert" className="text-sm text-red-400">
          {slots.error}
        </p>
      )}
      {slots.state === "ready" && <p className={HELP}>{slotsLine(slots.value)}</p>}

      <div className="flex items-start gap-3 rounded-md border px-4 py-3">
        <Checkbox
          id={`${field}-consent`}
          className="mt-0.5"
          checked={consent}
          onCheckedChange={(checked) => setConsent(checked === true)}
          aria-labelledby={`${field}-consent-label`}
          aria-describedby={`${field}-consent-help`}
        />
        <div>
          <label
            id={`${field}-consent-label`}
            htmlFor={`${field}-consent`}
            className="block cursor-pointer text-sm font-medium"
          >
            {pickFor} agreed to have their voice cloned
          </label>
          <p id={`${field}-consent-help`} className={HELP}>
            Required. Keep their written or recorded consent on file.
          </p>
        </div>
      </div>

      <div className="space-y-2">
        <div>
          <h3 className="text-sm font-medium">Recording</h3>
          <p className={HELP}>1–2 minutes of one person talking. No music or background noise.</p>
        </div>
        {recordings.length > 0 && (
          <ul aria-label="Recordings" className="divide-y rounded-md border">
            {recordings.map((recording, at) => (
              <li
                key={`${at}-${recording.name}`}
                className="flex items-center gap-3 px-3 py-2 text-sm"
              >
                <AudioLines className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="min-w-0 flex-1 truncate font-medium">{recording.name}</span>
                <span className="shrink-0 text-muted-foreground">{megabytes(recording.size)}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 shrink-0"
                  aria-label={`Remove ${recording.name}`}
                  title="Remove recording"
                  onClick={() => {
                    setRefused(null);
                    setRecordings(recordings.filter((_, other) => other !== at));
                  }}
                >
                  <X aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        )}
        {recordings.length < RECORDINGS_MAX && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => chooser.current?.click()}
          >
            <Plus aria-hidden />
            {recordings.length === 0 ? "Choose audio files" : "Add more files"}
          </Button>
        )}
        <input
          ref={chooser}
          type="file"
          accept={RECORDING_ACCEPT}
          multiple
          hidden
          tabIndex={-1}
          aria-hidden
          onChange={onFiles}
        />
      </div>

      <div className="flex items-start justify-between gap-6">
        <div>
          <label htmlFor={`${field}-noise`} className="text-sm font-medium">
            Remove background noise
          </label>
          <p id={`${field}-noise-help`} className={HELP}>
            Only if the recording is noisy. It can make clean recordings worse.
          </p>
        </div>
        <Switch
          id={`${field}-noise`}
          checked={removeNoise}
          onCheckedChange={setRemoveNoise}
          aria-describedby={`${field}-noise-help`}
        />
      </div>

      <div className="grid gap-1.5">
        <label htmlFor={`${field}-name`} className="text-sm font-medium">
          Voice name in ElevenLabs
        </label>
        <Input
          id={`${field}-name`}
          className="h-9 w-full md:max-w-md"
          autoComplete="off"
          maxLength={VOICE_NAME_LENGTH}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </div>

      {refused !== null && (
        <p role="alert" className="text-sm text-red-400">
          {refused}
        </p>
      )}
      {cloning && (
        <p role="status" className={HELP}>
          Cloning {pickFor}&apos;s voice. This can take a minute.
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <p className={HELP}>
          The recording goes to ElevenLabs. Campaign Companion doesn&apos;t keep it.
        </p>
        <Button type="button" size="sm" disabled={!ready || cloning} onClick={clone}>
          Clone voice
        </Button>
      </div>
    </div>
  );
}

/**
 * Hear it: the person's name read aloud in their voice with the client's voice model, as it's typed
 * to sound when it is. Says the model before, and what was read once it has been.
 */
function HearIt({
  client,
  voice,
  name,
  sayAs,
  button,
  onHeard,
}: {
  client: ClientRef;
  voice: HeldVoice | null;
  name: string;
  sayAs: string;
  /** The button, so Enter in the field for how it sounds plays it as a click would. */
  button?: Ref<HTMLButtonElement>;
  /** Called with how the name was typed to sound, once it's been heard. */
  onHeard?: (sayAs: string) => void;
}) {
  const [heard, setHeard] = useState<string | null>(null);
  const hear = async () => {
    if (voice === null || name.trim() === "") return;
    const read = await hearName({
      data: { client: client.id, voice: voice.id, name: name.trim(), sayAs: sayAs.trim() },
    });
    if (!read.ok) {
      showError(read.error);
      return;
    }
    await play(read.value.audio);
    setHeard(read.value.line);
    onHeard?.(sayAs.trim());
  };
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button
          ref={button}
          type="button"
          variant="outline"
          size="sm"
          disabled={voice === null || name.trim() === ""}
          title="Reads the name in this voice with ElevenLabs. Uses a few credits."
          onClick={hear}
        >
          <Play aria-hidden />
          Hear it
        </Button>
        <p className={HELP}>{VOICE_MODEL_NAMES[client.voiceModel]}.</p>
      </div>
      {heard !== null && (
        <p role="status" className={HELP}>
          Heard: {heard}
        </p>
      )}
    </div>
  );
}

/** A photo's tile: the photo, square, with its name for a screen reader. */
function PhotoTile({
  src,
  name,
  size,
  children,
}: {
  src: string;
  name: string;
  size: "sm" | "md";
  children?: ReactNode;
}) {
  return (
    <figure
      className={cn(
        "relative m-0 shrink-0 overflow-hidden rounded-md border bg-muted",
        size === "sm" ? "h-14 w-14" : "h-20 w-20",
      )}
    >
      <img src={src} alt={name} className="h-full w-full object-cover" />
      {children}
    </figure>
  );
}

function CardTitle({ id, title, sub }: { id: string; title: string; sub?: string | null }) {
  return (
    <div className="min-w-0">
      <h3 id={id} className="text-sm font-semibold leading-6">
        {title}
      </h3>
      {sub && <p className={HELP}>{sub}</p>}
    </div>
  );
}

/** A person's card, as it shows them, or open to change them. */
function PersonCard({
  person,
  client,
  open,
  show,
}: {
  person: Person;
  client: ClientRef;
  open: string | null;
  show: (card: string | null) => unknown;
}) {
  const router = useRouter();
  const heading = useId();
  if (open === person.id) {
    return <PersonEditor client={client} person={person} close={() => show(null)} />;
  }

  const changeTo = async (voice: Voice) => {
    const changed = await changeVoice({
      data: { id: person.id, version: person.version, voice: voice.id },
    });
    if (!changed.ok) {
      showError(changed.error);
      return;
    }
    await router.invalidate();
    toast.success(`${changed.value.name} selected for ${person.name}`);
  };

  return (
    <article aria-labelledby={heading} className="overflow-hidden rounded-lg border bg-card">
      <header className="flex items-center justify-between gap-4 border-b px-4 py-3">
        <CardTitle id={heading} title={person.name} sub={person.title} />
        {open === null && (
          <Button variant="outline" size="sm" onClick={() => show(person.id)}>
            <Pencil aria-hidden />
            Edit
          </Button>
        )}
      </header>
      <SettingRow label="Photos">
        <div className="w-full md:max-w-[32rem]">
          {person.photos.length === 0 ? (
            <p className={cn(BOX, "border-dashed text-muted-foreground")}>
              No photos. Fine for someone who&apos;s only a voice.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {person.photos.map((photo) => (
                <PhotoTile key={photo.file} src={photo.url} name={photo.name} size="sm" />
              ))}
            </div>
          )}
        </div>
      </SettingRow>
      <SettingRow label="Voice">
        <VoiceRow
          client={client}
          voice={person.voice}
          pickFor={person.name}
          choose="Change"
          onPick={changeTo}
        />
      </SettingRow>
      <SettingRow label="Pronunciation" description="How the voice says their name.">
        <div className="w-full space-y-2 md:max-w-[32rem]">
          <p
            className={cn(
              BOX,
              "flex max-w-sm items-center gap-3",
              person.sayAs === null ? "border-dashed text-muted-foreground" : "bg-background",
            )}
          >
            <span className="w-16 shrink-0 text-muted-foreground">Said as</span>
            <span className={cn("min-w-0 truncate", person.sayAs !== null && "font-medium")}>
              {person.sayAs ?? "Read as written."}
            </span>
          </p>
          <HearIt
            client={client}
            voice={person.voice}
            name={person.name}
            sayAs={person.sayAs ?? ""}
          />
        </div>
      </SettingRow>
    </article>
  );
}

/** A photo on an open card: one the person has, or a file just picked. */
type PhotoDraft = { key: string; name: string; url: string; source: { kept: string } | File };

/** An open card: a new person, or one the client has, to change and save, or leave as they were. */
function PersonEditor({
  client,
  person,
  close,
}: {
  client: ClientRef;
  /** The person as they are, or undefined for a new one. */
  person?: Person;
  close: () => unknown;
}) {
  const router = useRouter();
  const heading = useId();
  const field = useId();
  const [name, setName] = useState(person?.name ?? "");
  const [title, setTitle] = useState(person?.title ?? "");
  const [voice, setVoice] = useState<HeldVoice | null>(person?.voice ?? null);
  const [sayAs, setSayAs] = useState(person?.sayAs ?? "");
  const [photos, setPhotos] = useState<PhotoDraft[]>(
    () =>
      person?.photos.map((photo) => ({
        key: photo.file,
        name: photo.name,
        url: photo.url,
        source: { kept: photo.file },
      })) ?? [],
  );
  const [refused, setRefused] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const chooser = useRef<HTMLInputElement>(null);
  const counter = useRef(0);

  // A picked file's preview is a link the browser made for it, let go once the card closes.
  const previews = useRef<string[]>([]);
  useEffect(() => {
    const made = previews.current;
    return () => {
      for (const preview of made) URL.revokeObjectURL(preview);
    };
  }, []);

  const named = name.trim();
  const kept = photos.flatMap((photo) => (photo.source instanceof File ? [] : [photo.source.kept]));
  const added = photos.flatMap((photo) => (photo.source instanceof File ? [photo.source] : []));
  const voiceChanged = voice !== null && voice.id !== person?.voice.id;
  const changed =
    person === undefined ||
    named !== person.name ||
    title.trim() !== (person.title ?? "") ||
    voiceChanged ||
    sayAs.trim() !== (person.sayAs ?? "") ||
    added.length > 0 ||
    kept.join("\n") !== person.photos.map((photo) => photo.file).join("\n");
  const ready = named !== "" && voice !== null && changed;

  const { run: pick, busy: picking } = useAction(async (files: File[]) => {
    setRefused(null);
    const picked: PhotoDraft[] = [];
    for (const file of files) {
      const checked = asPhoto(file.name, file.size, await headOf(file));
      if (!checked.ok) {
        setRefused(checked.error);
        continue;
      }
      if (photos.length + picked.length >= PHOTOS_MAX) {
        setRefused(TOO_MANY_PHOTOS);
        break;
      }
      const url = URL.createObjectURL(file);
      previews.current.push(url);
      counter.current += 1;
      picked.push({ key: `new-${counter.current}`, name: file.name, url, source: file });
    }
    setPhotos([...photos, ...picked]);
  });

  const onFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])];
    // The same file can be picked again once it's removed.
    event.target.value = "";
    pick(files);
  };

  const save = async () => {
    if (!ready || voice === null) return;
    const draft = {
      name: named,
      title: title.trim(),
      voice: voice.id,
      sayAs: sayAs.trim(),
      kept,
      added,
    };
    if (person === undefined) {
      const saved = await addPerson({ data: personForm({ client: client.id }, draft) });
      if (!saved.ok) {
        showError(saved.error);
        return;
      }
    } else {
      const saved = await savePerson({
        data: personForm({ id: person.id, version: person.version }, draft),
      });
      if (!saved.ok) {
        showError(saved.error);
        return;
      }
    }
    await router.invalidate();
    await close();
    toast.success(person === undefined ? "Person added" : "Person saved");
  };

  const remove = async () => {
    if (person === undefined) return;
    const removed = await removePerson({ data: { id: person.id } });
    if (!removed.ok) {
      showError(removed.error);
      return;
    }
    setAsking(false);
    await close();
    await router.invalidate();
    toast.success(`${person.name} removed`);
  };

  const pickFor = named || "this person";
  return (
    <ActionForm onSubmit={save}>
      <article
        aria-labelledby={heading}
        className="overflow-hidden rounded-lg border border-foreground/30 bg-card"
      >
        <header className="flex items-center justify-between gap-4 border-b px-4 py-3">
          <CardTitle
            id={heading}
            title={person === undefined ? "New person" : `Editing ${person.name}`}
          />
          <div className="flex shrink-0 items-center gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={!ready}>
              {person === undefined ? "Add person" : "Save person"}
            </Button>
          </div>
        </header>
        <SettingRow label="Name" htmlFor={`${field}-name`}>
          <Input
            id={`${field}-name`}
            className="h-9 w-full md:max-w-sm"
            autoComplete="off"
            maxLength={PERSON_NAME_LENGTH}
            placeholder="Dale Whitaker"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </SettingRow>
        <SettingRow
          label={
            <>
              Title
              <span className="ml-1.5 text-xs font-normal text-muted-foreground">optional</span>
            </>
          }
          htmlFor={`${field}-title`}
          description="Only for how to introduce them."
        >
          <Input
            id={`${field}-title`}
            className="h-9 w-full md:max-w-sm"
            autoComplete="off"
            maxLength={TITLE_LENGTH}
            placeholder="Owner"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </SettingRow>
        <SettingRow label="Photos">
          <div className="w-full space-y-2 md:max-w-[32rem]">
            <div className="flex flex-wrap gap-2">
              {photos.map((photo) => (
                <PhotoTile key={photo.key} src={photo.url} name={photo.name} size="md">
                  <Button
                    type="button"
                    variant="secondary"
                    size="icon"
                    aria-label={`Remove ${photo.name}`}
                    title="Remove photo"
                    className="absolute right-1 top-1 h-6 w-6 rounded-sm"
                    onClick={() => setPhotos(photos.filter((other) => other.key !== photo.key))}
                  >
                    <X aria-hidden />
                  </Button>
                </PhotoTile>
              ))}
              {photos.length < PHOTOS_MAX && (
                <Button
                  type="button"
                  variant="outline"
                  className="h-20 w-20 flex-col gap-1 border-dashed text-xs font-normal text-muted-foreground"
                  disabled={picking}
                  onClick={() => chooser.current?.click()}
                >
                  <ImagePlus aria-hidden />
                  Add photos
                </Button>
              )}
            </div>
            <input
              ref={chooser}
              type="file"
              accept={PHOTO_ACCEPT}
              multiple
              hidden
              tabIndex={-1}
              aria-hidden
              onChange={onFiles}
            />
            {refused !== null && (
              <p role="alert" className="text-sm text-red-400">
                {refused}
              </p>
            )}
          </div>
        </SettingRow>
        <SettingRow label="Voice">
          {named === "" && voice === null ? (
            <p className={HELP}>Add a name first.</p>
          ) : (
            <div className="w-full space-y-1.5 md:max-w-[32rem]">
              <VoiceRow
                client={client}
                voice={voice}
                pickFor={pickFor}
                choose={voice ? "Change" : "Choose voice"}
                onPick={(picked) => {
                  setVoice(picked);
                  toast.success(`${picked.name} chosen. Save ${pickFor} to keep it.`);
                }}
              />
              {voiceChanged && (
                <p className={HELP}>
                  {person === undefined ? "Chosen." : "Changed."} It&apos;s linked to {pickFor} when
                  you save. Cancel drops it.
                </p>
              )}
            </div>
          )}
        </SettingRow>
        <SettingRow label="Pronunciation" description="Only needed if the voice says it wrong.">
          <Pronunciation client={client} voice={voice} name={named} sayAs={sayAs} set={setSayAs} />
        </SettingRow>
        {person !== undefined && (
          <div className="border-t px-4 py-3">
            <AlertDialog open={asking} onOpenChange={setAsking}>
              {/* The button is the dialog's trigger, so closing the dialog puts focus back on it. */}
              <AlertDialogTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="-ml-2 text-red-400 hover:text-red-300"
                >
                  <Trash2 aria-hidden />
                  Remove person
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent className="max-w-md">
                <AlertDialogHeader>
                  <AlertDialogTitle>Remove {person.name}?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This removes them and their photos from {client.name}. Their voice stays in the
                    ElevenLabs account.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel asChild>
                    <Button type="button" variant="outline">
                      Keep {person.name.split(" ")[0]}
                    </Button>
                  </AlertDialogCancel>
                  <Button
                    type="button"
                    className="bg-red-700 text-white hover:bg-red-700/90"
                    onClick={remove}
                  >
                    Remove person
                  </Button>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        )}
      </article>
    </ActionForm>
  );
}

/**
 * How a name is said, on an open card: Hear it, and, once it's said wrong, the name typed the way
 * it sounds, heard again until it's right, or put back to being read as written.
 */
function Pronunciation({
  client,
  voice,
  name,
  sayAs,
  set,
}: {
  client: ClientRef;
  voice: HeldVoice | null;
  name: string;
  sayAs: string;
  set: (sayAs: string) => void;
}) {
  const field = useId();
  const [typing, setTyping] = useState(sayAs !== "");
  // Each way the name was typed to sound and heard, so the ones that were wrong aren't tried again.
  const [tried, setTried] = useState<string[]>([]);
  const hearButton = useRef<HTMLButtonElement>(null);
  const focusField = useRef(false);
  const earlier = tried.filter((each) => each !== sayAs.trim());
  return (
    <div className="w-full space-y-3 md:max-w-[32rem]">
      <HearIt
        client={client}
        voice={voice}
        name={name}
        sayAs={sayAs}
        button={hearButton}
        onHeard={(said) => {
          if (said === "") return;
          setTried((had) => (had.includes(said) ? had : [...had, said]));
        }}
      />
      {!typing ? (
        <p className={HELP}>
          Said wrong?{" "}
          <Button
            type="button"
            variant="link"
            className="h-auto p-0 text-[0.8125rem] font-medium text-foreground underline underline-offset-2"
            onClick={() => {
              focusField.current = true;
              setTyping(true);
            }}
          >
            Type it the way it sounds
          </Button>
        </p>
      ) : (
        <div className="grid gap-1.5">
          <label htmlFor={field} className="text-sm font-medium">
            Say it like <span className="font-normal text-muted-foreground">optional</span>
          </label>
          <Input
            id={field}
            ref={(input) => {
              if (input && focusField.current) {
                focusField.current = false;
                input.focus();
              }
            }}
            className="h-9 w-full md:max-w-xs"
            autoComplete="off"
            maxLength={SAY_AS_LENGTH}
            placeholder="dayl WIT-uh-ker"
            aria-describedby={`${field}-help`}
            value={sayAs}
            onChange={(event) => set(event.target.value)}
            onKeyDown={(event) => {
              // Enter plays it, and leaves the card open.
              if (event.key !== "Enter") return;
              event.preventDefault();
              hearButton.current?.click();
            }}
          />
          <p id={`${field}-help`} className={HELP}>
            The whole name, typed the way it sounds: hyphens between parts,{" "}
            <strong className="font-semibold text-foreground">CAPITALS</strong> for the loud part.
            Hear it again until it&apos;s right; Enter plays it.
          </p>
          {earlier.length > 0 && (
            <p className={HELP}>
              Tried:{" "}
              {earlier.map((each, at) => (
                <span key={each}>
                  {at > 0 && " · "}
                  <s>{each}</s>
                </span>
              ))}
            </p>
          )}
          {sayAs.trim() !== "" && (
            <Button
              type="button"
              variant="link"
              className="h-auto w-fit p-0 text-[0.8125rem] font-normal text-muted-foreground underline underline-offset-2 hover:text-foreground"
              onClick={() => {
                set("");
                setTyping(false);
              }}
            >
              Read it as written instead
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

/** The People section of a client's Profile. */
export function PeopleSection({
  client,
  people,
  open,
  show,
}: {
  client: ClientRef;
  people: Person[];
  /** The Profile's card that's open, if any. One is open at a time. */
  open: string | null;
  show: (card: string | null) => unknown;
}) {
  return (
    <section>
      <header className="mb-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          <h2 className="text-base font-semibold leading-6">People</h2>
          <p className={cn(HELP, "max-w-[70ch]")}>
            Anyone who speaks in a reel, mascots included. Everyone here has a voice. Someone who
            only appears and never talks goes in Reference objects.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={open !== null}
          onClick={() => show(NEW_PERSON)}
        >
          <Plus aria-hidden />
          Add person
        </Button>
      </header>
      <div className="space-y-4">
        {people.length === 0 && open !== NEW_PERSON && (
          <div className="rounded-lg border bg-card px-4 py-7 text-center">
            <p className="text-sm font-medium">
              Add the people who appear or speak in this client&apos;s content.
            </p>
            <p className={cn(HELP, "mt-1")}>
              An owner, a crew lead, or a narrator who&apos;s only a voice.
            </p>
          </div>
        )}
        {people.map((person) => (
          <PersonCard key={person.id} person={person} client={client} open={open} show={show} />
        ))}
        {open === NEW_PERSON && <PersonEditor client={client} close={() => show(null)} />}
      </div>
    </section>
  );
}
