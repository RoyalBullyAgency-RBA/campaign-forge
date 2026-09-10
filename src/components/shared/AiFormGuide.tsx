import { useState, useRef, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Loader2, Send, Sparkles, CheckCheck, Bot } from "lucide-react";

interface Suggestion {
  field: string;
  label: string;
  value: unknown;
}

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  suggestions?: Suggestion[];
}

interface AiFormGuideProps {
  formType: "avatar" | "product" | "campaign";
  onApplySuggestions: (items: Array<{ field: string; value: unknown }>) => void;
  currentValues?: Record<string, unknown>;
}

function formatSuggestionPreview(value: unknown): string {
  if (typeof value === "string") {
    return value.length > 80 ? value.slice(0, 77) + "…" : value;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return "(empty)";
    const first = String(value[0]);
    const preview = first.length > 50 ? first.slice(0, 47) + "…" : first;
    return value.length > 1 ? `${preview} +${value.length - 1} more` : preview;
  }
  if (typeof value === "object" && value !== null) {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length === 0) return "(empty)";
    const [k, v] = entries[0];
    const preview = `${k}: ${v}`;
    return entries.length > 1
      ? `${preview.length > 50 ? preview.slice(0, 47) + "…" : preview} +${entries.length - 1} more`
      : preview.length > 60 ? preview.slice(0, 57) + "…" : preview;
  }
  return String(value);
}

const DEFAULT_WELCOMES: Record<string, string> = {
  avatar: "Describe your target customer in a few sentences — your business, who they are, what they struggle with, and what they want. I'll fill in all the avatar fields at once.",
  product: "Describe your product or offer in a few sentences — what it does, who it's for, what makes it special, and roughly how it's priced. I'll fill in all the product fields at once.",
  campaign: "Describe your campaign goals in a few sentences — what you want to achieve, who you're targeting, and any tone or constraints to keep in mind. I'll fill in the name, objective, and notes at once.",
};

export function AiFormGuide({ formType, onApplySuggestions, currentValues }: AiFormGuideProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [appliedKeys, setAppliedKeys] = useState<Set<string>>(new Set());
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const welcomeMessage = DEFAULT_WELCOMES[formType] ?? DEFAULT_WELCOMES.avatar;

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  const handleSend = async () => {
    const trimmed = input.trim();
    if (!trimmed || isLoading) return;

    const userMsg: ChatMessage = { role: "user", content: trimmed };
    const updatedMessages = [...messages, userMsg];
    setMessages(updatedMessages);
    setInput("");
    setIsLoading(true);

    try {
      const { data, error } = await supabase.functions.invoke("ai-form-guide", {
        body: {
          formType,
          messages: updatedMessages.map((m) => ({ role: m.role, content: m.content })),
          currentValues: currentValues ?? {},
        },
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      const assistantMsg: ChatMessage = {
        role: "assistant",
        content: data.message ?? "I'm not sure how to respond. Could you rephrase?",
        suggestions: data.suggestions ?? [],
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err: any) {
      setMessages((prev) => [...prev, {
        role: "assistant",
        content: err?.message || "Sorry, I ran into an issue. Please try again in a moment.",
        suggestions: [],
      }]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleApply = (suggestion: Suggestion, msgIdx: number) => {
    onApplySuggestions([{ field: suggestion.field, value: suggestion.value }]);
    setAppliedKeys((prev) => new Set(prev).add(`${msgIdx}-${suggestion.field}`));
  };

  const handleApplyAll = (suggestions: Suggestion[], msgIdx: number) => {
    const pending = suggestions.filter((s) => !appliedKeys.has(`${msgIdx}-${s.field}`));
    if (pending.length === 0) return;
    onApplySuggestions(pending.map((s) => ({ field: s.field, value: s.value })));
    setAppliedKeys((prev) => {
      const next = new Set(prev);
      pending.forEach((s) => next.add(`${msgIdx}-${s.field}`));
      return next;
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0 bg-card/40 border border-border rounded-xl overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-2 px-4 py-3 border-b border-border bg-card/60 shrink-0">
        <div className="rounded-lg bg-primary/10 p-1.5">
          <Sparkles className="h-4 w-4 text-primary" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground leading-tight">AI Guide</p>
          <p className="text-xs text-muted-foreground leading-tight">Chat to fill fields</p>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 min-h-0">
        {/* Welcome */}
        <div className="flex gap-2">
          <div className="rounded-full bg-primary/10 p-1.5 shrink-0 h-7 w-7 flex items-center justify-center">
            <Bot className="h-3.5 w-3.5 text-primary" />
          </div>
          <div className="rounded-lg bg-muted/40 px-3 py-2 text-xs text-foreground leading-relaxed">
            {welcomeMessage}
          </div>
        </div>

        {messages.map((msg, msgIdx) => (
          <div key={msgIdx} className={`flex gap-2 ${msg.role === "user" ? "justify-end" : ""}`}>
            {msg.role === "assistant" && (
              <div className="rounded-full bg-primary/10 p-1.5 shrink-0 h-7 w-7 flex items-center justify-center">
                <Bot className="h-3.5 w-3.5 text-primary" />
              </div>
            )}
            <div className={`flex flex-col gap-2 ${msg.role === "user" ? "items-end max-w-[85%]" : "max-w-[85%]"}`}>
              <div className={`rounded-lg px-3 py-2 text-xs leading-relaxed ${
                msg.role === "user"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted/40 text-foreground"
              }`}>
                {msg.content}
              </div>

              {msg.role === "assistant" && msg.suggestions && msg.suggestions.length > 0 && (
                <div className="flex flex-col gap-1.5 w-full">
                  {msg.suggestions.some((s) => !appliedKeys.has(`${msgIdx}-${s.field}`)) && (
                    <button
                      type="button"
                      onClick={() => handleApplyAll(msg.suggestions!, msgIdx)}
                      className="w-full rounded-lg border border-primary/40 bg-primary/10 hover:bg-primary/20 px-3 py-2 text-xs font-semibold text-primary transition-all flex items-center justify-center gap-1.5"
                    >
                      <CheckCheck className="h-3.5 w-3.5" />
                      Apply All {msg.suggestions.filter((s) => !appliedKeys.has(`${msgIdx}-${s.field}`)).length} Fields
                    </button>
                  )}
                  {msg.suggestions.map((suggestion, sIdx) => {
                    const appliedKey = `${msgIdx}-${suggestion.field}`;
                    const isApplied = appliedKeys.has(appliedKey);
                    return (
                      <button
                        key={sIdx}
                        type="button"
                        onClick={() => !isApplied && handleApply(suggestion, msgIdx)}
                        disabled={isApplied}
                        className={`w-full text-left rounded-lg border px-3 py-2 transition-all text-xs ${
                          isApplied
                            ? "border-green-500/30 bg-green-500/10 cursor-default"
                            : "border-primary/20 bg-primary/5 hover:bg-primary/10 hover:border-primary/40 cursor-pointer"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold text-foreground">{suggestion.label}</p>
                            <p className="text-muted-foreground mt-0.5 break-words">
                              {formatSuggestionPreview(suggestion.value)}
                            </p>
                          </div>
                          <div className="shrink-0 text-[10px] font-medium">
                            {isApplied ? (
                              <span className="text-green-500 flex items-center gap-1">
                                <CheckCheck className="h-3 w-3" /> Applied
                              </span>
                            ) : (
                              <span className="text-primary">Apply →</span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ))}

        {isLoading && (
          <div className="flex gap-2">
            <div className="rounded-full bg-primary/10 p-1.5 shrink-0 h-7 w-7 flex items-center justify-center">
              <Bot className="h-3.5 w-3.5 text-primary" />
            </div>
            <div className="rounded-lg bg-muted/40 px-3 py-2 text-xs text-muted-foreground flex items-center gap-2">
              <Loader2 className="h-3 w-3 animate-spin" /> Thinking…
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <div className="border-t border-border p-3 bg-card/60 shrink-0">
        <div className="flex gap-2">
          <Textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Describe your business or goals…"
            className="bg-card border-border text-sm resize-none min-h-[60px] max-h-[120px]"
            rows={2}
          />
          <Button
            type="button"
            size="icon"
            onClick={handleSend}
            disabled={!input.trim() || isLoading}
            className="gradient-primary text-primary-foreground shrink-0 h-[60px] w-10"
          >
            {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </Button>
        </div>
        <p className="text-[10px] text-muted-foreground mt-1.5">Press Enter to send · Shift+Enter for new line</p>
      </div>
    </div>
  );
}
