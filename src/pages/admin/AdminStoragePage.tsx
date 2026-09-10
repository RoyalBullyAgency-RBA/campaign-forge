import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState } from "@/components/shared/EmptyState";
import { LoadingState } from "@/components/shared/LoadingState";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { HardDrive, Search, Download, Upload, Package } from "lucide-react";
import { Button } from "@/components/ui/button";
import { format, formatDistanceToNow } from "date-fns";

type CampaignExport = {
  id: string;
  name: string;
  latest_zip_status: string;
  latest_zip_path: string | null;
  user_id: string;
  updated_at: string;
};

type CampaignInput = {
  id: string;
  campaign_id: string;
  user_id: string;
  file_name: string;
  input_type: string;
  mime_type: string | null;
  size_bytes: number | null;
  created_at: string;
};

function formatBytes(bytes: number | null) {
  if (!bytes) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function AdminStoragePage() {
  const [search, setSearch] = useState("");

  const { data: exports = [], isLoading: exportsLoading } = useQuery({
    queryKey: ["admin-exports"],
    queryFn: async () => {
      const { data } = await supabase.from("campaigns")
        .select("id, name, latest_zip_status, latest_zip_path, user_id, updated_at")
        .neq("latest_zip_status", "not_ready")
        .order("updated_at", { ascending: false });
      return (data ?? []) as CampaignExport[];
    },
  });

  const { data: inputs = [], isLoading: inputsLoading } = useQuery({
    queryKey: ["admin-inputs"],
    queryFn: async () => {
      const { data } = await supabase.from("campaign_inputs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200);
      return (data ?? []) as CampaignInput[];
    },
  });

  const filteredExports = exports.filter((e) => !search || e.name.toLowerCase().includes(search.toLowerCase()) || e.user_id.includes(search));
  const filteredInputs = inputs.filter((i) => !search || i.file_name.toLowerCase().includes(search.toLowerCase()) || i.user_id.includes(search));

  const totalInputSize = inputs.reduce((acc, i) => acc + (i.size_bytes ?? 0), 0);
  const readyExports = exports.filter((e) => e.latest_zip_status === "ready").length;
  const buildingExports = exports.filter((e) => e.latest_zip_status === "building").length;

  if (exportsLoading || inputsLoading) return <LoadingState message="Loading storage..." />;

  return (
    <div className="space-y-6">
      <PageHeader title="Storage & Exports" description="View uploaded files and campaign exports" />

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card className="bg-card border-border">
          <CardContent className="p-4 flex items-center gap-3">
            <Upload className="h-5 w-5 text-muted-foreground" />
            <div>
              <p className="text-2xl font-bold text-foreground">{inputs.length}</p>
              <p className="text-xs text-muted-foreground">Uploaded Files</p>
            </div>
          </CardContent>
        </Card>
        <Card className="bg-card border-border">
          <CardContent className="p-4 flex items-center gap-3">
            <HardDrive className="h-5 w-5 text-muted-foreground" />
            <div>
              <p className="text-2xl font-bold text-foreground">{formatBytes(totalInputSize)}</p>
              <p className="text-xs text-muted-foreground">Input Size</p>
            </div>
          </CardContent>
        </Card>
        <Card className="bg-card border-border">
          <CardContent className="p-4 flex items-center gap-3">
            <Download className="h-5 w-5 text-success" />
            <div>
              <p className="text-2xl font-bold text-foreground">{readyExports}</p>
              <p className="text-xs text-muted-foreground">Ready Exports</p>
            </div>
          </CardContent>
        </Card>
        <Card className="bg-card border-border">
          <CardContent className="p-4 flex items-center gap-3">
            <Package className="h-5 w-5 text-info" />
            <div>
              <p className="text-2xl font-bold text-foreground">{buildingExports}</p>
              <p className="text-xs text-muted-foreground">Building</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input placeholder="Search files..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9 bg-card border-border" />
      </div>

      <Tabs defaultValue="exports">
        <TabsList className="bg-muted/50">
          <TabsTrigger value="exports">Exports ({exports.length})</TabsTrigger>
          <TabsTrigger value="inputs">Uploaded Files ({inputs.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="exports" className="mt-4">
          {filteredExports.length === 0 ? (
            <EmptyState icon={Download} title="No exports" description="Campaign ZIP exports will appear here." />
          ) : (
            <Card className="bg-card border-border overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow className="border-border hover:bg-transparent">
                     <TableHead>Campaign</TableHead>
                     <TableHead>Status</TableHead>
                     <TableHead className="hidden sm:table-cell">User</TableHead>
                     <TableHead className="hidden md:table-cell">Updated</TableHead>
                     <TableHead>ZIP</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredExports.map((e) => (
                    <TableRow key={e.id} className="border-border">
                      <TableCell className="font-medium text-foreground">{e.name}</TableCell>
                      <TableCell><StatusBadge status={e.latest_zip_status} /></TableCell>
                      <TableCell className="hidden sm:table-cell text-xs font-mono text-muted-foreground">{e.user_id.slice(0, 8)}…</TableCell>
                       <TableCell className="hidden md:table-cell text-xs text-muted-foreground">{formatDistanceToNow(new Date(e.updated_at), { addSuffix: true })}</TableCell>
                       <TableCell>
                         {e.latest_zip_path ? (
                           <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={async () => {
                             const { data } = await supabase.storage.from("campaign-zips").createSignedUrl(e.latest_zip_path!, 60);
                             if (data?.signedUrl) window.open(data.signedUrl, "_blank");
                           }}>
                             <Download className="h-4 w-4" />
                           </Button>
                         ) : "—"}
                       </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="inputs" className="mt-4">
          {filteredInputs.length === 0 ? (
            <EmptyState icon={Upload} title="No files" description="Uploaded campaign input files will appear here." />
          ) : (
            <Card className="bg-card border-border overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow className="border-border hover:bg-transparent">
                    <TableHead>File</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead className="hidden sm:table-cell">Size</TableHead>
                    <TableHead className="hidden sm:table-cell">User</TableHead>
                    <TableHead className="hidden md:table-cell">Uploaded</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredInputs.map((i) => (
                    <TableRow key={i.id} className="border-border">
                      <TableCell className="text-sm text-foreground truncate max-w-[200px]">{i.file_name}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{i.input_type}</TableCell>
                      <TableCell className="hidden sm:table-cell text-xs text-muted-foreground">{formatBytes(i.size_bytes)}</TableCell>
                      <TableCell className="hidden sm:table-cell text-xs font-mono text-muted-foreground">{i.user_id.slice(0, 8)}…</TableCell>
                      <TableCell className="hidden md:table-cell text-xs text-muted-foreground">{formatDistanceToNow(new Date(i.created_at), { addSuffix: true })}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
