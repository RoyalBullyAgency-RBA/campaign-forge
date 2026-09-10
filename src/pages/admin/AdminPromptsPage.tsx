import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/shared/PageHeader";
import { LoadingState } from "@/components/shared/LoadingState";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Loader2, Save, Brain, Image, Sparkles, ChevronDown, ChevronRight,
  Copy, Check, Settings2, FlaskConical, Play,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { CustomValueReference } from "@/components/admin/CustomValueReference";

type AiPrompt = {
  id: string;
  prompt_key: string;
  category: string;
  title: string;
  system_prompt: string | null;
  user_prompt: string;
  is_active: boolean;
  updated_at: string;
  updated_by: string | null;
};

const CATEGORY_META: Record<string, { label: string; icon: React.ReactNode; description: string }> = {
  system: { label: "System", icon: <Settings2 className="h-4 w-4" />, description: "Global system-level prompts" },
  text_generation: { label: "Text Generation", icon: <Brain className="h-4 w-4" />, description: "Prompts for generating text-based campaign assets" },
  image_generation: { label: "Image Generation", icon: <Image className="h-4 w-4" />, description: "Prompts for generating visual assets" },
  sample_data: { label: "Sample Data", icon: <Sparkles className="h-4 w-4" />, description: "Prompts for auto-generating sample avatars, products, and campaigns" },
};

const DEFAULT_TEST_PAYLOAD = JSON.stringify(
  {
    avatar_name: "Test User",
    avatar_industry: "SaaS",
    avatar_audience_type: "B2B",
    product_name: "Test Product",
    campaign_name: "Test Campaign",
    campaign_objective: "Drive trial signups",
    channels: ["ad_copy"],
  },
  null,
  2,
);

function PromptEditor({ prompt, onSave, saving }: { prompt: AiPrompt; onSave: (p: AiPrompt) => void; saving: boolean }) {
  const [systemPrompt, setSystemPrompt] = useState(prompt.system_prompt ?? "");
  const [userPrompt, setUserPrompt] = useState(prompt.user_prompt);
  const [isActive, setIsActive] = useState(prompt.is_active);
  const [open, setOpen] = useState(false);

  // Test prompt state
  const [showTest, setShowTest] = useState(false);
  const [testPayload, setTestPayload] = useState(DEFAULT_TEST_PAYLOAD);
  const [testRunning, setTestRunning] = useState(false);
  const [testOutput, setTestOutput] = useState<string | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  const hasChanges =
    systemPrompt !== (prompt.system_prompt ?? "") ||
    userPrompt !== prompt.user_prompt ||
    isActive !== prompt.is_active;

  const runTest = async () => {
    setTestRunning(true);
    setTestOutput(null);
    setTestError(null);
    try {
      let variables: Record<string, unknown> = {};
      try {
        variables = JSON.parse(testPayload);
      } catch {
        setTestError("Invalid JSON in test payload");
        setTestRunning(false);
        return;
      }
      const { data, error } = await supabase.functions.invoke("test-prompt", {
        body: {
          system_prompt: systemPrompt,
          user_prompt: userPrompt,
          variables,
        },
      });
      if (error) {
        setTestError(error.message);
      } else if (data?.error) {
        setTestError(data.error);
      } else {
        setTestOutput(data?.output ?? "(empty response)");
      }
    } catch (e: any) {
      setTestError(e?.message ?? "Unknown error");
    }
    setTestRunning(false);
  };

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <Card className="bg-card border-border">
        <CollapsibleTrigger asChild>
          <CardHeader className="pb-3 cursor-pointer hover:bg-muted/30 transition-colors">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                {open ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
                <div>
                  <CardTitle className="text-sm">{prompt.title}</CardTitle>
                  <p className="text-xs text-muted-foreground mt-0.5 font-mono">{prompt.prompt_key}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {hasChanges && <Badge variant="outline" className="text-xs border-primary text-primary">Unsaved</Badge>}
                <Badge variant={isActive ? "default" : "secondary"} className="text-xs">
                  {isActive ? "Active" : "Disabled"}
                </Badge>
              </div>
            </div>
          </CardHeader>
        </CollapsibleTrigger>

        <CollapsibleContent>
          <CardContent className="space-y-4 pt-0">
            <div className="flex items-center justify-between">
              <Label className="text-sm text-foreground">Enabled</Label>
              <Switch checked={isActive} onCheckedChange={setIsActive} />
            </div>

            {prompt.category !== "system" && (
              <div className="space-y-2">
                <Label className="text-sm text-foreground">System Prompt <span className="text-muted-foreground">(optional override)</span></Label>
                <Textarea
                  value={systemPrompt}
                  onChange={(e) => setSystemPrompt(e.target.value)}
                  placeholder="Leave empty to use the global system prompt"
                  className="bg-muted border-border font-mono text-xs min-h-[80px]"
                />
              </div>
            )}

            <div className="space-y-2">
              <Label className="text-sm text-foreground">
                {prompt.category === "system" ? "System Prompt" : "User Prompt"}
              </Label>
              <Textarea
                value={userPrompt}
                onChange={(e) => setUserPrompt(e.target.value)}
                className="bg-muted border-border font-mono text-xs min-h-[200px]"
              />
              <p className="text-[10px] text-muted-foreground">
                Use <code className="bg-muted-foreground/20 px-1 rounded">{"{{variable_name}}"}</code> to insert dynamic values. See the Custom Values reference panel for available variables.
              </p>
            </div>

            <Button
              onClick={() => onSave({ ...prompt, system_prompt: systemPrompt || null, user_prompt: userPrompt, is_active: isActive })}
              disabled={saving || !hasChanges}
              className="gradient-primary text-primary-foreground gap-2"
              size="sm"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save Prompt
            </Button>

            {/* Test Prompt Section */}
            <div className="border-t border-border pt-4 mt-4">
              <button
                type="button"
                onClick={() => setShowTest(!showTest)}
                className="flex items-center gap-2 text-sm font-medium text-foreground hover:text-primary transition-colors"
              >
                {showTest ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                <FlaskConical className="h-4 w-4 text-info" />
                Test this prompt <span className="text-xs text-muted-foreground font-normal">(uses AI credits)</span>
              </button>

              {showTest && (
                <div className="space-y-3 mt-3 pl-2 border-l-2 border-info/30">
                  <div className="space-y-2">
                    <Label className="text-xs text-muted-foreground">Test variables (JSON)</Label>
                    <Textarea
                      value={testPayload}
                      onChange={(e) => setTestPayload(e.target.value)}
                      className="bg-muted border-border font-mono text-xs min-h-[120px]"
                      placeholder='{"avatar_name": "Test User"}'
                    />
                  </div>
                  <Button
                    onClick={runTest}
                    disabled={testRunning}
                    variant="outline"
                    size="sm"
                    className="border-info/40 text-info hover:bg-info/10 gap-2"
                  >
                    {testRunning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                    {testRunning ? "Running..." : "Run Test"}
                  </Button>

                  {testError && (
                    <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-xs text-destructive">
                      <p className="font-medium mb-1">Error</p>
                      <p className="font-mono whitespace-pre-wrap break-words">{testError}</p>
                    </div>
                  )}

                  {testOutput !== null && !testError && (
                    <div className="space-y-1.5">
                      <Label className="text-xs text-muted-foreground">AI response</Label>
                      <pre className="rounded-md border border-border bg-muted p-3 text-xs text-foreground whitespace-pre-wrap break-words max-h-[400px] overflow-y-auto font-mono">
                        {testOutput}
                      </pre>
                    </div>
                  )}
                </div>
              )}
            </div>
          </CardContent>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  );
}

export default function AdminPromptsPage() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [savingId, setSavingId] = useState<string | null>(null);

  const { data: prompts = [], isLoading } = useQuery({
    queryKey: ["admin-ai-prompts"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("ai_prompts")
        .select("*")
        .order("category")
        .order("title");
      if (error) throw error;
      return (data ?? []) as AiPrompt[];
    },
  });

  const updateMutation = useMutation({
    mutationFn: async (prompt: AiPrompt) => {
      setSavingId(prompt.id);
      const { error } = await supabase
        .from("ai_prompts")
        .update({
          system_prompt: prompt.system_prompt,
          user_prompt: prompt.user_prompt,
          is_active: prompt.is_active,
          updated_by: user?.id ?? null,
        })
        .eq("id", prompt.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Prompt saved successfully");
      queryClient.invalidateQueries({ queryKey: ["admin-ai-prompts"] });
      setSavingId(null);
    },
    onError: (err: any) => {
      toast.error(err.message);
      setSavingId(null);
    },
  });

  const grouped = prompts.reduce<Record<string, AiPrompt[]>>((acc, p) => {
    (acc[p.category] ??= []).push(p);
    return acc;
  }, {});

  const categories = ["system", "text_generation", "image_generation", "sample_data"];

  if (isLoading) return <LoadingState message="Loading AI prompts..." />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Prompts"
        description="Manage all AI prompts used across the platform. Use custom values to dynamically inject campaign, avatar, and product data."
      />

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_340px] gap-6">
        {/* Prompt Editor */}
        <div>
          <Tabs defaultValue="text_generation">
            <TabsList className="bg-muted border border-border mb-4">
              {categories.map((cat) => {
                const meta = CATEGORY_META[cat];
                const count = grouped[cat]?.length ?? 0;
                return (
                  <TabsTrigger key={cat} value={cat} className="gap-1.5 text-xs">
                    {meta?.icon}
                    {meta?.label}
                    <Badge variant="secondary" className="text-[10px] px-1.5 py-0 ml-1">{count}</Badge>
                  </TabsTrigger>
                );
              })}
            </TabsList>

            {categories.map((cat) => (
              <TabsContent key={cat} value={cat} className="space-y-3">
                <p className="text-xs text-muted-foreground mb-3">{CATEGORY_META[cat]?.description}</p>
                {(grouped[cat] ?? []).map((prompt) => (
                  <PromptEditor
                    key={prompt.id}
                    prompt={prompt}
                    onSave={(p) => updateMutation.mutate(p)}
                    saving={savingId === prompt.id && updateMutation.isPending}
                  />
                ))}
                {!grouped[cat]?.length && (
                  <p className="text-sm text-muted-foreground py-8 text-center">No prompts in this category.</p>
                )}
              </TabsContent>
            ))}
          </Tabs>
        </div>

        {/* Custom Values Reference */}
        <CustomValueReference />
      </div>
    </div>
  );
}
