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
import { Loader2, Save, Settings, Bell, Shield } from "lucide-react";
import { toast } from "sonner";
import type { Json } from "@/integrations/supabase/types";
import { APP_NAME, SUPPORT_EMAIL } from "@/lib/brand";

type AppSetting = {
  id: string;
  key: string;
  value: Json;
  updated_at: string;
};

const DEFAULT_SETTINGS: Record<string, Json> = {
  app_name: APP_NAME as Json,
  maintenance_mode: false as Json,
  max_campaigns_per_user: 50 as Json,
  notifications_enabled: true as Json,
  leonardo_style_id: "111dc692-d470-4eec-b791-3475abac4c46" as Json,
  support_email: SUPPORT_EMAIL as Json,
};

export default function AdminSettingsPage() {
  const queryClient = useQueryClient();

  const { data: settings = [], isLoading } = useQuery({
    queryKey: ["admin-app-settings"],
    queryFn: async () => {
      const { data, error } = await supabase.from("app_settings").select("*");
      if (error) throw error;
      return (data ?? []) as AppSetting[];
    },
  });

  const getSettingValue = (key: string): Json => {
    const found = settings.find((s) => s.key === key);
    return found ? found.value : (DEFAULT_SETTINGS[key] ?? ("" as Json));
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
  const notificationsEnabled = (getSettingValue("notifications_enabled") as boolean) ?? true;

  const upsertMutation = useMutation({
    mutationFn: async ({ key, value }: { key: string; value: Json }) => {
      const existing = settings.find((s) => s.key === key);
      if (existing) {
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

  const handleSaveGeneral = () => {
    upsertMutation.mutate({ key: "app_name", value: displayAppName as Json });
    const n = Number(displayMaxCampaigns);
    upsertMutation.mutate({ key: "max_campaigns_per_user", value: (Number.isFinite(n) && n > 0 ? n : 0) as Json });
    const styleId = displayLeonardoStyleId.trim();
    upsertMutation.mutate({ key: "leonardo_style_id", value: (styleId || null) as Json });
    const email = displaySupportEmail.trim();
    upsertMutation.mutate({ key: "support_email", value: (email || null) as Json });
  };

  const toggleSetting = (key: string, currentValue: boolean) => {
    upsertMutation.mutate({ key, value: !currentValue as Json });
  };

  if (isLoading) return <LoadingState message="Loading settings..." />;

  return (
    <div className="space-y-6">
      <PageHeader title="Admin Settings" description="Global application configuration" />

      <div className="max-w-2xl space-y-6">
        {/* General */}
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
                onChange={(e) => setAppName(e.target.value)}
                className="bg-muted border-border"
              />
            </div>
            <div className="space-y-2">
              <Label className="text-sm text-foreground">Max Campaigns Per User</Label>
              <Input
                type="number"
                value={displayMaxCampaigns}
                onChange={(e) => setMaxCampaigns(e.target.value)}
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
                onChange={(e) => setLeonardoStyleId(e.target.value)}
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
                onChange={(e) => setSupportEmail(e.target.value)}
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

        {/* Feature Toggles */}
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
                onCheckedChange={() => toggleSetting("maintenance_mode", maintenanceMode)}
              />
            </div>
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-foreground flex items-center gap-2">
                  <Bell className="h-3.5 w-3.5" /> Email Notifications
                </p>
                <p className="text-xs text-muted-foreground">Enable or disable all email notifications system-wide.</p>
              </div>
              <Switch
                checked={notificationsEnabled}
                onCheckedChange={() => toggleSetting("notifications_enabled", notificationsEnabled)}
              />
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
