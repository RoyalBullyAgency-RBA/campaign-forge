// People on a client: photos, a voice from the ElevenLabs account, and how to say their name.
// In real content a person is used only when someone attaches them to an asset and mentions them.
import { AudioLines, ChevronRight, Loader2, Play, Plus, Search, Trash2, X } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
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
import { ActionButton } from "@/components/ui/action";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { clients, keys, useVoices, voices as voiceApi } from "@/data/queries";
import { introLine, type Person } from "@/domain/clients";
import {
  KIND_LABEL,
  cloneBlocked,
  type CloneResult,
  type Voice,
  type VoiceKind,
} from "@/domain/voices";
import { cn } from "@/lib/utils";

import { EditButton } from "./ClientPages";
import { storedPhotos, useClientWrite, useEditLock, useLoaded } from "./client-context";
import { showError } from "@/lib/show-error";
import { Loading, QueryError } from "./status";
import { Badge, Card, Hint, PhotoEditor, PhotoTile, Section, SettingRow, ValueBox } from "./ui";
import { useQueryClient } from "@tanstack/react-query";

export function PeopleSection() {
  const { client: c } = useLoaded();
  const { editing, start } = useEditLock();
  const [adding, setAdding] = useState(false);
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
            setAdding(true);
            start("new-person");
          }}
        >
          <Plus aria-hidden /> Add person
        </Button>
      }
    >
      <div className="space-y-4">
        {c.people.length === 0 && !adding && (
          <Card padded className="text-center">
            <div className="py-4">
              <p className="text-sm font-medium">
                Add the people who appear or speak in this client's content.
              </p>
              <Hint className="mt-1">An owner, a crew lead, or a narrator who's only a voice.</Hint>
            </div>
          </Card>
        )}
        {c.people.map((p) => (
          <PersonCard key={p.id} p={p} />
        ))}
        {adding && editing === "new-person" && (
          <PersonEditor p={null} onDone={() => setAdding(false)} />
        )}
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

function PersonCard({ p }: { p: Person }) {
  const { editing } = useEditLock();
  const { urls } = useLoaded();
  if (editing === p.id) return <PersonEditor p={p} onDone={() => undefined} />;
  return (
    <Card
      header={
        <>
          <CardTitle title={p.name} sub={p.title ?? undefined} />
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
              <PhotoTile key={ph.id} name={ph.fileName} url={urls[ph.storagePath]} size="sm" />
            ))}
          </div>
        )}
      </SettingRow>
      <SettingRow label="Voice">
        <VoiceRow p={p} />
      </SettingRow>
      <SettingRow label="Pronunciation">
        {p.soundsLike ? (
          <div className="flex flex-wrap items-center gap-2">
            <ValueBox className="w-auto min-w-0 flex-1">
              <span className="text-muted-foreground">Sounds like</span>
              <span className="font-medium">{p.soundsLike}</span>
            </ValueBox>
            <HearIt p={p} />
          </div>
        ) : (
          <ValueBox empty>
            Not set. Add a sounds-like spelling if the name is easy to say wrong.
          </ValueBox>
        )}
      </SettingRow>
    </Card>
  );
}

function PersonEditor({ p, onDone }: { p: Person | null; onDone: () => void }) {
  const { stop } = useEditLock();
  const { client: c, urls } = useLoaded();
  const [opened] = useState(p && { id: p.id, version: p.version });
  const [name, setName] = useState(p?.name ?? "");
  const [title, setTitle] = useState(p?.title ?? "");
  const [soundsLike, setSoundsLike] = useState(p?.soundsLike ?? "");
  const [ipa, setIpa] = useState(p?.ipa ?? "");
  const [photos, setPhotos] = useState(() => storedPhotos(p?.photos ?? [], urls));
  const [confirm, setConfirm] = useState(false);
  const save = useClientWrite(clients.savePerson);
  const remove = useClientWrite(clients.removePerson);
  const finish = () => {
    stop();
    onDone();
  };
  // The voice is chosen in its own dialog and saved right away, so the draft shows the saved one.
  const live = c.people.find((x) => x.id === p?.id);
  const draft: Person = {
    id: p?.id ?? "new",
    version: p?.version ?? 0,
    name: name || "this person",
    title: title || null,
    voiceId: live?.voiceId ?? null,
    soundsLike: soundsLike || null,
    ipa: ipa || null,
    photos: [],
  };

  return (
    <Card
      header={
        <>
          <CardTitle title={p ? `Editing ${p.name}` : "New person"} />
          <div className="flex shrink-0 items-center gap-2">
            <Button variant="ghost" size="sm" onClick={finish} disabled={save.isPending}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={!name.trim() || save.isPending}
              onClick={() =>
                save.mutate(
                  [
                    c,
                    {
                      opened,
                      name,
                      title,
                      soundsLike,
                      ipa,
                      photos: photos.map((ph) => ph.input),
                    },
                  ],
                  {
                    onSuccess: () => {
                      finish();
                      toast.success(p ? "Person saved" : "Person added");
                    },
                  },
                )
              }
            >
              {p ? "Save person" : "Add person"}
            </Button>
          </div>
        </>
      }
      editing
      footer={
        p && (
          <Button
            variant="ghost"
            size="sm"
            className="-ml-2 mr-auto text-destructive-text hover:text-destructive-text"
            onClick={() => setConfirm(true)}
          >
            <Trash2 aria-hidden /> Remove person
          </Button>
        )
      }
    >
      <SettingRow label="Name" htmlFor={`pn-${draft.id}`}>
        <Input
          id={`pn-${draft.id}`}
          className="h-9 max-w-sm"
          autoFocus
          value={name}
          placeholder="Dale Whitaker"
          onChange={(e) => setName(e.target.value)}
        />
      </SettingRow>
      <SettingRow
        label="Title"
        badge="optional"
        htmlFor={`pt-${draft.id}`}
        description="Only for how to introduce them."
      >
        <Input
          id={`pt-${draft.id}`}
          className="h-9 max-w-sm"
          value={title}
          placeholder="Owner"
          onChange={(e) => setTitle(e.target.value)}
        />
      </SettingRow>
      <SettingRow label="Photos">
        <PhotoEditor
          photos={photos}
          onChange={setPhotos}
          label={`Add photos of ${name || "this person"}`}
        />
      </SettingRow>
      <SettingRow label="Voice">
        {p ? (
          <VoiceRow p={{ ...p, voiceId: draft.voiceId }} />
        ) : (
          <Hint>
            {name.trim() ? "Add the person first, then choose a voice." : "Add a name first."}
          </Hint>
        )}
      </SettingRow>
      <SettingRow label="Pronunciation">
        <PronunciationEditor
          p={draft}
          soundsLike={soundsLike}
          ipa={ipa}
          onSoundsLike={setSoundsLike}
          onIpa={setIpa}
        />
      </SettingRow>
      {p && (
        <AlertDialog open={confirm} onOpenChange={setConfirm}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Remove {p.name}?</AlertDialogTitle>
              <AlertDialogDescription>
                This removes them and their photos from {c.name}. Their voice stays in the
                ElevenLabs account.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep {p.name.split(" ")[0]}</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={() => void remove.mutate([p], { onSuccess: finish })}
              >
                Remove person
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </Card>
  );
}

// ---- Voice ----

function KindBadge({ kind }: { kind: VoiceKind }) {
  return <Badge>{KIND_LABEL[kind]}</Badge>;
}

function PlayPreview({ v, compact }: { v: Voice; compact?: boolean }) {
  const url = v.previewUrl;
  if (!url) return null;
  return (
    <Button
      type="button"
      variant="outline"
      className="shrink-0"
      size="sm"
      onClick={() => void voiceApi.play(url).catch(showError)}
      aria-label={`Play preview of ${v.name}`}
    >
      <Play aria-hidden /> {compact ? "Preview" : "Play preview"}
    </Button>
  );
}

function VoiceRow({ p }: { p: Person }) {
  const query = useVoices();
  const [open, setOpen] = useState(false);
  const v = query.data?.voices.find((x) => x.id === p.voiceId);
  return (
    <div className="flex items-center gap-2">
      {v ? (
        <>
          <ValueBox className="w-auto min-w-0 flex-1" title={v.name}>
            <AudioLines className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className="min-w-0 truncate font-medium">{v.name}</span>
            <span className="ml-auto">
              <KindBadge kind={v.kind} />
            </span>
          </ValueBox>
          <PlayPreview v={v} compact />
        </>
      ) : (
        <ValueBox empty className="w-auto min-w-0 flex-1">
          {p.voiceId
            ? query.isPending
              ? "Loading the voice…"
              : "This voice is no longer in the ElevenLabs account"
            : "No voice chosen"}
        </ValueBox>
      )}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="shrink-0"
        onClick={() => setOpen(true)}
      >
        {v ? "Change" : "Choose voice"}
      </Button>
      <VoiceDialog p={p} open={open} onOpenChange={setOpen} />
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

function VoiceDialog({
  p,
  open,
  onOpenChange,
}: {
  p: Person;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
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
            <PickVoice p={p} onPicked={() => onOpenChange(false)} />
          </TabsContent>
          <TabsContent value="clone" className="mt-0 min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-4">
            <CloneVoice p={p} onDone={() => onOpenChange(false)} />
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}

function PickVoice({ p, onPicked }: { p: Person; onPicked: () => void }) {
  const query = useVoices();
  const setVoice = useClientWrite(clients.setVoice);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  if (query.isPending) return <Loading label="Loading voices" />;
  if (query.isError) return <QueryError error={query.error} />;
  const shown = query.data.voices.filter(
    (v) =>
      (filter === "all" || v.kind === filter) &&
      `${v.name} ${v.description ?? ""} ${v.traits}`.toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <div>
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search voices"
          aria-label="Search voices"
          className="h-9 pl-9"
        />
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Filter by kind">
        {FILTERS.map((f) => (
          <ActionButton
            key={f.key}
            type="button"
            aria-pressed={filter === f.key}
            onClick={() => setFilter(f.key)}
            className={cn(
              "h-7 rounded-md border px-2.5 text-[0.8125rem] outline-none focus-visible:ring-2 focus-visible:ring-ring",
              filter === f.key
                ? "bg-accent font-medium text-accent-foreground"
                : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
            )}
          >
            {f.label}
          </ActionButton>
        ))}
      </div>
      <ul className="mt-4 divide-y rounded-md border">
        {shown.length === 0 && (
          <li className="px-4 py-6 text-center text-muted-foreground">No voices match.</li>
        )}
        {shown.map((v) => {
          const current = v.id === p.voiceId;
          return (
            <li
              key={v.id}
              className={cn(
                "flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5",
                current && "bg-muted/50",
              )}
            >
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{v.name}</span>
                  <KindBadge kind={v.kind} />
                  {v.needsVerification && <Badge tone="warning">Needs verification</Badge>}
                </p>
                <p className="text-[0.8125rem] leading-5 text-muted-foreground">
                  {v.traits}
                  {v.traits && v.description ? ". " : ""}
                  {v.description}
                </p>
              </div>
              <PlayPreview v={v} compact />
              {current ? (
                <span className="w-[4.5rem] text-center text-sm font-medium text-muted-foreground">
                  Current
                </span>
              ) : (
                <Button
                  size="sm"
                  className="w-[4.5rem]"
                  disabled={v.needsVerification || setVoice.isPending}
                  title={v.needsVerification ? "Verify it in ElevenLabs first" : undefined}
                  aria-label={`Select ${v.name}`}
                  onClick={() =>
                    setVoice.mutate([p.id, v.id], {
                      onSuccess: () => {
                        toast.success(`${v.name} selected for ${p.name}`);
                        onPicked();
                      },
                    })
                  }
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

type CloneState =
  | { step: "form" }
  | { step: "cloning" }
  | { step: "verify"; voiceName: string }
  | { step: "refused"; reason: string };

function CloneVoice({ p, onDone }: { p: Person; onDone: () => void }) {
  const { client: c } = useLoaded();
  const query = useVoices();
  const qc = useQueryClient();
  const setVoice = useClientWrite(clients.setVoice);
  const [consent, setConsent] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [denoise, setDenoise] = useState(false);
  const [name, setName] = useState(`${p.name} (${c.name})`);
  const [state, setState] = useState<CloneState>({ step: "form" });
  const input = useRef<HTMLInputElement>(null);

  if (query.isPending) return <Loading label="Loading the ElevenLabs plan" />;
  if (query.isError) return <QueryError error={query.error} />;
  const plan = query.data.plan;
  const blocked = cloneBlocked(plan);
  const ready = !blocked && consent && files.length > 0 && name.trim();

  const finish = (result: CloneResult) => {
    void qc.invalidateQueries({ queryKey: keys.voices });
    switch (result.kind) {
      case "cloned":
        void setVoice.mutate([p.id, result.voiceId], {
          onSuccess: () => {
            toast.success(`Voice cloned and selected for ${p.name}`);
            onDone();
          },
        });
        return;
      case "needs_verification":
        setState({ step: "verify", voiceName: name.trim() });
        return;
      case "refused":
        setState({ step: "refused", reason: result.reason });
        return;
    }
  };

  const start = () => {
    setState({ step: "cloning" });
    voiceApi.clone(name.trim(), files, denoise).then(finish, (error: unknown) => {
      setState({ step: "form" });
      showError(error);
    });
  };

  if (state.step === "cloning")
    return (
      <div className="py-10 text-center">
        <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" aria-hidden />
        <p className="mt-3 font-medium">Cloning {p.name}'s voice</p>
        <Hint className="mt-1">
          Sending {files.length} recording{files.length === 1 ? "" : "s"} to ElevenLabs.
        </Hint>
      </div>
    );

  if (state.step === "verify")
    return (
      <div className="space-y-4 py-4">
        <p className="text-base font-semibold">Saved, but not usable yet</p>
        <p className="max-w-[60ch]">
          ElevenLabs wants to verify "{state.voiceName}" before it can be used. It's in the account
          now. Once it's verified in ElevenLabs, you can select it here.
        </p>
        <div className="flex gap-2">
          <Button variant="outline" asChild>
            <a href="https://elevenlabs.io/app/voice-lab" target="_blank" rel="noreferrer">
              Open ElevenLabs
            </a>
          </Button>
          <Button variant="ghost" onClick={onDone}>
            Close
          </Button>
        </div>
      </div>
    );

  if (state.step === "refused")
    return (
      <div className="space-y-4 py-4">
        <p className="text-base font-semibold">ElevenLabs didn't clone this recording</p>
        <p className="max-w-[60ch]">{state.reason}</p>
        <Button variant="ghost" onClick={() => setState({ step: "form" })}>
          Back
        </Button>
      </div>
    );

  return (
    <div className="space-y-5">
      <p
        className={cn("text-sm", blocked ? "font-medium text-foreground" : "text-muted-foreground")}
      >
        {plan.slotsUsed} of {plan.slotLimit} voice slots used on the {plan.tier} plan.
        {blocked && <span className="block font-normal text-muted-foreground">{blocked}</span>}
      </p>

      <fieldset disabled={!!blocked} className="space-y-5 disabled:opacity-60">
        <label className="flex items-start gap-3 rounded-md border px-4 py-3">
          <Checkbox
            checked={consent}
            onCheckedChange={(v) => setConsent(v === true)}
            className="mt-0.5"
            disabled={!!blocked}
          />
          <span>
            <span className="font-medium">{p.name} agreed to have their voice cloned</span>
            <span className="block text-[0.8125rem] leading-5 text-muted-foreground">
              Required. Keep their written or recorded consent on file.
            </span>
          </span>
        </label>

        <div>
          <p className="text-sm font-medium">Recording</p>
          <Hint className="mt-0.5">
            1–2 minutes of one person talking. No music or background noise.
          </Hint>
          {files.length > 0 && (
            <ul className="mt-2 divide-y rounded-md border">
              {files.map((f, i) => (
                <li key={`${f.name}-${i}`} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <AudioLines className="h-4 w-4 text-muted-foreground" aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{f.name}</span>
                  <span className="tabular-nums text-muted-foreground">
                    {(f.size / 1_048_576).toFixed(1)} MB
                  </span>
                  <ActionButton
                    type="button"
                    onClick={() => setFiles(files.filter((_, j) => j !== i))}
                    aria-label={`Remove ${f.name}`}
                    className="rounded p-1 text-muted-foreground outline-none hover:text-destructive-text focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <X className="h-4 w-4" />
                  </ActionButton>
                </li>
              ))}
            </ul>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-2"
            onClick={() => input.current?.click()}
          >
            <Plus aria-hidden /> {files.length ? "Add more files" : "Choose audio files"}
          </Button>
          <input
            ref={input}
            type="file"
            accept="audio/*"
            multiple
            className="sr-only"
            aria-label="Audio files"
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
            <Hint className="mt-0.5">
              Only if the recording is noisy. It can make clean recordings worse.
            </Hint>
          </div>
          <Switch id="denoise" checked={denoise} onCheckedChange={setDenoise} />
        </div>

        <div className="grid max-w-md gap-1.5">
          <Label htmlFor="voice-name">Voice name in ElevenLabs</Label>
          <Input
            id="voice-name"
            className="h-9"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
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

function HearIt({ p, tried, onTry }: { p: Person; tried?: boolean; onTry?: () => void }) {
  const { client: c } = useLoaded();
  const [busy, setBusy] = useState(false);
  const business = c.business.name_in_content[0]?.value ?? c.name;
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        onTry?.();
        voiceApi
          .hear({
            voiceId: p.voiceId,
            text: introLine(p, business),
            name: p.soundsLike ?? p.name,
            ipa: p.ipa,
          })
          .catch(showError)
          .finally(() => setBusy(false));
      }}
    >
      {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Play aria-hidden />}{" "}
      {tried ? "Try again" : "Hear it"}
    </Button>
  );
}

function PronunciationEditor({
  p,
  soundsLike,
  ipa,
  onSoundsLike,
  onIpa,
}: {
  p: Person;
  soundsLike: string;
  ipa: string;
  onSoundsLike: (v: string) => void;
  onIpa: (v: string) => void;
}) {
  const [tried, setTried] = useState(false);
  const [open, setOpen] = useState(!!ipa);
  return (
    <div className="space-y-3">
      <div className="grid max-w-md gap-1.5">
        <Label htmlFor={`sl-${p.id}`}>Sounds like</Label>
        <div className="flex gap-2">
          <Input
            id={`sl-${p.id}`}
            className="h-9"
            value={soundsLike}
            placeholder="Dayl WIT-ay-ker"
            onChange={(e) => onSoundsLike(e.target.value)}
          />
          <HearIt p={p} tried={tried} onTry={() => setTried(true)} />
        </div>
        <Hint>Spell it the way it sounds. Capitals mark the stressed part.</Hint>
        <Hint>Each try uses a few ElevenLabs credits.</Hint>
      </div>
      <Collapsible open={open} onOpenChange={setOpen}>
        <CollapsibleTrigger className="group inline-flex items-center gap-1 rounded text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
          <ChevronRight
            className="h-4 w-4 transition-transform group-data-[state=open]:rotate-90"
            aria-hidden
          />
          Still says it wrong?
        </CollapsibleTrigger>
        <CollapsibleContent className="mt-3 grid max-w-md gap-1.5">
          <Label htmlFor={`ipa-${p.id}`}>
            Phonetic spelling (IPA){" "}
            <span className="font-normal text-muted-foreground">optional</span>
          </Label>
          <Input
            id={`ipa-${p.id}`}
            className="h-9"
            value={ipa}
            placeholder="/deɪl ˈwɪteɪkər/"
            onChange={(e) => onIpa(e.target.value)}
          />
          <Hint>
            The exact sounds, written in the phonetic alphabet dictionaries use. For example{" "}
            <span className="text-foreground">/deɪl ˈwɪteɪkər/</span>.
          </Hint>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}
