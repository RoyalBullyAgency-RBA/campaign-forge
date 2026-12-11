// PROTOTYPE, throwaway. A strip along the bottom: who you're viewing as, what the real app would have done, and Reset.
// It takes its own 3rem of the screen (pages pad their bottom past it), so it never sits on top of a Save button.
import { useState } from "react";
import { FlaskConical, RotateCcw, ScrollText, Shuffle, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useStore, type ViewAs } from "./store";
import { setLive, useLive } from "./live";
import { Switch } from "@/components/ui/switch";
import { TAKE_CASES, setScenario, useScenario } from "./scenario";

const VIEWS: ViewAs[] = ["Owner", "Admin", "Member", "Not staff"];

export function PrototypeBar() {
  const { viewAs, setViewAs, reset, logLines: log } = useStore();
  const [open, setOpen] = useState(false);
  const live = useLive();
  const [cases, setCases] = useState(false);
  const sc = useScenario();
  const { members, clients, voices, setVoice } = useStore();
  // The client on screen, from the address, and the first of its people with a voice: the one whose voice "changes".
  const here = clients.find((c) => c.id === /\/clients\/([^/]+)/.exec(window.location.pathname)?.[1]);
  const speaker = here?.people.find((p) => p.voiceId);
  const other = voices.find((v) => v.voice_id !== speaker?.voiceId);
  const mate = members.find((m) => !m.you)?.name.split(" ")[0] ?? "A teammate";
  const armed = (sc.take !== "works" ? 1 : 0) + (sc.teammateFirst ? 1 : 0);
  const pick = (on: boolean) => cn("rounded px-2 py-1 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring", on ? "bg-accent font-medium text-accent-foreground" : "text-muted-foreground hover:text-foreground");

  return (
    <>
      {open && (
        <div className="fixed bottom-14 right-4 z-40 w-[min(40rem,calc(100vw-2rem))] rounded-lg border bg-popover text-popover-foreground shadow-md">
          <div className="flex items-center justify-between border-b px-4 py-2.5">
            <p className="text-sm font-semibold">What the real app would have done</p>
            <button onClick={() => setOpen(false)} aria-label="Close log" className="rounded p-1 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="max-h-72 overflow-y-auto p-2 text-sm">
            {log.length === 0 ? (
              <p className="px-2 py-3 text-muted-foreground">Nothing yet. Create, edit or delete something and it shows up here.</p>
            ) : (
              log.map((l) => (
                <p key={l.id} className="flex gap-3 rounded px-2 py-1.5 hover:bg-muted">
                  <span className="w-24 shrink-0 tabular-nums text-muted-foreground">{l.at}</span>
                  <span>{l.text}</span>
                </p>
              ))
            )}
          </div>
        </div>
      )}
      {cases && (
        <div className="fixed bottom-14 right-4 z-40 w-[min(34rem,calc(100vw-2rem))] rounded-lg border bg-popover text-popover-foreground shadow-md">
          <div className="flex items-center justify-between border-b px-4 py-2.5">
            <p className="text-sm font-semibold">Try a case the made-up data doesn't run into</p>
            <button onClick={() => setCases(false)} aria-label="Close cases" className="rounded p-1 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="space-y-3 p-4 text-sm">
            <div className="space-y-1.5">
              <p className="font-medium">The next clip you generate</p>
              <div className="flex flex-wrap rounded-md border bg-background p-0.5" role="group" aria-label="The next clip you generate">
                {TAKE_CASES.map((t) => (
                  <button key={t.id} onClick={() => setScenario({ take: t.id })} aria-pressed={sc.take === t.id} className={pick(sc.take === t.id)}>
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <p className="font-medium">The next save or “Looks good”</p>
              <div className="flex flex-wrap rounded-md border bg-background p-0.5" role="group" aria-label="The next save">
                <button onClick={() => setScenario({ teammateFirst: false })} aria-pressed={!sc.teammateFirst} className={pick(!sc.teammateFirst)}>
                  Goes through
                </button>
                <button onClick={() => setScenario({ teammateFirst: true })} aria-pressed={sc.teammateFirst} className={pick(sc.teammateFirst)}>
                  {mate} saved first
                </button>
              </div>
            </div>
            <div className="space-y-1.5">
              <p className="font-medium">A voice changed in the Profile</p>
              <button
                disabled={!here || !speaker || !other}
                onClick={() => here && speaker && other && setVoice(here.id, speaker.id, other)}
                className="rounded-md border bg-background px-2 py-1 text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              >
                {speaker && other ? `Give ${speaker.name.split(" ")[0]} the voice “${other.name}”` : "Open a client's reel first"}
              </button>
            </div>
            <p className="text-[0.8125rem] text-muted-foreground">The first two are used once, then go back to the plain case.</p>
          </div>
        </div>
      )}
      <div
        role="region"
        aria-label="Prototype controls"
        className="fixed inset-x-0 bottom-0 z-40 flex h-12 items-center gap-3 overflow-x-auto border-t bg-sidebar px-4 text-sm"
      >
        <span className="flex shrink-0 items-center gap-1.5 font-medium">
          <FlaskConical className="h-4 w-4" aria-hidden /> Prototype with made-up data. Nothing is saved.
        </span>
        <label className={cn("ml-auto flex shrink-0 items-center gap-2 rounded-md border px-2 py-1", live.on && live.ready ? "border-warning/60 text-warning" : "text-muted-foreground")} title={live.ready ? "Generate calls Leonardo and ElevenLabs for real." : "No keys in .env.local, so everything stays mocked."}>
          <Switch checked={live.on && live.ready} disabled={!live.ready} onCheckedChange={setLive} aria-label="Real calls" />
          <span className="font-medium">Real calls</span>
          {live.ready && <span className="tabular-nums">${live.spent.toFixed(2)} spent</span>}
          {live.step && <span className="max-w-[18rem] truncate text-xs">· {live.step}</span>}
        </label>
        <span className="shrink-0 text-muted-foreground">View as</span>
        <div className="flex shrink-0 rounded-md border bg-background p-0.5" role="group" aria-label="View as">
          {VIEWS.map((v) => (
            <button
              key={v}
              onClick={() => setViewAs(v)}
              aria-pressed={viewAs === v}
              className={cn(
                "rounded px-2 py-0.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring",
                viewAs === v ? "bg-accent font-medium text-accent-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {v}
            </button>
          ))}
        </div>
        <button
          onClick={() => (setCases((o) => !o), setOpen(false))}
          aria-expanded={cases}
          className={cn("flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring", armed > 0 && "text-warning")}
        >
          <Shuffle className="h-4 w-4" aria-hidden /> Cases{armed ? ` (${armed})` : ""}
        </button>
        <button
          onClick={() => (setOpen((o) => !o), setCases(false))}
          aria-expanded={open}
          className="flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ScrollText className="h-4 w-4" aria-hidden /> Log{log.length ? ` (${log.length})` : ""}
        </button>
        <button onClick={reset} className="flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring">
          <RotateCcw className="h-4 w-4" aria-hidden /> Reset
        </button>
      </div>
    </>
  );
}
