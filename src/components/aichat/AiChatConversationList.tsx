// Conversation history list for the AI Chat panel.

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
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
import { MessageSquare, Pencil, Trash2, Check, X, Loader2 } from "lucide-react";
import type { AiChatConversation } from "@/lib/aiChatApi";

export function AiChatConversationList({
  conversations,
  isLoading,
  activeId,
  onSelect,
  onRename,
  onDelete,
}: {
  conversations: AiChatConversation[];
  isLoading: boolean;
  activeId: string | null;
  onSelect: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [pendingDelete, setPendingDelete] = useState<AiChatConversation | null>(null);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-6 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
      </div>
    );
  }

  if (conversations.length === 0) {
    return <p className="px-3 py-4 text-xs text-muted-foreground">No conversations yet.</p>;
  }

  return (
    <>
      <ScrollArea className="max-h-56">
        <ul className="space-y-0.5 p-1">
          {conversations.map((conversation) => {
            const isActive = conversation.id === activeId;
            const isEditing = editingId === conversation.id;
            return (
              <li
                key={conversation.id}
                className={`group flex items-center gap-1 rounded-md px-1.5 py-1 ${
                  isActive ? "bg-primary/10" : "hover:bg-muted/60"
                }`}
              >
                {isEditing ? (
                  <>
                    <Input
                      value={draft}
                      autoFocus
                      className="h-7 text-xs"
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && draft.trim()) {
                          onRename(conversation.id, draft.trim());
                          setEditingId(null);
                        }
                        if (e.key === "Escape") setEditingId(null);
                      }}
                    />
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7 shrink-0"
                      aria-label="Save title"
                      disabled={!draft.trim()}
                      onClick={() => {
                        onRename(conversation.id, draft.trim());
                        setEditingId(null);
                      }}
                    >
                      <Check className="h-3 w-3" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7 shrink-0"
                      aria-label="Cancel rename"
                      onClick={() => setEditingId(null)}
                    >
                      <X className="h-3 w-3" />
                    </Button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => onSelect(conversation.id)}
                      className="flex min-w-0 flex-1 items-center gap-2 py-1 text-left"
                    >
                      <MessageSquare
                        className={`h-3.5 w-3.5 shrink-0 ${isActive ? "text-primary" : "text-muted-foreground"}`}
                      />
                      <span className="truncate text-xs">{conversation.title}</span>
                    </button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7 shrink-0 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                      aria-label={`Rename ${conversation.title}`}
                      onClick={() => {
                        setEditingId(conversation.id);
                        setDraft(conversation.title);
                      }}
                    >
                      <Pencil className="h-3 w-3" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7 shrink-0 text-muted-foreground opacity-0 hover:text-destructive group-hover:opacity-100 focus-visible:opacity-100"
                      aria-label={`Delete ${conversation.title}`}
                      onClick={() => setPendingDelete(conversation)}
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      </ScrollArea>

      <AlertDialog open={!!pendingDelete} onOpenChange={(o) => !o && setPendingDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete conversation?</AlertDialogTitle>
            <AlertDialogDescription>
              "{pendingDelete?.title}" and its messages will be permanently removed. Assets you already
              saved are not affected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pendingDelete) onDelete(pendingDelete.id);
                setPendingDelete(null);
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
