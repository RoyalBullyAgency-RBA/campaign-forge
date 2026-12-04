// PROTOTYPE, throwaway. People on a client: photos, a voice from the ElevenLabs account, and how to say their name.
// In real content a person is used only when someone attaches them to an asset and mentions them in plain words.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { AudioLines, Loader2, Play, Plus, Search, Trash2, X } from "lucide-react";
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
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { EL_VOICES, KIND_LABEL, LIBRARY_MATCH, kindOf, newId, voiceModel, type Client, type ElVoice, type Person, type VoiceKind } from "./data";
import { EditButton, useEditLock } from "./ClientPages";
import { useStore } from "./store";
import { Badge, Card, Hint, PhotoEditor, PhotoTile, Section, SettingRow, ValueBox, speak } from "./ui";

// The short sentence "Hear it" sends. Short, because each preview is billed by character.
const previewLine = (p: Person) => `This is ${p.name.trim() || "this person"}.`;

export function PeopleSection({ c }: { c: Client }) {
  const { editing, start } = useEditLock();
  const [fresh, setFresh] = useState<Person | null>(null);
  const people = fresh ? [...c.people, fresh] : c.people;
  return (
    <Section
      title="People"
      description="Anyone who speaks in a reel, mascots included. Everyone here has a voice. Someone who only appears and never talks goes in Reference objects."
      actions={
        <Button
          variant="outline"
          size="sm"
          disabled={editing !== null}
          onClick={() => {
            // A person always has a voice: a new one starts on a stock voice until you pick or clone theirs.
            const p: Person = { id: newId("p"), name: "", title: "", photos: [], voiceId: EL_VOICES.find((v) => v.category === "premade")!.voice_id, sayAs: "" };
            setFresh(p);
            start(p.id);
          }}
        >
          <Plus aria-hidden /> Add person
        </Button>
      }
    >
      <div className="space-y-4">
        {people.length === 0 && (
          <Card padded className="text-center">
            <div className="py-4">
              <p className="text-sm font-medium">Add the people who appear or speak in this client's content.</p>
              <Hint className="mt-1">An owner, a crew lead, or a narrator who's only a voice.</Hint>
            </div>
          </Card>
        )}
        {people.map((p) => (
          <PersonCard key={p.id} c={c} p={p} isNew={p.id === fresh?.id} onDone={() => setFresh(null)} />
        ))}
      </div>
    </Section>
  );
}

function CardTitle({ title, sub }: { title: ReactNode; sub?: ReactNode }) {
  return (
    <div className="min-w-0">
      <h3 className="text-sm font-semibold leading-6">{title}</h3>
      {sub && <Hint>{sub}</Hint>}
    </div>
  );
}

function PersonCard({ c, p, isNew, onDone }: { c: Client; p: Person; isNew: boolean; onDone: () => void }) {
  const { editing } = useEditLock();
  if (editing === p.id) return <PersonEditor c={c} p={p} isNew={isNew} onDone={onDone} />;
  return (
    <Card
      header={
        <>
          <CardTitle title={p.name} sub={p.title || undefined} />
          <EditButton id={p.id} />
        </>
      }
    >
      <SettingRow label="Photos">
        {p.photos.length === 0 ? (
          <ValueBox empty>No photos. Fine for someone who's only a voice.</ValueBox>
        ) : (
          <div className="flex flex-wrap gap-2">
            {p.photos.map((ph) => (
              <PhotoTile key={ph.id} name={ph.name} previewUrl={ph.previewUrl} size="sm" />
            ))}
          </div>
        )}
      </SettingRow>
      <SettingRow label="Voice">
        <VoiceRow c={c} p={p} />
      </SettingRow>
      <SettingRow label="Pronunciation" description="How the voice says their name.">
        <PronunciationView c={c} p={p} />
      </SettingRow>
    </Card>
  );
}

function PersonEditor({ c, p, isNew, onDone }: { c: Client; p: Person; isNew: boolean; onDone: () => void }) {
  const { stop } = useEditLock();
  const { savePerson, removePerson, log } = useStore();
  const [draft, setDraft] = useState(() => structuredClone(p));
  const [confirm, setConfirm] = useState(false);
  // The voice, like every other field, lives in the draft until Save. Cancel drops it.
  const voiceChanged = draft.voiceId !== p.voiceId;
  const cancel = () => {
    stop();
    onDone();
  };
  return (
    <Card
      // Cancel and Save take the Edit button's place; an editing card's header sticks (see Card).
      header={
        <>
          <CardTitle title={isNew ? "New person" : `Editing ${p.name}`} />
          <div className="flex shrink-0 items-center gap-2">
            <Button variant="ghost" size="sm" onClick={cancel}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={!draft.name.trim()}
              onClick={() => {
                const saved = { ...draft, name: draft.name.trim(), title: draft.title.trim(), sayAs: draft.sayAs.trim() };
                savePerson(c.id, saved);
                const rules = saved.sayAs ? `alias rule ${saved.name} → ${saved.sayAs} in the client's dictionary` : "";
                log(`Would save ${saved.name}: ${saved.photos.length} photo${saved.photos.length === 1 ? "" : "s"}${voiceChanged ? `, voice ${saved.voiceId ?? "none"}` : ""}${rules ? `, and set the ${rules}` : ""}.`);
                stop();
                onDone();
                toast.success(isNew ? "Person added" : "Person saved");
              }}
            >
              {isNew ? "Add person" : "Save person"}
            </Button>
          </div>
        </>
      }
      editing
      footer={
        !isNew && (
          <Button variant="ghost" size="sm" className="-ml-2 mr-auto text-destructive hover:text-destructive" onClick={() => setConfirm(true)}>
            <Trash2 aria-hidden /> Remove person
          </Button>
        )
      }
    >
      <SettingRow label="Name" htmlFor={`pn-${p.id}`}>
        <Input id={`pn-${p.id}`} className="h-9 max-w-sm" autoFocus value={draft.name} placeholder="Dale Whitaker" onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
      </SettingRow>
      <SettingRow label="Title" badge="optional" htmlFor={`pt-${p.id}`} description="Only for how to introduce them.">
        <Input id={`pt-${p.id}`} className="h-9 max-w-sm" value={draft.title} placeholder="Owner" onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
      </SettingRow>
      <SettingRow label="Photos">
        <PhotoEditor photos={draft.photos} onChange={(photos) => setDraft({ ...draft, photos })} label={`Add photos of ${draft.name || "this person"}`} />
      </SettingRow>
      <SettingRow label="Voice">
        {isNew && !draft.name.trim() ? (
          <Hint>Add a name first.</Hint>
        ) : (
          <div className="space-y-1.5">
            <VoiceRow c={c} p={draft} onPick={(v) => setDraft((d) => ({ ...d, voiceId: v.voice_id }))} />
            {voiceChanged && <Hint>{p.voiceId ? "Changed." : "Chosen."} It's linked to {draft.name.trim() || "this person"} when you save. Cancel drops it.</Hint>}
          </div>
        )}
      </SettingRow>
      <SettingRow label="Pronunciation" description="Only needed if the voice says it wrong.">
        <PronunciationEditor c={c} p={draft} onChange={(patch) => setDraft({ ...draft, ...patch })} />
      </SettingRow>
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {p.name}?</AlertDialogTitle>
            <AlertDialogDescription>This removes them and their photos from {c.name}. Their voice stays in the ElevenLabs account.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep {p.name.split(" ")[0]}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                removePerson(c.id, p.id);
                stop();
              }}
            >
              Remove person
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

// ---- Voice ----

function KindBadge({ kind }: { kind: VoiceKind }) {
  return <Badge>{KIND_LABEL[kind]}</Badge>;
}

function PlayPreview({ v, compact }: { v: ElVoice; compact?: boolean }) {
  return (
    <Button
      type="button"
      variant="outline"
      className="shrink-0"
      size="sm"
      onClick={() => (v.preview_url ? playOnce(v.preview_url) : speak(`Hi, this is ${v.name.replace(/\s*\(.*\)$/, "")}. Here's how I sound.`, { gender: v.labels.gender }))}
      aria-label={`Play preview of ${v.name}`}
      title={v.preview_url ? "ElevenLabs' own preview of this voice. Free." : "No preview from ElevenLabs, so your browser's voice reads a line."}
    >
      <Play aria-hidden /> {compact ? "Preview" : "Play preview"}
    </Button>
  );
}

// `onPick`: in an editing card, a choice goes to the draft and waits for Save. Without it, the choice is saved at once.
function VoiceRow({ c, p, onPick }: { c: Client; p: Person; onPick?: (v: ElVoice) => void }) {
  const { voices } = useStore();
  const [open, setOpen] = useState(false);
  const v = voices.find((x) => x.voice_id === p.voiceId);
  return (
    <div className="flex items-center gap-2">
      {v ? (
        <>
          <ValueBox className="w-auto min-w-0 flex-1" title={v.name}>
            <AudioLines className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className="min-w-0 truncate font-medium">{v.name}</span>
            <span className="ml-auto">
              <KindBadge kind={kindOf(v.category)} />
            </span>
          </ValueBox>
          <PlayPreview v={v} compact />
        </>
      ) : (
        <ValueBox empty className="w-auto min-w-0 flex-1">
          No voice chosen
        </ValueBox>
      )}
      <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={() => setOpen(true)}>
        {v ? "Change" : "Choose voice"}
      </Button>
      <VoiceDialog c={c} p={p} open={open} onOpenChange={setOpen} onPick={onPick} />
    </div>
  );
}

type Filter = "all" | VoiceKind;
const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "cloned", label: "Cloned" },
  { key: "default", label: "Default" },
  { key: "designed", label: "Designed" },
  { key: "library", label: "From library" },
];

function VoiceDialog({ c, p, open, onOpenChange, onPick }: { c: Client; p: Person; open: boolean; onOpenChange: (v: boolean) => void; onPick?: (v: ElVoice) => void }) {
  const [tab, setTab] = useState("pick");
  const { setVoice } = useStore();
  const name = p.name.trim() || "this person";
  // Link a voice to the person: into the draft while editing, otherwise saved now.
  const choose = (v: ElVoice) => {
    if (onPick) {
      onPick(v);
      toast.success(`${v.name} chosen. Save ${name} to keep it.`);
    } else {
      setVoice(c.id, p.id, v);
      toast.success(`${v.name} selected for ${name}`);
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[calc(100vh-5rem)] max-w-3xl flex-col gap-0 p-0">
        <DialogHeader className="border-b px-5 py-4 text-left">
          <DialogTitle className="text-base">Choose a voice for {name}</DialogTitle>
          <DialogDescription>Voices come from the agency's ElevenLabs account.</DialogDescription>
        </DialogHeader>
        <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col">
          <TabsList className="mx-5 mt-4 h-9 w-fit">
            <TabsTrigger value="pick">Pick a voice</TabsTrigger>
            <TabsTrigger value="clone">Clone from a recording</TabsTrigger>
          </TabsList>
          <TabsContent value="pick" className="mt-0 min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-4">
            <PickVoice p={p} choose={choose} onPicked={() => onOpenChange(false)} />
          </TabsContent>
          <TabsContent value="clone" className="mt-0 min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-4">
            <CloneVoice c={c} p={p} choose={choose} drafting={!!onPick} onDone={() => onOpenChange(false)} />
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}

function PickVoice({ p, choose, onPicked }: { p: Person; choose: (v: ElVoice) => void; onPicked: () => void }) {
  const { voices } = useStore();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const shown = voices.filter((v) => (filter === "all" || kindOf(v.category) === filter) && `${v.name} ${v.description ?? ""} ${Object.values(v.labels).join(" ")}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search voices" aria-label="Search voices" className="h-9 pl-9" />
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Filter by kind">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            aria-pressed={filter === f.key}
            onClick={() => setFilter(f.key)}
            className={cn(
              "h-7 rounded-md border px-2.5 text-[0.8125rem] outline-none focus-visible:ring-2 focus-visible:ring-ring",
              filter === f.key ? "bg-accent font-medium text-accent-foreground" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
            )}
          >
            {f.label}
          </button>
        ))}
      </div>
      <ul className="mt-4 divide-y rounded-md border">
        {shown.length === 0 && <li className="px-4 py-6 text-center text-muted-foreground">No voices match.</li>}
        {shown.map((v) => {
          const current = v.voice_id === p.voiceId;
          const joined = [v.labels.accent, v.labels.gender, v.labels.age].filter(Boolean).join(", ");
          const labels = joined.charAt(0).toUpperCase() + joined.slice(1);
          return (
            <li key={v.voice_id} className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5", current && "bg-muted/50")}>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{v.name}</span>
                  <KindBadge kind={kindOf(v.category)} />
                  {v.needs_verification && <Badge tone="warning">Needs verification</Badge>}
                </p>
                <p className="text-[0.8125rem] leading-5 text-muted-foreground">
                  {labels}
                  {labels && v.description ? ". " : ""}
                  {v.description}
                </p>
              </div>
              <PlayPreview v={v} compact />
              {current ? (
                <span className="w-[4.5rem] text-center text-sm font-medium text-muted-foreground">Current</span>
              ) : (
                <Button
                  size="sm"
                  className="w-[4.5rem]"
                  disabled={v.needs_verification}
                  title={v.needs_verification ? "Verify it in ElevenLabs first" : undefined}
                  onClick={() => {
                    choose(v);
                    onPicked();
                  }}
                >
                  Select
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// POST /v1/voices/add can come back usable, with requires_verification, or refused because it matches a protected
// library voice. The mock always succeeds; the screens for the other two stay below for when the real call returns them.
type Outcome = "success" | "requires_verification" | "library_voice_match";
const mockAddVoice = (): Outcome => "success";
type CloneState = { step: "form" } | { step: "cloning"; pct: number } | { step: "verify"; voice: ElVoice } | { step: "match" };

function CloneVoice({ c, p, choose, drafting, onDone }: { c: Client; p: Person; choose: (v: ElVoice) => void; drafting: boolean; onDone: () => void }) {
  const { subscription: sub, addVoice, log } = useStore();
  const [consent, setConsent] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [denoise, setDenoise] = useState(false);
  const [name, setName] = useState(`${p.name} (${c.name})`);
  const [state, setState] = useState<CloneState>({ step: "form" });
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<number>();
  useEffect(() => () => window.clearInterval(timer.current), []);

  const blocked = !sub.can_use_instant_voice_cloning
    ? `The ${sub.tier} plan can't clone voices. Upgrade the ElevenLabs plan to clone.`
    : sub.voice_slots_used >= sub.voice_limit
      ? "All voice slots are used. Delete a voice in ElevenLabs to free one."
      : null;
  const ready = !blocked && consent && files.length > 0 && name.trim();

  const finish = () => {
    const v: ElVoice = { voice_id: newId("v").replace(/-/g, "").slice(0, 20), name: name.trim(), category: "cloned", labels: {}, description: "Cloned from a recording", preview_url: null };
    log(
      `Would POST /v1/voices/add with name "${name.trim()}", ${files.length} file${files.length === 1 ? "" : "s"}${denoise ? ", remove_background_noise on" : ""}. The recording isn't stored.${drafting ? " The new voice is in the account at once; linking it to the person waits for Save." : ""}`,
    );
    const outcome = mockAddVoice();
    if (outcome === "success") {
      addVoice(v, true);
      choose(v);
      onDone();
    } else if (outcome === "requires_verification") {
      const pending = { ...v, needs_verification: true };
      addVoice(pending, true);
      setState({ step: "verify", voice: pending });
    } else setState({ step: "match" });
  };

  const start = () => {
    setState({ step: "cloning", pct: 8 });
    timer.current = window.setInterval(() => {
      setState((s) => {
        if (s.step !== "cloning") return s;
        if (s.pct >= 100) {
          window.clearInterval(timer.current);
          window.setTimeout(finish, 0);
          return s;
        }
        return { step: "cloning", pct: Math.min(100, s.pct + 23) };
      });
    }, 350);
  };

  if (state.step === "cloning")
    return (
      <div className="py-10 text-center">
        <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" aria-hidden />
        <p className="mt-3 font-medium">Cloning {p.name}'s voice</p>
        <Hint className="mt-1">Sending {files.length} recording{files.length === 1 ? "" : "s"} to ElevenLabs.</Hint>
        <Progress value={state.pct} className="mx-auto mt-5 h-1.5 max-w-xs" />
      </div>
    );

  if (state.step === "verify")
    return (
      <div className="space-y-4 py-4">
        <p className="text-base font-semibold">Saved, but not usable yet</p>
        <p className="max-w-[60ch]">
          ElevenLabs wants to verify "{state.voice.name}" before it can be used. It's in the account now. Once it's verified in ElevenLabs, you can select it here.
        </p>
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={() => {
              log("Would open the voice in ElevenLabs (elevenlabs.io/app/voice-lab) in a new tab.");
              toast("In the real app this opens ElevenLabs");
            }}
          >
            Open ElevenLabs
          </Button>
          <Button variant="ghost" onClick={onDone}>
            Close
          </Button>
        </div>
      </div>
    );

  if (state.step === "match")
    return (
      <div className="space-y-4 py-4">
        <p className="text-base font-semibold">This recording matches a library voice</p>
        <p className="max-w-[60ch]">
          It sounds like <span className="font-medium">{LIBRARY_MATCH.name}</span>, a protected voice in the ElevenLabs Voice Library, so ElevenLabs won't clone it. You can use{" "}
          {LIBRARY_MATCH.name} instead.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <PlayPreview v={LIBRARY_MATCH} />
          <Button
            onClick={() => {
              addVoice(LIBRARY_MATCH, false);
              choose(LIBRARY_MATCH);
              log(`Would add library voice ${LIBRARY_MATCH.voice_id} to the account${drafting ? ". Linking it waits for Save." : " and link it."}`);
              onDone();
            }}
          >
            Use {LIBRARY_MATCH.name}
          </Button>
          <Button variant="ghost" onClick={() => setState({ step: "form" })}>
            Back
          </Button>
        </div>
      </div>
    );

  return (
    <div className="space-y-5">
      <p className={cn("text-sm", blocked ? "font-medium text-foreground" : "text-muted-foreground")}>
        {sub.voice_slots_used} of {sub.voice_limit} voice slots used on the {sub.tier} plan.
        {blocked && <span className="block font-normal text-muted-foreground">{blocked}</span>}
      </p>

      <fieldset disabled={!!blocked} className="space-y-5 disabled:opacity-60">
        <label className="flex items-start gap-3 rounded-md border px-4 py-3">
          <Checkbox checked={consent} onCheckedChange={(v) => setConsent(v === true)} className="mt-0.5" disabled={!!blocked} />
          <span>
            <span className="font-medium">{p.name} agreed to have their voice cloned</span>
            <span className="block text-[0.8125rem] leading-5 text-muted-foreground">Required. Keep their written or recorded consent on file.</span>
          </span>
        </label>

        <div>
          <p className="text-sm font-medium">Recording</p>
          <Hint className="mt-0.5">1–2 minutes of one person talking. No music or background noise.</Hint>
          {files.length > 0 && (
            <ul className="mt-2 divide-y rounded-md border">
              {files.map((f, i) => (
                <li key={`${f.name}-${i}`} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <AudioLines className="h-4 w-4 text-muted-foreground" aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{f.name}</span>
                  <span className="tabular-nums text-muted-foreground">{(f.size / 1_048_576).toFixed(1)} MB</span>
                  <button type="button" onClick={() => setFiles(files.filter((_, j) => j !== i))} aria-label={`Remove ${f.name}`} className="rounded p-1 text-muted-foreground outline-none hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring">
                    <X className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => input.current?.click()}>
            <Plus aria-hidden /> {files.length ? "Add more files" : "Choose audio files"}
          </Button>
          <input
            ref={input}
            type="file"
            accept="audio/*"
            multiple
            className="sr-only"
            aria-label="Audio files"
            data-testid="clone-files"
            onChange={(e) => {
              setFiles([...files, ...Array.from(e.target.files ?? [])]);
              e.target.value = "";
            }}
          />
        </div>

        <div className="flex items-start justify-between gap-4">
          <div>
            <Label htmlFor="denoise" className="text-sm font-medium">
              Remove background noise
            </Label>
            <Hint className="mt-0.5">Only if the recording is noisy. It can make clean recordings worse.</Hint>
          </div>
          <Switch id="denoise" checked={denoise} onCheckedChange={setDenoise} />
        </div>

        <div className="grid max-w-md gap-1.5">
          <Label htmlFor="voice-name">Voice name in ElevenLabs</Label>
          <Input id="voice-name" className="h-9" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
      </fieldset>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <Hint>The recording goes to ElevenLabs. Campaign Forge doesn't keep it.</Hint>
        <Button disabled={!ready} onClick={start}>
          Clone voice
        </Button>
      </div>

    </div>
  );
}

// ---- Pronunciation ----
// Play the name first; only if the voice says it wrong, type it the way it sounds and play again until it's right.
// The text goes in the name's place as plain text, so every model reads it. No IPA (4 Dec; see the name-pronunciation
// spike, prototype/name-pronunciation). Each Hear it is saved against its exact input (voice, model, text), so playing
// it again with nothing changed costs nothing.

// One sound at a time: starting another stops the last.
let playing: HTMLAudioElement | null = null;
function playOnce(src: string) {
  playing?.pause();
  playing = new Audio(src);
  void playing.play();
}

// Real: the dev server's proxy asks ElevenLabs for "This is <name>." in this person's voice and the client's model, with
// the name replaced by its "say it like" text when there is one. The take is saved against that exact input.
function useHear(c: Client, p: Person, unsaved?: boolean, onHeard?: (sayAs: string) => void) {
  const { voices, log, live, loadAccount } = useStore();
  const v = voices.find((x) => x.voice_id === p.voiceId);
  const model = voiceModel(c.voiceModel);
  const line = previewLine(p);
  const [state, setState] = useState<{ busy: boolean; note: string }>({ busy: false, note: "" });
  const hear = async () => {
    if (!v || state.busy) return;
    setState({ busy: true, note: "" });
    try {
      const res = await fetch("/api/el/hear", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ voiceId: v.voice_id, modelId: model.id, text: line, name: p.name, sayAs: p.sayAs }) });
      // No proxy or no key on this machine: the browser's own voice stands in.
      if (res.status === 503 || res.status === 404) {
        speak(p.sayAs.trim() ? line.split(p.name.trim()).join(p.sayAs.trim()) : line, { gender: v.labels.gender });
        setState({ busy: false, note: "No ElevenLabs key on this machine, so this was your browser's voice." });
        onHeard?.(p.sayAs.trim());
        return;
      }
      if (!res.ok) throw new Error(((await res.json()) as { error: string }).error);
      const hit = res.headers.get("x-cache") === "hit";
      const chars = res.headers.get("x-characters");
      const sent = decodeURIComponent(res.headers.get("x-text") ?? line);
      playOnce(URL.createObjectURL(await res.blob()));
      const note = hit ? "Saved take, played again. No credits." : `New take: ${chars} ElevenLabs characters.`;
      setState({ busy: false, note });
      onHeard?.(p.sayAs.trim());
      log(`ElevenLabs ${model.id}, voice ${v.name}: "${sent}"${unsaved ? " (unsaved change)" : ""}. ${note}`);
      if (!hit) void loadAccount();
    } catch (e) {
      setState({ busy: false, note: `ElevenLabs said no: ${String(e).slice(0, 160)}` });
    }
  };
  return { hear, ready: !!v, busy: state.busy, note: state.note || `${model.name}${live ? ", real ElevenLabs" : ""}.` };
}

function HearButton({ h }: { h: ReturnType<typeof useHear> }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <Button type="button" variant="outline" size="sm" disabled={!h.ready || h.busy} onClick={() => void h.hear()}>
        {h.busy ? <Loader2 className="animate-spin" aria-hidden /> : <Play aria-hidden />} Hear it
      </Button>
      <Hint>{h.note}</Hint>
    </div>
  );
}

function PronunciationView({ c, p }: { c: Client; p: Person }) {
  const h = useHear(c, p);
  return (
    <div className="space-y-2">
      <ValueBox empty={!p.sayAs} className="max-w-sm">
        <span className="w-16 shrink-0 text-muted-foreground">Said as</span>
        <span className={cn("min-w-0 truncate", p.sayAs && "font-medium")}>{p.sayAs || "Read as written."}</span>
      </ValueBox>
      <HearButton h={h} />
    </div>
  );
}

function PronunciationEditor({ c, p, onChange }: { c: Client; p: Person; onChange: (patch: Partial<Person>) => void }) {
  const [open, setOpen] = useState(!!p.sayAs);
  const [tried, setTried] = useState<string[]>([]);
  const h = useHear(c, p, true, (said) => said && setTried((t) => (t.includes(said) ? t : [...t, said])));
  const earlier = tried.filter((t) => t !== p.sayAs.trim());
  return (
    <div className="max-w-xl space-y-3">
      <HearButton h={h} />
      {!open ? (
        <Hint>
          Said wrong?{" "}
          <button type="button" className="font-medium text-foreground underline underline-offset-2 hover:text-primary" onClick={() => setOpen(true)}>
            Type it the way it sounds
          </button>
        </Hint>
      ) : (
        <div className="grid gap-1.5">
          <Label htmlFor={`say-${p.id}`}>
            Say it like <span className="font-normal text-muted-foreground">optional</span>
          </Label>
          <Input
            id={`say-${p.id}`}
            autoFocus={!p.sayAs}
            className="h-9 max-w-xs"
            value={p.sayAs}
            placeholder="dayl WIT-uh-ker"
            onChange={(e) => onChange({ sayAs: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void h.hear();
              }
            }}
          />
          <Hint>
            The whole name, typed the way it sounds: hyphens between parts, <span className="font-semibold text-foreground">CAPITALS</span> for the loud part. Hear it again until it's right; Enter plays it.
          </Hint>
          {earlier.length > 0 && (
            <Hint>
              Tried:{" "}
              {earlier.map((t, i) => (
                <span key={t}>
                  {i > 0 && " · "}
                  <s>{t}</s>
                </span>
              ))}
            </Hint>
          )}
          {p.sayAs && (
            <button type="button" className="w-fit text-[0.8125rem] text-muted-foreground underline underline-offset-2 hover:text-foreground" onClick={() => { onChange({ sayAs: "" }); setOpen(false); }}>
              Read it as written instead
            </button>
          )}
        </div>
      )}
    </div>
  );
}
