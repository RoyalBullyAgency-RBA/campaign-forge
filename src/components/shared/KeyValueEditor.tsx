import { useState, KeyboardEvent } from "react";
import { X, Plus } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

interface KeyValueEditorProps {
  value: Record<string, string>;
  onChange: (data: Record<string, string>) => void;
  keyPlaceholder?: string;
  valuePlaceholder?: string;
}

export function KeyValueEditor({
  value,
  onChange,
  keyPlaceholder = "Key",
  valuePlaceholder = "Value",
}: KeyValueEditorProps) {
  const [newKey, setNewKey] = useState("");
  const [newValue, setNewValue] = useState("");

  const entries = Object.entries(value);

  const addEntry = () => {
    const k = newKey.trim();
    const v = newValue.trim();
    if (k && v) {
      onChange({ ...value, [k]: v });
      setNewKey("");
      setNewValue("");
    }
  };

  const removeEntry = (key: string) => {
    const next = { ...value };
    delete next[key];
    onChange(next);
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      addEntry();
    }
  };

  return (
    <div className="space-y-2">
      {entries.map(([k, v]) => (
        <div key={k} className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2">
          <span className="text-xs font-medium text-primary min-w-0 shrink-0">{k}</span>
          <span className="text-xs text-muted-foreground mx-1">→</span>
          <span className="text-xs text-foreground flex-1 truncate">{v}</span>
          <button type="button" onClick={() => { removeEntry(k); }} className="text-muted-foreground hover:text-destructive">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <div className="flex-1 min-w-0">
          <Input
            value={newKey}
            onChange={(e) => { setNewKey(e.target.value); }}
            onKeyDown={handleKeyDown}
            placeholder={keyPlaceholder}
            className="bg-card border-border text-sm h-8 w-full"
          />
        </div>
        <div className="flex-1 min-w-0">
          <Input
            value={newValue}
            onChange={(e) => { setNewValue(e.target.value); }}
            onKeyDown={handleKeyDown}
            placeholder={valuePlaceholder}
            className="bg-card border-border text-sm h-8 w-full"
          />
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={addEntry} className="h-8 px-2">
          <Plus className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
