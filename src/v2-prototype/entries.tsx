// PROTOTYPE, throwaway. Showing and editing a field's entries: value, optional label, optional "not sure".
import { useRef } from "react";
import { AlertTriangle, FileAudio, ImageIcon, Lock, Paperclip, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { newId, type Entry, type FieldDef, type FieldKind } from "./data";

export function UnsureNote({ entry }: { entry: { unsure?: Entry["unsure"] } }) {
  if (!entry.unsure) return null;
  return (
    <p className="mt-0.5 flex items-start gap-1 text-xs text-warning">
      <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
      <span>
        Not sure: {entry.unsure.note || "no note"}
        {entry.unsure.source && <span className="text-muted-foreground"> · source: {entry.unsure.source}</span>}
      </span>
    </p>
  );
}

function FileTile({ entry, kind }: { entry: Entry; kind: FieldKind }) {
  const isAudio = kind === "audio" || /\.(mp3|wav|m4a|ogg)$/i.test(entry.value);
  return (
    <div className={cn("w-36 overflow-hidden rounded-lg border bg-background", entry.unsure ? "border-warning/60" : "border-border")}>
      {isAudio ? (
        entry.previewUrl ? (
          <audio controls src={entry.previewUrl} className="h-10 w-full" />
        ) : (
          <div className="flex h-20 items-center justify-center bg-secondary/60">
            <FileAudio className="h-6 w-6 text-muted-foreground" />
          </div>
        )
      ) : entry.previewUrl ? (
        <img src={entry.previewUrl} alt={entry.value} className="h-24 w-full object-cover" />
      ) : (
        <div className="flex h-24 items-center justify-center bg-secondary/60">
          <ImageIcon className="h-6 w-6 text-muted-foreground" />
        </div>
      )}
      <div className="px-2 py-1.5">
        <p className="truncate text-xs">{entry.value}</p>
        {entry.label && <p className="truncate text-[10px] text-muted-foreground">{entry.label}</p>}
        {entry.unsure && <p className="text-[10px] text-warning">Not sure</p>}
      </div>
    </div>
  );
}

export function EntriesView({ field, entries, private: priv }: { field: FieldDef; entries: Entry[]; private?: boolean }) {
  const kind = field.kind ?? "text";
  if (entries.length === 0) return <p className="text-sm italic text-muted-foreground/70">Missing</p>;
  if (kind === "file" || kind === "audio")
    return (
      <div className="flex flex-wrap gap-2">
        {entries.map((en) => (
          <FileTile key={en.id} entry={en} kind={kind} />
        ))}
      </div>
    );
  return (
    <ul className="space-y-1.5">
      {entries.map((en) => (
        <li key={en.id}>
          <div className="flex flex-wrap items-center gap-2">
            {kind === "color" && <span className="h-4 w-4 rounded border border-border" style={{ background: en.value }} />}
            <span className="text-sm">{en.value}</span>
            {en.label && <span className="rounded bg-secondary px-1.5 py-0.5 text-[11px] text-muted-foreground">{en.label}</span>}
            {priv && <Lock className="h-3 w-3 text-muted-foreground" aria-label="Never shown in content" />}
          </div>
          <UnsureNote entry={en} />
        </li>
      ))}
    </ul>
  );
}

export function EntriesEditor({ field, entries, onChange }: { field: FieldDef; entries: Entry[]; onChange: (next: Entry[]) => void }) {
  const kind = field.kind ?? "text";
  const fileRef = useRef<HTMLInputElement>(null);
  const isFile = kind === "file" || kind === "audio";
  const set = (id: string, patch: Partial<Entry>) => onChange(entries.map((en) => (en.id === id ? { ...en, ...patch } : en)));
  const canAdd = !field.single || entries.length === 0;

  return (
    <div className="space-y-2">
      {entries.map((en) => (
        <div key={en.id} className={cn("rounded-lg border bg-background p-2", en.unsure ? "border-warning/50" : "border-border")}>
          <div className="flex flex-wrap items-center gap-2">
            {kind === "color" && (
              <input type="color" value={/^#[0-9a-f]{6}$/i.test(en.value) ? en.value : "#000000"} onChange={(e) => set(en.id, { value: e.target.value })} className="h-9 w-9 shrink-0 cursor-pointer rounded border border-border bg-transparent" />
            )}
            {isFile && <Paperclip className="h-4 w-4 shrink-0 text-muted-foreground" />}
            <Input value={en.value} onChange={(e) => set(en.id, { value: e.target.value })} placeholder={field.placeholder} className="h-9 min-w-[10rem] flex-[2]" />
            {!field.single && (
              <Input value={en.label ?? ""} onChange={(e) => set(en.id, { label: e.target.value || undefined })} placeholder={field.labelHint ?? "Label (optional)"} className="h-9 min-w-[8rem] flex-1" />
            )}
            <Button
              type="button"
              size="sm"
              variant={en.unsure ? "secondary" : "ghost"}
              className={cn("h-9", en.unsure && "text-warning")}
              onClick={() => set(en.id, { unsure: en.unsure ? undefined : { note: "", source: "" } })}
            >
              <AlertTriangle className="mr-1 h-3.5 w-3.5" /> Not sure
            </Button>
            <Button type="button" size="sm" variant="ghost" className="h-9 px-2" onClick={() => onChange(entries.filter((x) => x.id !== en.id))} aria-label="Remove">
              <X className="h-4 w-4" />
            </Button>
          </div>
          {en.unsure && (
            <div className="mt-2 flex flex-wrap gap-2">
              <Input value={en.unsure.note} onChange={(e) => set(en.id, { unsure: { ...en.unsure!, note: e.target.value } })} placeholder="Why not sure?" className="h-8 flex-[2] text-xs" />
              <Input value={en.unsure.source} onChange={(e) => set(en.id, { unsure: { ...en.unsure!, source: e.target.value } })} placeholder="Source" className="h-8 flex-1 text-xs" />
            </div>
          )}
        </div>
      ))}
      {canAdd && (
        <div className="flex gap-2">
          {isFile ? (
            <>
              <input
                ref={fileRef}
                type="file"
                accept={kind === "audio" ? "audio/*" : "image/*"}
                multiple={!field.single}
                className="hidden"
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  onChange([...entries, ...files.map((f) => ({ id: newId("e"), value: f.name, previewUrl: URL.createObjectURL(f) }))]);
                  e.target.value = "";
                }}
              />
              <Button type="button" size="sm" variant="outline" className="h-8" onClick={() => fileRef.current?.click()}>
                <Plus className="mr-1 h-3.5 w-3.5" /> Pick {kind === "audio" ? "recording" : "file"}
              </Button>
            </>
          ) : (
            <Button type="button" size="sm" variant="outline" className="h-8" onClick={() => onChange([...entries, { id: newId("e"), value: "" }])}>
              <Plus className="mr-1 h-3.5 w-3.5" /> Add {field.single ? field.label.toLowerCase() : "another"}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
