import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/shared/PageHeader";
import { LoadingState } from "@/components/shared/LoadingState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Loader2, Save, Settings, Shield } from "lucide-react";
import { toast } from "sonner";
import type { Json } from "@/integrations/supabase/types";
import { APP_NAME, SUPPORT_EMAIL } from "@/lib/brand";

const DEFAULT_SETTINGS: Record<string, Json> = {
  app_name: APP_NAME,
  maintenance_mode: false,
  max_campaigns_per_user: 50,
  leonardo_style_id: "111dc692-d470-4eec-b791-3475abac4c46",
  support_email: SUPPORT_EMAIL,
};

export default function AdminSettingsPage() {
  const queryClient = useQueryClient();

  const { data: settings = [], isLoading } = useQuery({
    queryKey: ["admin-app-settings"],
    queryFn: async () => {
      const { data, error } = await supabase.from("app_settings").select("*");
      if (error) throw error;
      return data ?? [];
    },
  });

  const getSettingValue = (key: string): Json => {
    const found = settings.find((s) => s.key === key);
    return found ? found.value : (DEFAULT_SETTINGS[key] ?? (""));
  };

  const [appName, setAppName] = useState<string | null>(null);
  const [maxCampaigns, setMaxCampaigns] = useState<string | null>(null);
  const [leonardoStyleId, setLeonardoStyleId] = useState<string | null>(null);
  const [supportEmail, setSupportEmail] = useState<string | null>(null);

  const displayAppName = appName ?? (getSettingValue("app_name") as string) ?? APP_NAME;
  const displayMaxCampaigns = maxCampaigns ?? String((getSettingValue("max_campaigns_per_user") as number) ?? 50);
  const displayLeonardoStyleId = leonardoStyleId ?? (getSettingValue("leonardo_style_id") as string) ?? "";
  const displaySupportEmail = supportEmail ?? (getSettingValue("support_email") as string) ?? "";
  const maintenanceMode = (getSettingValue("maintenance_mode") as boolean) ?? false;

  const upsertMutation = useMutation({
    // A null value clears the setting: its row goes, and every reader falls back to the default.
    mutationFn: async ({ key, value }: { key: string; value: Json }) => {
      const existing = settings.find((s) => s.key === key);
      if (value === null) {
        if (!existing) return;
        const { error } = await supabase.from("app_settings").delete().eq("id", existing.id);
        if (error) throw error;
      } else if (existing) {
        const { error } = await supabase.from("app_settings").update({ value }).eq("id", existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("app_settings").insert([{ key, value }]);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success("Setting saved");
      queryClient.invalidateQueries({ queryKey: ["admin-app-settings"] });
    },
    onError: (err: any) => toast.error(err.message),
  });

  // Only edited fields are saved: an untouched field shows its default, and saving that
  // would pin today's default as an override. The campaign limit is the exception: with no
  // row the backend enforces no limit, so the shown limit is saved to make it real.
  const handleSaveGeneral = () => {
    if (appName !== null) upsertMutation.mutate({ key: "app_name", value: appName });
    const campaignLimitStored = settings.some((s) => s.key === "max_campaigns_per_user");
    if (maxCampaigns !== null || !campaignLimitStored) {
      const n = Number(displayMaxCampaigns);
      upsertMutation.mutate({ key: "max_campaigns_per_user", value: (Number.isFinite(n) && n > 0 ? n : 0) });
    }
    if (leonardoStyleId !== null) upsertMutation.mutate({ key: "leonardo_style_id", value: (leonardoStyleId.trim() || null) });
    if (supportEmail !== null) upsertMutation.mutate({ key: "support_email", value: (supportEmail.trim() || null) });
  };

  const toggleSetting = (key: string, currentValue: boolean) => {
    upsertMutation.mutate({ key, value: !currentValue });
  };

  if (isLoading) return <LoadingState message="Loading settings..." />;

  return (
    <div className="space-y-6">
      <PageHeader title="Admin Settings" description="Global application configuration" />

      <div className="max-w-2xl space-y-6">
        <Card className="bg-card border-border">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm flex items-center gap-2">
              <Settings className="h-4 w-4 text-muted-foreground" /> General
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label className="text-sm text-foreground">App Name</Label>
              <Input
                value={displayAppName}
                onChange={(e) => { setAppName(e.target.value); }}
                className="bg-muted border-border"
              />
            </div>
            <div className="space-y-2">
              <Label className="text-sm text-foreground">Max Campaigns Per User</Label>
              <Input
                type="number"
                value={displayMaxCampaigns}
                onChange={(e) => { setMaxCampaigns(e.target.value); }}
                className="bg-muted border-border"
                min={1}
                max={1000}
              />
              <p className="text-xs text-muted-foreground">Limit the number of campaigns a single user can create. Set to 0 to disable the limit.</p>
            </div>
            <div className="space-y-2">
              <Label className="text-sm text-foreground">Leonardo Style ID</Label>
              <Input
                value={displayLeonardoStyleId}
                onChange={(e) => { setLeonardoStyleId(e.target.value); }}
                placeholder="111dc692-d470-4eec-b791-3475abac4c46"
                className="bg-muted border-border font-mono text-xs"
              />
              <p className="text-xs text-muted-foreground">LeonardoAI preset style used for image generation. Leave empty to fall back to the default.</p>
            </div>
            <div className="space-y-2">
              <Label className="text-sm text-foreground">Support Email</Label>
              <Input
                type="email"
                value={displaySupportEmail}
                onChange={(e) => { setSupportEmail(e.target.value); }}
                placeholder="support@example.com"
                className="bg-muted border-border"
              />
              <p className="text-xs text-muted-foreground">Recipient address used when users send a report from an error dialog (e.g., a failed submission).</p>
            </div>
            <Button
              onClick={handleSaveGeneral}
              disabled={upsertMutation.isPending}
              className="gradient-primary text-primary-foreground gap-2"
            >
              {upsertMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save Changes
            </Button>
          </CardContent>
        </Card>

        <Card className="bg-card border-border">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm flex items-center gap-2">
              <Shield className="h-4 w-4 text-muted-foreground" /> Feature Toggles
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-foreground">Maintenance Mode</p>
                <p className="text-xs text-muted-foreground">When enabled, only admins can access the app.</p>
              </div>
              <Switch
                checked={maintenanceMode}
                onCheckedChange={() => { toggleSetting("maintenance_mode", maintenanceMode); }}
              />
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
