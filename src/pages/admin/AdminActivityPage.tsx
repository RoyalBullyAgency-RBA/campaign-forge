import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState } from "@/components/shared/EmptyState";
import { LoadingState } from "@/components/shared/LoadingState";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { Activity, Search, User, Megaphone, Package, FileText, Zap, Download, Edit, RefreshCw, Trash2 } from "lucide-react";
import { format, formatDistanceToNow } from "date-fns";

type ActivityLog = {
  id: string;
  actor_user_id: string;
  entity_type: string;
  entity_id: string | null;
  action: string;
  campaign_id: string | null;
  subject_user_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
};

const ENTITY_TYPES = ["campaign", "campaign_asset", "avatar", "product", "user", "job", "export", "settings"];

const entityIcon = (t: string) => {
  switch (t) {
    case "campaign": return Megaphone;
    case "campaign_asset": return FileText;
    case "avatar": return User;
    case "product": return Package;
    case "job": return Zap;
    case "export": return Download;
    default: return Activity;
  }
};

const actionColor = (a: string) => {
  if (a.includes("delete") || a.includes("remove")) return "text-destructive";
  if (a.includes("create") || a.includes("generate") || a.includes("upload")) return "text-success";
  if (a.includes("edit") || a.includes("update") || a.includes("restore")) return "text-info";
  if (a.includes("download") || a.includes("export")) return "text-warning";
  return "text-foreground";
};

const actionIcon = (a: string) => {
  if (a.includes("delete") || a.includes("remove")) return Trash2;
  if (a.includes("edit") || a.includes("update") || a.includes("restore")) return Edit;
  if (a.includes("regenerate")) return RefreshCw;
  if (a.includes("download") || a.includes("export")) return Download;
  return Zap;
};

export default function AdminActivityPage() {
  const [entityFilter, setEntityFilter] = useState("all");
  const [search, setSearch] = useState("");

  const { data: logs = [], isLoading } = useQuery({
    queryKey: ["admin-activity", entityFilter],
    queryFn: async () => {
      let q = supabase
        .from("activity_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200);
      if (entityFilter !== "all") q = q.eq("entity_type", entityFilter);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as unknown as ActivityLog[];
    },
  });

  const filtered = logs.filter((l) => {
    if (!search) return true;
    const s = search.toLowerCase();
    return (
      l.action.toLowerCase().includes(s) ||
      l.entity_type.toLowerCase().includes(s) ||
      l.actor_user_id.toLowerCase().includes(s) ||
      JSON.stringify(l.metadata).toLowerCase().includes(s)
    );
  });

  // Group by date
  const grouped = filtered.reduce<Record<string, ActivityLog[]>>((acc, log) => {
    const day = format(new Date(log.created_at), "yyyy-MM-dd");
    (acc[day] ??= []).push(log);
    return acc;
  }, {});

  if (isLoading) return <LoadingState message="Loading activity..." />;

  return (
    <div className="space-y-6">
      <PageHeader title="Activity Logs" description="Track all system events and user actions" />

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {["campaign", "campaign_asset", "job", "export"].map((et) => {
          const count = logs.filter((l) => l.entity_type === et).length;
          const Icon = entityIcon(et);
          return (
            <Card key={et} className="bg-card border-border">
              <CardContent className="p-4 flex items-center gap-3">
                <Icon className="h-5 w-5 text-muted-foreground" />
                <div>
                  <p className="text-2xl font-bold text-foreground">{count}</p>
                  <p className="text-xs text-muted-foreground capitalize">{et.replace(/_/g, " ")}</p>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Search actions, users, metadata..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9 bg-card border-border" />
        </div>
        <Select value={entityFilter} onValueChange={setEntityFilter}>
          <SelectTrigger className="w-full sm:w-48 bg-card border-border"><SelectValue placeholder="Entity Type" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Entities</SelectItem>
            {ENTITY_TYPES.map((t) => (
              <SelectItem key={t} value={t}>{t.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Timeline */}
      {filtered.length === 0 ? (
        <EmptyState icon={Activity} title="No activity logged" description="User actions and system events will be tracked here." />
      ) : (
        <ScrollArea className="max-h-[calc(100vh-320px)]">
          <div className="space-y-8">
            {Object.entries(grouped).map(([day, dayLogs]) => (
              <div key={day}>
                <div className="sticky top-0 z-10 bg-background/80 backdrop-blur-sm pb-2 mb-3">
                  <h3 className="text-sm font-semibold text-foreground">
                    {format(new Date(day), "EEEE, MMMM d, yyyy")}
                  </h3>
                </div>
                <div className="space-y-0 border-l-2 border-border ml-3">
                  {dayLogs.map((log) => {
                    const EntIcon = entityIcon(log.entity_type);
                    const ActIcon = actionIcon(log.action);
                    return (
                      <div key={log.id} className="pl-6 pb-5 relative group">
                        <div className="absolute -left-[9px] top-1 h-4 w-4 rounded-full bg-card border-2 border-border flex items-center justify-center">
                          <EntIcon className="h-2.5 w-2.5 text-muted-foreground" />
                        </div>
                        <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3">
                          <div className="flex items-center gap-2">
                            <ActIcon className={`h-3.5 w-3.5 ${actionColor(log.action)}`} />
                            <span className={`text-sm font-medium ${actionColor(log.action)}`}>
                              {log.action.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}
                            </span>
                          </div>
                          <Badge variant="outline" className="text-[10px] w-fit">
                            {log.entity_type.replace(/_/g, " ")}
                          </Badge>
                          <span className="text-xs text-muted-foreground">
                            {formatDistanceToNow(new Date(log.created_at), { addSuffix: true })}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                          <span className="font-mono">{log.actor_user_id.slice(0, 8)}…</span>
                          {log.entity_id && <span className="font-mono">→ {log.entity_id.slice(0, 8)}…</span>}
                        </div>
                        {Object.keys(log.metadata).length > 0 && (
                          <pre className="mt-1.5 text-[10px] bg-muted/30 rounded p-2 overflow-x-auto font-mono text-muted-foreground max-w-full hidden group-hover:block">
                            {JSON.stringify(log.metadata, null, 2)}
                          </pre>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </ScrollArea>
      )}
    </div>
  );
}
