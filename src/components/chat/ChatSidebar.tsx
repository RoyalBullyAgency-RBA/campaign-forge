import { Button } from "@/components/ui/button";
import { Plus, MessageSquare } from "lucide-react";
import { formatDistanceToNow } from "date-fns";

interface Conversation {
  id: string;
  title: string;
  created_at: string;
}

interface ChatSidebarProps {
  conversations: Conversation[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
}

export function ChatSidebar({ conversations, activeId, onSelect, onNew }: ChatSidebarProps) {
  return (
    <div className="w-full space-y-2">
      <Button variant="outline" size="sm" className="w-full gap-1.5 border-border" onClick={onNew}>
        <Plus className="h-3.5 w-3.5" /> New Chat
      </Button>
      <div className="space-y-1 max-h-[400px] overflow-y-auto">
        {conversations.map((c) => (
          <button
            key={c.id}
            onClick={() => { onSelect(c.id); }}
            className={`w-full text-left rounded-lg px-3 py-2 text-xs transition-colors ${
              activeId === c.id ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted"
            }`}
          >
            <div className="flex items-center gap-2">
              <MessageSquare className="h-3 w-3 shrink-0" />
              <span className="truncate font-medium">{c.title}</span>
            </div>
            <p className="text-[10px] mt-0.5 opacity-70 ml-5">
              {formatDistanceToNow(new Date(c.created_at), { addSuffix: true })}
            </p>
          </button>
        ))}
      </div>
    </div>
  );
}
