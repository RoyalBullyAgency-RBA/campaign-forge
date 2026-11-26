// PROTOTYPE, throwaway. People on a client: photos, a voice from the ElevenLabs account, and how to say their name.
// In real content a person is used only when someone attaches them to an asset and mentions them in plain words.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AudioLines, ChevronRight, Loader2, Play, Plus, Search, Trash2, X } from "lucide-react";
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
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { KIND_LABEL, LIBRARY_MATCH, kindOf, newId, type Client, type ElVoice, type Person, type VoiceKind } from "./data";
import { EditButton, useEditLock } from "./ClientPages";
import { useStore } from "./store";
import { Badge, Card, Hint, PhotoEditor, PhotoTile, Section, SettingRow, ValueBox, speak } from "./ui";

const introLine = (p: Person, c: Client) => {
  const said = p.soundsLike.trim() || p.name;
  const biz = c.business.nameInContent[0]?.value || c.name;
  return p.title.trim() ? `Hi, I'm ${said}, ${p.title.trim().toLowerCase()} of ${biz}.` : `Hi, I'm ${said} from ${biz}.`;
};

export function PeopleSection({ c }: { c: Client }) {
  const { editing, start } = useEditLock();
  const [fresh, setFresh] = useState<Person | null>(null);
  const people = fresh ? [...c.people, fresh] : c.people;
  return (
    <Section
      title="People"
      description="Optional. Someone appears in a piece of content only when you attach them to it and mention them."
      actions={
        <Button
          variant="outline"
          size="sm"
          disabled={editing !== null}
          onClick={() => {
            const p: Person = { id: newId("p"), name: "", title: "", photos: [], voiceId: null, soundsLike: "", ipa: "" };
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
      <SettingRow label="Pronunciation">
        {p.soundsLike ? (
          <div className="flex flex-wrap items-center gap-2">
            <ValueBox className="w-auto min-w-0 flex-1">
              <span className="text-muted-foreground">Sounds like</span>
              <span className="font-medium">{p.soundsLike}</span>
            </ValueBox>
            <HearIt c={c} p={p} />
          </div>
        ) : (
          <ValueBox empty>Not set. Add a sounds-like spelling if the name is easy to say wrong.</ValueBox>
        )}
      </SettingRow>
    </Card>
  );
}

function PersonEditor({ c, p, isNew, onDone }: { c: Client; p: Person; isNew: boolean; onDone: () => void }) {
  const { stop } = useEditLock();
  const { savePerson, removePerson, log } = useStore();
  const [draft, setDraft] = useState(() => structuredClone(p));
  const [confirm, setConfirm] = useState(false);
  const live = c.people.find((x) => x.id === p.id);
  // The voice is chosen in its own dialog and saved right away, so keep the draft's voice in step.
  const voiceId = live?.voiceId ?? draft.voiceId;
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
                savePerson(c.id, { ...draft, voiceId, name: draft.name.trim(), title: draft.title.trim() });
                log(`Would save ${draft.name.trim()}: ${draft.photos.length} photo${draft.photos.length === 1 ? "" : "s"}${draft.soundsLike ? `, sounds like "${draft.soundsLike}"` : ""}${draft.ipa ? `, IPA ${draft.ipa}` : ""}.`);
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
        {isNew && !draft.name.trim() ? <Hint>Add a name first.</Hint> : isNew ? <Hint>Add the person first, then choose a voice.</Hint> : <VoiceRow c={c} p={{ ...draft, voiceId }} />}
      </SettingRow>
      <SettingRow label="Pronunciation">
        <PronunciationEditor c={c} p={{ ...draft, voiceId }} onChange={(patch) => setDraft({ ...draft, ...patch })} />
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
      onClick={() => speak(`Hi, this is ${v.name.replace(/\s*\(.*\)$/, "")}. Here's how I sound.`, { gender: v.labels.gender })}
      aria-label={`Play preview of ${v.name}`}
      title="Plays a preview. In the prototype it's your browser's own voice."
    >
      <Play aria-hidden /> {compact ? "Preview" : "Play preview"}
    </Button>
  );
}

function VoiceRow({ c, p }: { c: Client; p: Person }) {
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
      <VoiceDialog c={c} p={p} open={open} onOpenChange={setOpen} />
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

function VoiceDialog({ c, p, open, onOpenChange }: { c: Client; p: Person; open: boolean; onOpenChange: (v: boolean) => void }) {
  const [tab, setTab] = useState("pick");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[calc(100vh-5rem)] max-w-3xl flex-col gap-0 p-0">
        <DialogHeader className="border-b px-5 py-4 text-left">
          <DialogTitle className="text-base">Choose a voice for {p.name}</DialogTitle>
          <DialogDescription>Voices come from the agency's ElevenLabs account.</DialogDescription>
        </DialogHeader>
        <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col">
          <TabsList className="mx-5 mt-4 h-9 w-fit">
            <TabsTrigger value="pick">Pick a voice</TabsTrigger>
            <TabsTrigger value="clone">Clone from a recording</TabsTrigger>
          </TabsList>
          <TabsContent value="pick" className="mt-0 min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-4">
            <PickVoice c={c} p={p} onPicked={() => onOpenChange(false)} />
          </TabsContent>
          <TabsContent value="clone" className="mt-0 min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-4">
            <CloneVoice c={c} p={p} onDone={() => onOpenChange(false)} />
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}

function PickVoice({ c, p, onPicked }: { c: Client; p: Person; onPicked: () => void }) {
  const { voices, setVoice } = useStore();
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
                    setVoice(c.id, p.id, v);
                    toast.success(`${v.name} selected for ${p.name}`);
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

type Outcome = "success" | "requires_verification" | "library_voice_match";
type AccountDemo = "normal" | "full" | "no_clone";
type CloneState = { step: "form" } | { step: "cloning"; pct: number } | { step: "verify"; voice: ElVoice } | { step: "match" };

function CloneVoice({ c, p, onDone }: { c: Client; p: Person; onDone: () => void }) {
  const { subscription, addVoice, setVoice, log } = useStore();
  const [consent, setConsent] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [denoise, setDenoise] = useState(false);
  const [name, setName] = useState(`${p.name} (${c.name})`);
  const [outcome, setOutcome] = useState<Outcome>("success");
  const [account, setAccount] = useState<AccountDemo>("normal");
  const [state, setState] = useState<CloneState>({ step: "form" });
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<number>();
  useEffect(() => () => window.clearInterval(timer.current), []);

  const sub = useMemo(
    () =>
      account === "full"
        ? { ...subscription, voice_slots_used: subscription.voice_limit }
        : account === "no_clone"
          ? { ...subscription, tier: "Free", can_use_instant_voice_cloning: false }
          : subscription,
    [account, subscription],
  );
  const blocked = !sub.can_use_instant_voice_cloning
    ? `The ${sub.tier} plan can't clone voices. Upgrade the ElevenLabs plan to clone.`
    : sub.voice_slots_used >= sub.voice_limit
      ? "All voice slots are used. Delete a voice in ElevenLabs to free one."
      : null;
  const ready = !blocked && consent && files.length > 0 && name.trim();

  const finish = () => {
    const v: ElVoice = { voice_id: newId("v").replace(/-/g, "").slice(0, 20), name: name.trim(), category: "cloned", labels: {}, description: "Cloned from a recording", preview_url: null };
    log(`Would POST /v1/voices/add with name "${name.trim()}", ${files.length} file${files.length === 1 ? "" : "s"}${denoise ? ", remove_background_noise on" : ""}. The recording isn't stored.`);
    if (outcome === "success") {
      addVoice(v, true);
      setVoice(c.id, p.id, v);
      toast.success(`Voice cloned and selected for ${p.name}`);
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
              setVoice(c.id, p.id, LIBRARY_MATCH);
              log(`Would add library voice ${LIBRARY_MATCH.voice_id} to the account and link it.`);
              toast.success(`${LIBRARY_MATCH.name} selected for ${p.name}`);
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

      <div className="space-y-2 rounded-md border border-dashed px-3 py-2.5 text-sm">
        <p className="font-medium">Prototype only</p>
        <DemoChoice
          label="Outcome"
          value={outcome}
          onChange={(v) => setOutcome(v as Outcome)}
          options={[
            ["success", "Success"],
            ["requires_verification", "Needs verification"],
            ["library_voice_match", "Matches a library voice"],
          ]}
        />
        <DemoChoice
          label="Account"
          value={account}
          onChange={(v) => setAccount(v as AccountDemo)}
          options={[
            ["normal", "As seeded"],
            ["full", "Slots full"],
            ["no_clone", "Plan can't clone"],
          ]}
        />
      </div>
    </div>
  );
}

function DemoChoice({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={`Prototype: ${label}`}>
      <span className="w-20 text-muted-foreground">{label}</span>
      {options.map(([k, l]) => (
        <button
          key={k}
          type="button"
          aria-pressed={value === k}
          onClick={() => onChange(k)}
          className={cn("rounded-md border px-2 py-0.5 outline-none focus-visible:ring-2 focus-visible:ring-ring", value === k ? "bg-accent font-medium text-accent-foreground" : "text-muted-foreground hover:text-foreground")}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

// ---- Pronunciation ----

function HearIt({ c, p, tried, onTry }: { c: Client; p: Person; tried?: boolean; onTry?: () => void }) {
  const { voices, log } = useStore();
  const v = voices.find((x) => x.voice_id === p.voiceId);
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={() => {
        speak(introLine(p, c), { gender: v?.labels.gender });
        log(`Would generate a short clip of "${introLine(p, c)}" in ${v ? `"${v.name}"` : "a default voice"}, using the sounds-like spelling. Uses a few ElevenLabs credits.`);
        onTry?.();
      }}
    >
      <Play aria-hidden /> {tried ? "Try again" : "Hear it"}
    </Button>
  );
}

function PronunciationEditor({ c, p, onChange }: { c: Client; p: Person; onChange: (patch: Partial<Person>) => void }) {
  const [tried, setTried] = useState(false);
  const [open, setOpen] = useState(!!p.ipa);
  return (
    <div className="space-y-3">
      <div className="grid max-w-md gap-1.5">
        <Label htmlFor={`sl-${p.id}`}>Sounds like</Label>
        <div className="flex gap-2">
          <Input id={`sl-${p.id}`} className="h-9" value={p.soundsLike} placeholder="Dayl WIT-ay-ker" onChange={(e) => onChange({ soundsLike: e.target.value })} />
          <HearIt c={c} p={p} tried={tried} onTry={() => setTried(true)} />
        </div>
        <Hint>Spell it the way it sounds. Capitals mark the stressed part.</Hint>
        <Hint>Each try uses a few ElevenLabs credits.</Hint>
      </div>
      <Collapsible open={open} onOpenChange={setOpen}>
        <CollapsibleTrigger className="group inline-flex items-center gap-1 rounded text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
          <ChevronRight className="h-4 w-4 transition-transform group-data-[state=open]:rotate-90" aria-hidden />
          Still says it wrong?
        </CollapsibleTrigger>
        <CollapsibleContent className="mt-3 grid max-w-md gap-1.5">
          <Label htmlFor={`ipa-${p.id}`}>
            Phonetic spelling (IPA) <span className="font-normal text-muted-foreground">optional</span>
          </Label>
          <Input id={`ipa-${p.id}`} className="h-9" value={p.ipa} placeholder="/deɪl ˈwɪteɪkər/" onChange={(e) => onChange({ ipa: e.target.value })} />
          <Hint>
            The exact sounds, written in the phonetic alphabet dictionaries use. For example <span className="text-foreground">/deɪl ˈwɪteɪkər/</span>.
          </Hint>
          <Hint>Used by ElevenLabs v4 voices.</Hint>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}
