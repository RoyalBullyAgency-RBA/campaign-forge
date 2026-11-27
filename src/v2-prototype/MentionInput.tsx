// PROTOTYPE, throwaway. A prompt box with mentions as solid chips, like slash-command chips in a chat app.
// Typing "@" opens a list of the client's people and reference objects; Enter, Tab or a click puts in a chip.
// A chip is one uneditable element that carries the id of what it points at. The box's value is read from the
// elements, never from the text, so a typo can't break or invent a mention. Labels follow the Profile: a renamed
// person relabels every chip, and a deleted one leaves its chips marked missing.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AtSign, Box, User } from "lucide-react";
import { cn } from "@/lib/utils";
import { type Client } from "./data";
import { findMention, mentionables, type Mentionable, type MentionKind, type Part, type Prompt } from "./reelData";

const MISSING = " · deleted";

function chipLabel(c: Client, kind: MentionKind, id: string, lastName: string) {
  const m = findMention(c, kind, id);
  return m ? { text: m.name, name: m.name, missing: false } : { text: `${lastName}${MISSING}`, name: lastName, missing: true };
}

function makeChip(kind: MentionKind, id: string, name: string) {
  const el = document.createElement("span");
  el.contentEditable = "false";
  el.dataset.mention = "";
  el.dataset.kind = kind;
  el.dataset.id = id;
  el.dataset.name = name;
  el.className = "cf2-chip";
  el.textContent = name;
  return el;
}

const isChip = (n: Node | null | undefined): n is HTMLElement => !!n && n.nodeType === 1 && (n as HTMLElement).dataset.mention !== undefined;

// Walk the box's nodes. Text is text; a chip is its data attributes. Nothing is parsed out of the text.
function readParts(root: HTMLElement): Prompt {
  const out: Prompt = [];
  const push = (text: string) => {
    if (!text) return;
    const last = out[out.length - 1];
    if (last?.t === "text") last.text += text;
    else out.push({ t: "text", text });
  };
  const walk = (n: Node) => {
    n.childNodes.forEach((ch) => {
      if (ch.nodeType === 3) push((ch as Text).data.replace(/ /g, " "));
      else if (isChip(ch)) out.push({ t: "mention", kind: ch.dataset.kind as MentionKind, id: ch.dataset.id ?? "", name: ch.dataset.name ?? "" });
      else if (ch.nodeName === "BR") return;
      else walk(ch);
    });
  };
  walk(root);
  return out;
}

function fill(root: HTMLElement, parts: Prompt) {
  root.replaceChildren();
  for (const p of parts) root.append(p.t === "text" ? document.createTextNode(p.text) : makeChip(p.kind, p.id, p.name));
}

// The node right before (or after) a collapsed caret, skipping empty text.
function neighbour(root: HTMLElement, dir: "before" | "after"): Node | null {
  const sel = window.getSelection();
  if (!sel || !sel.isCollapsed || !sel.anchorNode || !root.contains(sel.anchorNode)) return null;
  let node: Node | null;
  const { anchorNode: a, anchorOffset: o } = sel;
  if (a.nodeType === 3) {
    const len = (a as Text).data.length;
    if (dir === "before" ? o > 0 : o < len) return null;
    node = dir === "before" ? a.previousSibling : a.nextSibling;
  } else node = dir === "before" ? a.childNodes[o - 1] ?? null : a.childNodes[o] ?? null;
  while (node && node.nodeType === 3 && (node as Text).data === "") node = dir === "before" ? node.previousSibling : node.nextSibling;
  return node;
}

type Query = { node: Text; start: number; end: number; text: string; rect: DOMRect };

export function MentionInput({
  c,
  value,
  onChange,
  placeholder,
  label,
  disabled,
}: {
  c: Client;
  value: Prompt;
  onChange: (p: Prompt) => void;
  placeholder: string;
  label: string;
  disabled?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState<Query | null>(null);
  const [active, setActive] = useState(0);
  const [empty, setEmpty] = useState(value.length === 0);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  // Build the box once from the saved value. After that the box owns its content and reports changes up.
  const initial = useRef(value);
  useLayoutEffect(() => {
    if (ref.current) fill(ref.current, initial.current);
  }, []);

  // Keep chip labels in step with the Profile, and remember the latest name for when a person is deleted.
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    let changed = false;
    root.querySelectorAll<HTMLElement>("[data-mention]").forEach((el) => {
      const l = chipLabel(c, el.dataset.kind as MentionKind, el.dataset.id ?? "", el.dataset.name ?? "");
      if (el.textContent !== l.text) el.textContent = l.text;
      if (l.missing) el.dataset.missing = "";
      else delete el.dataset.missing;
      if (el.dataset.name !== l.name) {
        el.dataset.name = l.name;
        changed = true;
      }
    });
    if (changed) onChangeRef.current(readParts(root));
  }, [c]);

  const options: Mentionable[] = query ? mentionables(c).filter((m) => m.name.toLowerCase().includes(query.text.trim().toLowerCase())) : [];
  const open = !!query && options.length > 0;

  const emit = useCallback(() => {
    const root = ref.current;
    if (!root) return;
    const parts = readParts(root);
    const isEmpty = parts.length === 0 || parts.every((p) => p.t === "text" && !p.text.trim());
    if (isEmpty && !root.textContent) root.replaceChildren();
    setEmpty(isEmpty && !root.textContent);
    onChangeRef.current(parts);
  }, []);

  // "@" plus up to 30 characters before the caret, in the same text node, starts a search.
  const findQuery = () => {
    const sel = window.getSelection();
    const root = ref.current;
    if (!sel || !sel.isCollapsed || !root || !sel.anchorNode || sel.anchorNode.nodeType !== 3 || !root.contains(sel.anchorNode)) return setQuery(null);
    const node = sel.anchorNode as Text;
    const before = node.data.slice(0, sel.anchorOffset);
    const m = /(?:^|[\s(])@([^@\n]{0,30})$/.exec(before);
    if (!m) return setQuery(null);
    const start = sel.anchorOffset - m[1].length - 1;
    const r = document.createRange();
    r.setStart(node, start);
    r.setEnd(node, sel.anchorOffset);
    setQuery({ node, start, end: sel.anchorOffset, text: m[1], rect: r.getBoundingClientRect() });
    setActive(0);
  };

  const insert = (m: Mentionable) => {
    const root = ref.current;
    if (!root || !query) return;
    const r = document.createRange();
    r.setStart(query.node, query.start);
    r.setEnd(query.node, Math.min(query.end, query.node.data.length));
    r.deleteContents();
    const chip = makeChip(m.kind, m.id, m.name);
    const space = document.createTextNode(" ");
    r.insertNode(space);
    r.insertNode(chip);
    const sel = window.getSelection();
    const after = document.createRange();
    after.setStart(space, 1);
    after.collapse(true);
    sel?.removeAllRanges();
    sel?.addRange(after);
    root.focus();
    setQuery(null);
    emit();
  };

  const removeChip = (el: HTMLElement) => {
    const sel = window.getSelection();
    const r = document.createRange();
    r.setStartBefore(el);
    r.collapse(true);
    el.remove();
    sel?.removeAllRanges();
    sel?.addRange(r);
    emit();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const root = ref.current;
    if (!root) return;
    if (open) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        setActive((a) => (a + (e.key === "ArrowDown" ? 1 : options.length - 1)) % options.length);
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        insert(options[Math.min(active, options.length - 1)]);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setQuery(null);
        return;
      }
    }
    // One paragraph: Enter does nothing.
    if (e.key === "Enter") {
      e.preventDefault();
      return;
    }
    // Backspace or Delete next to a chip removes the whole chip in one press.
    if (e.key === "Backspace" || e.key === "Delete") {
      const n = neighbour(root, e.key === "Backspace" ? "before" : "after");
      if (isChip(n)) {
        e.preventDefault();
        removeChip(n);
      }
    }
  };

  // Typing into the box from outside: the "@" button puts an "@" at the caret (or the end) and opens the list.
  const startMention = () => {
    const root = ref.current;
    if (!root || disabled) return;
    root.focus();
    const sel = window.getSelection();
    if (!sel || !sel.anchorNode || !root.contains(sel.anchorNode)) {
      const r = document.createRange();
      r.selectNodeContents(root);
      r.collapse(false);
      sel?.removeAllRanges();
      sel?.addRange(r);
    }
    const before = sel?.anchorNode?.nodeType === 3 ? (sel.anchorNode as Text).data.slice(0, sel.anchorOffset) : "";
    document.execCommand("insertText", false, before && !/\s$/.test(before) ? " @" : "@");
  };

  return (
    <div>
      <div className="relative">
        <div
          ref={ref}
          role="textbox"
          aria-label={label}
          aria-multiline="false"
          aria-autocomplete="list"
          aria-expanded={open}
          contentEditable={!disabled}
          suppressContentEditableWarning
          data-placeholder={placeholder}
          className={cn(
            "cf2-prompt min-h-[4.5rem] w-full rounded-md border border-input bg-background px-3 py-2 pr-10 text-sm leading-7 outline-none focus-visible:ring-2 focus-visible:ring-ring",
            empty && "is-empty",
            disabled && "cursor-not-allowed opacity-60",
          )}
          onInput={() => {
            emit();
            findQuery();
          }}
          onKeyDown={onKeyDown}
          onKeyUp={(e) => {
            if (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "Home" || e.key === "End") findQuery();
          }}
          onClick={findQuery}
          onBlur={() => setQuery(null)}
          // Pasted text stays plain text: an "@Dale" in a paste is just letters, never a mention.
          onPaste={(e) => {
            e.preventDefault();
            document.execCommand("insertText", false, e.clipboardData.getData("text/plain").replace(/\s*\n\s*/g, " "));
          }}
          onDrop={(e) => e.preventDefault()}
        />
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          onMouseDown={(e) => {
            e.preventDefault();
            startMention();
          }}
          className="absolute right-1.5 top-1.5 inline-flex h-7 w-7 items-center justify-center rounded text-muted-foreground outline-none hover:bg-accent hover:text-foreground disabled:pointer-events-none"
          aria-label="Mention a person or object"
          title="Mention a person or object"
        >
          <AtSign className="h-4 w-4" aria-hidden />
        </button>
      </div>
      {open &&
        query &&
        createPortal(
          <ul
            role="listbox"
            aria-label="People and objects"
            className="fixed z-50 max-h-64 w-72 overflow-y-auto rounded-md border bg-popover p-1 text-sm text-popover-foreground shadow-md"
            // Below the caret, or above it when the prototype bar (3rem) would cover the list.
            style={
              query.rect.bottom + 6 + Math.min(256, options.length * 36 + 10) > window.innerHeight - 48
                ? { left: Math.min(query.rect.left, window.innerWidth - 300), bottom: window.innerHeight - query.rect.top + 6 }
                : { left: Math.min(query.rect.left, window.innerWidth - 300), top: query.rect.bottom + 6 }
            }
          >
            {options.map((m, i) => (
              <li
                key={`${m.kind}-${m.id}`}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => {
                  e.preventDefault();
                  insert(m);
                }}
                onMouseEnter={() => setActive(i)}
                className={cn("flex cursor-pointer items-center gap-2 rounded px-2 py-1.5", i === active && "bg-accent text-accent-foreground")}
              >
                {m.kind === "person" ? <User className="h-4 w-4 text-muted-foreground" aria-hidden /> : <Box className="h-4 w-4 text-muted-foreground" aria-hidden />}
                <span className="min-w-0 flex-1 truncate font-medium">{m.name}</span>
                <span className="text-xs text-muted-foreground">
                  {m.kind === "person" ? "Person" : "Object"} · {m.photos.length} photo{m.photos.length === 1 ? "" : "s"}
                </span>
              </li>
            ))}
          </ul>,
          document.body,
        )}
      {!disabled && <p className="mt-1.5 text-[0.8125rem] leading-5 text-muted-foreground">Type @ to mention a person or object from the Profile.</p>}
    </div>
  );
}

// The same chips, read-only, for kept steps and summaries.
export function PromptView({ c, prompt }: { c: Client; prompt: Prompt }) {
  return (
    <p className="text-sm leading-7">
      {prompt.map((p: Part, i) => {
        if (p.t === "text") return <span key={i}>{p.text}</span>;
        const l = chipLabel(c, p.kind, p.id, p.name);
        return (
          <span key={i} className="cf2-chip" data-kind={p.kind} data-missing={l.missing ? "" : undefined}>
            {l.text}
          </span>
        );
      })}
    </p>
  );
}
